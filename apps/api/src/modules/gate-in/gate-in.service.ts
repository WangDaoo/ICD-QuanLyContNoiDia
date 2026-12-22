import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { CheckpointStage, ContainerConditionCode, EirType, MovementOrderStatus, OperationalHoldStatus, Prisma, SealStatus, TruckVisitStatus } from '../../generated/prisma/client';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { PrismaService } from '../../database/prisma.service';
import { CONTAINER_ERROR_CODES } from '../containers/constants/container-error-codes.constants';
import { CONTAINER_EVENT_TYPES } from '../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../containers/services/container-visit-transition.service';
import { MovementOrdersService } from '../movement-orders/movement-orders.service';
import { TruckVisitTransitionService } from '../truck-visits/services/truck-visit-transition.service';
import { GATE_IN_ERROR_CODES } from './constants/gate-in-error-codes.constants';
import { CreateContainerReceptionDto } from './dto/create-container-reception.dto';
import {
  CONTAINER_RECEPTION_DETAIL_INCLUDE,
  mapContainerReception,
} from './mappers/container-reception.mapper';
import { GateInPolicy } from './policies/gate-in.policy';
import { EdiOutboxService } from '../edi/services/edi-outbox.service';
import { TruckAppointmentService } from '../truck-appointments/services/truck-appointment.service';
import { CHECKPOINT_CODES } from '../workflow/constants/checkpoint-codes.constants';
import { CheckpointService } from '../workflow/services/checkpoint.service';
import { TroubleCaseService } from '../workflow/services/trouble-case.service';
import type { CheckpointContext } from '../workflow/types/checkpoint.types';
import { GateInAutomationService } from './services/gate-in-automation.service';

