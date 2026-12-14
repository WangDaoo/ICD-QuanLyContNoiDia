import { ConflictException, Injectable } from '@nestjs/common';
import { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import {
  CheckpointStage,
  ContainerVisitStatus,
  EirType,
  GatePassStatus,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../../containers/services/container-visit-transition.service';
import { EirService } from '../../eir/services/eir.service';
import { GATE_PASS_ERROR_CODES } from '../../gate-pass/constants/gate-pass-error-codes.constants';
import { GatePassLookupService } from '../../gate-pass/services/gate-pass-lookup.service';
import { GatePassReadinessService } from '../../gate-pass/services/gate-pass-readiness.service';
import { GatePassTransitionService } from '../../gate-pass/services/gate-pass-transition.service';
import { YardLocationService } from '../../yard/services/yard-location.service';
import { EdiOutboxService } from '../../edi/services/edi-outbox.service';
import { NotificationTriggerService } from '../../notifications/services/notification-trigger.service';
import { ReleaseOrderService } from '../../release-orders/services/release-order.service';
import { TruckAppointmentService } from '../../truck-appointments/services/truck-appointment.service';
import { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointContext } from '../../workflow/types/checkpoint.types';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { GATE_OUT_ERROR_CODES } from '../constants/gate-out-error-codes.constants';
import { ConfirmGateOutDto } from '../dto/confirm-gate-out.dto';

@Injectable()
export class GateOutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lookupService: GatePassLookupService,
    private readonly gatePassTransitionService: GatePassTransitionService,
    private readonly containerTransitionService: ContainerVisitTransitionService,
    private readonly readinessService: GatePassReadinessService,
    private readonly yardLocationService: YardLocationService,
    private readonly eventService: ContainerEventService,
    private readonly ediOutboxService: EdiOutboxService,
    private readonly notificationTriggerService: NotificationTriggerService,
    private readonly releaseOrderService: ReleaseOrderService,
    private readonly checkpointService: CheckpointService,
    private readonly eirService: EirService,
    private readonly truckAppointmentService: TruckAppointmentService,
    private readonly workInstructionService: WorkInstructionService,
  ) {}

  async confirmGateOut(dto: ConfirmGateOutDto, actor: AuthenticatedUser) {
    const target = await this.lookupService.findTargetByQrTokenOrThrow(dto.qrToken, actor.icdId);

    if (target.containerVisitId !== dto.visitId) {
      throw new ConflictException({
        code: 'GATE_PASS_VISIT_MISMATCH',
        message: 'Phiếu ra cổng không thuộc Container Visit này.',
      });
    }

    // Chốt GATE_OUT pha 1: mở Trouble Case (commit riêng) rồi 409 nếu không đạt.
    const checkpointCtx: CheckpointContext = {
      icdId: actor.icdId,
      containerVisitId: target.containerVisitId,
      gatePassId: target.id,
      now: new Date(),
    };
    await this.checkpointService.assertPassable(CheckpointStage.GATE_OUT, checkpointCtx, actor);

    return this.prisma.$transaction(async (tx) => {
      // 1. Lock ContainerVisit first
      const visit = await this.containerTransitionService.lockForGateOut(
        tx,
        target.containerVisitId,
        actor.icdId,
      );

      // 2. Lock GatePass next
      const gatePass = await this.gatePassTransitionService.lockAndGetOrThrow(
        tx,
        target.id,
        target.containerVisitId,
        actor.icdId,
      );

      const now = new Date();

      // 3. Expiration Check
      if (gatePass.status === GatePassStatus.ACTIVE && gatePass.expiresAt <= now) {
        // Reject without writes: throwing rolls back this transaction.
        // Issuing a replacement reconciles expiry and visit state atomically.
        throw new ConflictException({
          code: GATE_PASS_ERROR_CODES.EXPIRED,
          message: 'Phiếu ra cổng đã hết hạn.',
        });
      }

      // 4. Status validations
      if (gatePass.status === GatePassStatus.USED) {
        throw new ConflictException({
          code: GATE_PASS_ERROR_CODES.ALREADY_USED,
          message: 'Phiếu ra cổng đã được sử dụng.',
        });
      }

      if (gatePass.status !== GatePassStatus.ACTIVE) {
        throw new ConflictException({
          code: GATE_PASS_ERROR_CODES.INVALID_STATE,
          message: 'Trạng thái Phiếu ra cổng không hợp lệ.',
        });
      }

      if (visit.state !== ContainerVisitStatus.GATE_PASS_ISSUED) {
        throw new ConflictException({
          code: GATE_OUT_ERROR_CODES.CONTAINER_INVALID_STATE,
          message: 'Container Visit không ở trạng thái GATE_PASS_ISSUED.',
        });
      }

      // 4b. Chốt GATE_OUT pha 2: kiểm tra lại dưới khoá, tiêu thụ override, đóng case của stage.
      const checkpointEvaluation = await this.checkpointService.verifyInTx(
        tx,
        CheckpointStage.GATE_OUT,
        checkpointCtx,
        actor,
      );

      // 5. Re-check readiness blockers at point of gate-out
      const readiness = await this.readinessService.checkWithDb(
        tx,
        visit.id,
        actor.icdId,
        'GATE_OUT',
      );

      if (!readiness.ready || readiness.blockers.length > 0) {
        throw new ConflictException({
          code: GATE_OUT_ERROR_CODES.NOT_READY,
          message: 'Container chưa đủ điều kiện ra cổng.',
          blockers: readiness.blockers,
        });
      }

      // 6. State transitions
      await this.gatePassTransitionService.markUsed(tx, gatePass.id, now);
      await this.containerTransitionService.exitByGateOut(tx, {
        visitId: visit.id,
        icdId: actor.icdId,
        gateOutAt: now,
      });

      // 6b. Match release order items for this container
      const matchingItems = await tx.releaseOrderItem.findMany({
        where: {
          // Only authorized release orders can be fulfilled by a gate-out.
          releaseOrder: { siteId: actor.icdId, status: ReleaseOrderStatus.AUTHORIZED },
          status: ReleaseOrderItemStatus.PENDING,
          containerNumber: visit.container.containerNumber,
        },
        select: { releaseOrderId: true },
      });
      for (const releaseOrderId of new Set(matchingItems.map((i) => i.releaseOrderId))) {
        await this.releaseOrderService.matchContainerToItem(
          releaseOrderId,
          visit.id,
          tx,
          visit.container.containerNumber,
        );
      }

      // 6c. EIR GATE_OUT (luồng ContPark) — cùng transaction với việc ra cổng
      const eir = await this.eirService.createInTx(tx, {
        siteId: actor.icdId,
        containerVisitId: visit.id,
        eirType: EirType.GATE_OUT,
        actorId: actor.id,
        conditionCode: dto.conditionCode,
        sealStatus: dto.sealStatus,
        sealNumber: dto.sealNumber ?? null,
        overallNotes: dto.overallNotes ?? null,
      });

      // 6d. Lịch hẹn OUT đã khớp ở chốt → COMPLETED
      if (checkpointEvaluation.matchedAppointmentId) {
        await this.truckAppointmentService.completeInTx(tx, checkpointEvaluation.matchedAppointmentId);
      }

      // 7. Close active Yard Location Log; current location is derived from this log.
      await this.yardLocationService.closeCurrentLocation(tx, visit.id, now);

      // 8. Record GATE_OUT event
      await this.eventService.record(tx, {
        containerVisitId: visit.id,
        eventType: CONTAINER_EVENT_TYPES.GATE_OUT,
        fromState: ContainerVisitStatus.GATE_PASS_ISSUED,
        toState: ContainerVisitStatus.EXITED,
        actorUserId: actor.id,
        referenceType: 'GATE_PASS',
        referenceId: gatePass.id,
        metadataJson: {
          gatePassCode: gatePass.code,
          gateOutAt: now.toISOString(),
          vehiclePlate: gatePass.vehiclePlate,
          receiverName: gatePass.receiverName,
        },
        note: `Container ${visit.container.containerNumber} đã Gate-out với phiếu ${gatePass.code}`,
      });

      // 8b. Spec §8.1: container đã ra cổng → WI MOVE (ra cổng) hoàn tất
      await this.workInstructionService.closeOpenInstructions(
        tx,
        visit.id,
        WorkInstructionType.MOVE,
        actor.id,
      );

      // 9. Enqueue CODECO Gate-out message in outbox
      await this.ediOutboxService.enqueueCodecoGateOut(visit.id, actor.icdId, tx);

      await this.notificationTriggerService.triggerGateOutNotification({
        icdId: actor.icdId,
        containerVisitId: visit.id,
        containerNo: visit.container.containerNumber,
        userId: actor.id,
        consigneeEmail: (visit.consignee ?? visit.houseBl?.consignee)?.email?.trim() || undefined,
        agentEmail: visit.houseBl?.clearingAgent?.active &&
          (!visit.consigneeId || visit.consigneeId === visit.houseBl.consigneeId)
          ? visit.houseBl.clearingAgent.email ?? undefined : undefined,
      }, tx);

      return {
        containerVisitId: visit.id,
        containerNumber: visit.container.containerNumber,
        gatePassId: gatePass.id,
        gatePassCode: gatePass.code,
        gateOutAt: now.toISOString(),
        status: ContainerVisitStatus.EXITED,
        eirRecordId: eir.id,
      };
    });

  }
}