@Injectable()
export class GateInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly containerTransitionService: ContainerVisitTransitionService,
    private readonly truckVisitTransitionService: TruckVisitTransitionService,
    private readonly movementOrdersService: MovementOrdersService,
    private readonly gateInPolicy: GateInPolicy,
    private readonly containerEventService: ContainerEventService,
    private readonly ediOutboxService: EdiOutboxService,
    private readonly checkpointService: CheckpointService,
    private readonly troubleCaseService: TroubleCaseService,
    private readonly truckAppointmentService: TruckAppointmentService,
    private readonly gateInAutomationService: GateInAutomationService,
  ) {}

  /**
   * Lấy context đầy đủ trước khi Gate-in:
   * - trạng thái Container Visit;
   * - Movement Order còn hiệu lực;
   * - danh sách Truck Visit hợp lệ (đã ARRIVED hoặc IN_PROGRESS);
   * - trạng thái đã tiếp nhận hay chưa.
   */
  async getContext(visitId: string, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId: actor.icdId,
      },
      include: {
        container: true,
        reception: true,
        houseBl: {
          include: {
            masterBl: {
              include: {
                manifest: true,
              },
            },
            consignee: true,
          },
        },
        truckVisitLinks: {
          where: {
            truckVisit: {
              status: {
                in: [TruckVisitStatus.ARRIVED, TruckVisitStatus.IN_PROGRESS],
              },
            },
          },
          include: {
            truckVisit: {
              include: {
                transporter: true,
              },
            },
          },
        },
      },
    });

    if (!visit) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    const activeMovementOrder = await this.prisma.movementOrder.findFirst({
      where: {
        containerVisitId: visit.id,
        status: MovementOrderStatus.AUTHORIZED,
        expiresAt: {
          gt: new Date(),
        },
      },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        authorizedAt: true,
      },
    });

    const eligibleTruckVisits = visit.truckVisitLinks.map((link) => ({
      ...link.truckVisit,
      sequenceNo: link.sequenceNo,
    }));

    return {
      containerVisit: {
        id: visit.id,
        state: visit.state,
        expectedSeal: visit.sealNo,
        grossWeight: visit.grossWeight?.toString() ?? null,
        gateInAt: visit.gateInAt,
        container: visit.container,
        houseBl: visit.houseBl,
      },
      movementOrder: activeMovementOrder,
      eligibleTruckVisits,
      alreadyReceived: Boolean(visit.reception),
      reception: visit.reception
        ? {
            ...visit.reception,
            actualWeight: visit.reception.actualWeight?.toString() ?? null,
          }
        : null,
    };
  }

  /**
   * Gate-in (luồng ContPark):
   * 0. Chốt GATE_IN pha 1 (`assertPassable`): lịch hẹn IN. Không đạt → mở Trouble Case, 409 CHECKPOINT_FAILED.
   * 1. Lock Container Visit (kiểm tra state AUTHORIZED).
   * 2. Kiểm tra chưa có Reception.
   * 3. Kiểm tra Movement Order AUTHORIZED + còn hạn.
   * 4. Lock & Validate Truck Visit (ARRIVED/IN_PROGRESS, có chứa container này).
   * 5. Chốt GATE_IN pha 2 (`verifyInTx`): đánh giá lại trong transaction, tiêu thụ override.
   * 6. So sánh Seal & validate note nếu lệch.
   * 7. Tạo EirRecord (GATE_IN) + ContainerReception với eirRecordId.
   * 8. Chuyển Container Visit sang IN_YARD; lịch hẹn IN khớp → CHECKED_IN.
   * 9. Ghi timeline GATE_IN_SEAL_MISMATCH nếu seal lệch.
   * 10. Truck Visit → IN_PROGRESS / COMPLETED; EDI CODECO.
   * 11. Có hold ACTIVE → Trouble Case OPERATIONAL_HOLD (không duyệt vượt được) + Trouble Gate + TROUBLE_GATE_REDIRECT.
   */
  async gateIn(visitId: string, dto: CreateContainerReceptionDto, actor: AuthenticatedUser) {
    const checkpointCtx: CheckpointContext = {
      icdId: actor.icdId,
      containerVisitId: visitId,
      truckVisitId: dto.truckVisitId,
      now: new Date(),
    };
    await this.checkpointService.assertPassable(CheckpointStage.GATE_IN, checkpointCtx, actor);

    const { receptionId, sealComparison, eirRecordId, hasTroubleGate } = await this.prisma.$transaction(async (tx) => {
      const containerCtx = await this.containerTransitionService.lockForGateIn(
        tx,
        visitId,
        actor.icdId,
      );

      const existingReception = await tx.containerReception.findUnique({
        where: { containerVisitId: visitId },
      });

      if (existingReception) {
        throw new ConflictException({
          code: GATE_IN_ERROR_CODES.RECEPTION_EXISTS,
          message: 'Container Visit này đã được Gate-in tiếp nhận trước đó.',
        });
      }

      await this.movementOrdersService.getUsableForGateInOrThrow(tx, visitId, actor.icdId);

      const truckCtx = await this.truckVisitTransitionService.getGateInContextOrThrow(
        tx,
        dto.truckVisitId,
        visitId,
        actor.icdId,
      );

      const evaluation = await this.checkpointService.verifyInTx(tx, CheckpointStage.GATE_IN, checkpointCtx, actor);

      const sealResult = this.gateInPolicy.checkSeal(containerCtx.expectedSeal, dto.actualSeal);

      this.gateInPolicy.assertSealMismatchHasNote(sealResult, dto.conditionNotes);

      // Phase 2 — A-8: Tạo EirRecord (GATE_IN) trước trong cùng transaction
      // Derive sealStatus from actual seal check result
      const derivedSealStatus: SealStatus =
        sealResult.comparison === 'MATCH'
          ? SealStatus.INTACT
          : sealResult.comparison === 'MISMATCH'
          ? SealStatus.BROKEN
          : sealResult.actualSeal === null || sealResult.actualSeal === ''
          ? SealStatus.MISSING
          : SealStatus.NOT_APPLICABLE;

      // Thiết bị hiện trường có thể đã lập phiếu EIR GATE_IN (kèm hư hỏng) trước khi
      // xác nhận vào cổng — dùng lại phiếu đó thay vì tạo phiếu thứ hai.
      const preRecordedEir = await tx.eirRecord.findFirst({
        where: { containerVisitId: visitId, siteId: actor.icdId, eirType: EirType.GATE_IN },
        orderBy: { createdAt: 'desc' },
      });

      const eirRecord = preRecordedEir
        ? await tx.eirRecord.update({
            where: { id: preRecordedEir.id },
            data: {
              conditionCode:
                dto.conditionCode ?? preRecordedEir.conditionCode ?? ContainerConditionCode.SOUND,
              sealStatus: derivedSealStatus,
              sealNumber: sealResult.actualSeal,
            },
          })
        : await tx.eirRecord.create({
            data: {
              siteId: actor.icdId,
              containerVisitId: visitId,
              eirType: EirType.GATE_IN,
              conditionCode: dto.conditionCode ?? ContainerConditionCode.SOUND,
              sealStatus: derivedSealStatus,
              sealNumber: sealResult.actualSeal,
              createdById: actor.id,
            },
          });

      const reception = await tx.containerReception.create({
        data: {
          containerVisitId: visitId,
          truckVisitId: dto.truckVisitId,
          actualSeal: sealResult.actualSeal,
          actualWeight:
            dto.actualWeight !== undefined ? new Prisma.Decimal(dto.actualWeight) : null,
          conditionCode: dto.conditionCode,
          conditionNotes: dto.conditionNotes,
          photoRef: dto.photoRef,
          receivedById: actor.id,
          receivedAt: new Date(),
          eirRecordId: eirRecord.id,
        },
      });

      await this.containerTransitionService.markInYardByGateIn(tx, {
        visitId,
        icdId: actor.icdId,
        receptionId: reception.id,
        truckVisitId: dto.truckVisitId,
        gateInAt: reception.receivedAt,
        actorUserId: actor.id,
        actualSeal: sealResult.actualSeal,
        actualWeight: dto.actualWeight,
        conditionCode: dto.conditionCode,
        sealComparison: sealResult.comparison,
      });

      if (evaluation.matchedAppointmentId) {
        await this.truckAppointmentService.markCheckedInInTx(tx, evaluation.matchedAppointmentId, truckCtx.id);
      }

      if (sealResult.comparison === 'MISMATCH') {
        await this.containerEventService.record(tx, {
          containerVisitId: visitId,
          eventType: CONTAINER_EVENT_TYPES.GATE_IN_SEAL_MISMATCH,
          actorUserId: actor.id,
          referenceType: 'container_reception',
          referenceId: reception.id,
          note: `Cảnh báo lệch Seal: Hồ sơ [${containerCtx.expectedSeal}], Thực tế [${sealResult.actualSeal}]. Ghi chú: ${dto.conditionNotes ?? 'N/A'}`,
          metadataJson: {
            expectedSeal: containerCtx.expectedSeal,
            actualSeal: sealResult.actualSeal,
            conditionNotes: dto.conditionNotes ?? null,
          },
        });
      }

      await this.truckVisitTransitionService.markInProgress(tx, truckCtx.id, actor.id);

      await this.truckVisitTransitionService.completeIfAllContainersGateIn(
        tx,
        truckCtx.id,
        actor.id,
      );

      // Spec §8.2/§8.3: WI MOVE vào bãi; hỏng nặng → báo giá DRAFT + WI SURVEY
      await this.gateInAutomationService.afterGateInTx(tx, {
        siteId: actor.icdId,
        containerVisitId: visitId,
        eirRecordId: eirRecord.id,
        conditionCode: dto.conditionCode ?? ContainerConditionCode.SOUND,
        conditionNotes: dto.conditionNotes ?? null,
        actorId: actor.id,
      });

      await this.ediOutboxService.enqueueCodecoGateIn(
        visitId,
        actor.icdId,
        tx,
      );

      // Giữ hàng ACTIVE → Trouble Case OPERATIONAL_HOLD (không duyệt vượt) + Trouble Gate + TROUBLE_GATE_REDIRECT
      const activeHoldCount = await tx.operationalHold.count({
        where: {
          containerVisitId: visitId,
          status: OperationalHoldStatus.ACTIVE,
        },
      });

      let hasTroubleGate = false;
      if (activeHoldCount > 0) {
        await this.troubleCaseService.openInTx(
          tx,
          {
            siteId: actor.icdId,
            containerVisitId: visitId,
            truckVisitId: truckCtx.id,
            stage: CheckpointStage.GATE_IN,
            checkpointCode: CHECKPOINT_CODES.OPERATIONAL_HOLD,
            overridable: false,
            detailJson: { activeHoldCount },
          },
          actor.id,
        );
        await this.troubleCaseService.syncTroubleGate(tx, visitId, actor.id);
        hasTroubleGate = true;
        await this.containerEventService.record(tx, {
          containerVisitId: visitId,
          eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_REDIRECT,
          actorUserId: actor.id,
          referenceType: 'container_reception',
          referenceId: reception.id,
          note: `Chuyển Trouble Gate: ${activeHoldCount} giữ hàng ACTIVE tại thời điểm Gate-in.`,
          metadataJson: { activeHoldCount },
        });
      }

      return {
        receptionId: reception.id,
        sealComparison: sealResult.comparison,
        eirRecordId: eirRecord.id,
        hasTroubleGate,
      };
    },
    // READ COMMITTED: sau khi khóa Truck Visit, bước xét hoàn tất chuyến phải thấy trạng thái
    // container do transaction khác vừa commit (Gate-in song song, hủy Container Visit).
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

    const receptionRecord = await this.prisma.containerReception.findUnique({
      where: { id: receptionId },
      include: CONTAINER_RECEPTION_DETAIL_INCLUDE,
    });

    if (!receptionRecord) {
      throw new NotFoundException({
        code: GATE_IN_ERROR_CODES.INVALID_STATE,
        message: 'Không tìm thấy bản ghi tiếp nhận sau khi tạo.',
      });
    }

    return {
      reception: mapContainerReception(receptionRecord),
      sealComparison,
      eirRecordId,
      hasTroubleGate,
      nextAction: hasTroubleGate ? 'TROUBLE_GATE' : 'YARD_ASSIGN',
    };
  }

  async getReceptionByVisitId(visitId: string, actor: AuthenticatedUser) {
    const receptionRecord = await this.prisma.containerReception.findFirst({
      where: {
        containerVisitId: visitId,
        containerVisit: {
          icdId: actor.icdId,
        },
      },
      include: CONTAINER_RECEPTION_DETAIL_INCLUDE,
    });

    if (!receptionRecord) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Chưa có bản ghi tiếp nhận cho Container Visit này.',
      });
    }

    return mapContainerReception(receptionRecord);
  }
}
