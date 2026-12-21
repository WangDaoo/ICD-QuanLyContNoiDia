import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { ContainerConditionCode, ContainerVisitStatus, ManifestStatus, Prisma } from '../../../generated/prisma/client';

import { CONTAINER_ERROR_CODES } from '../constants/container-error-codes.constants';
import { CONTAINER_EVENT_TYPES } from '../constants/container-event-types.constants';
import { ContainerStatePolicy } from '../policies/container-state.policy';
import { ContainerEventService } from './container-event.service';

export interface MovementOrderContainerContext {
  id: string;
  state: ContainerVisitStatus;
  manifestId: string | null;
  manifestStatus: ManifestStatus | null;
  containerNumber: string;
}

export interface GateInContainerContext {
  id: string;
  state: ContainerVisitStatus;
  containerNumber: string;
  expectedSeal: string | null;
}

@Injectable()
export class ContainerVisitTransitionService {
  constructor(
    private readonly statePolicy: ContainerStatePolicy,
    private readonly eventService: ContainerEventService,
  ) {}

  /**
   * Lock Container Visit trước các thao tác Movement Order.
   *
   * Mục tiêu:
   * - Serialize các command cạnh tranh.
   * - Không để hai Movement Order active được tạo đồng thời.
   */
  async lockForMovementOrder(
    tx: Prisma.TransactionClient,
    visitId: string,
    icdId: string,
  ): Promise<MovementOrderContainerContext> {
    await tx.$queryRaw(
      Prisma.sql`
        SELECT id
        FROM container_visit
        WHERE id = ${visitId}
          AND icd_id = ${icdId}
        FOR UPDATE
      `,
    );

    const visit = await tx.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId,
      },
      select: {
        id: true,
        state: true,
        houseBl: {
          select: {
            masterBl: {
              select: {
                manifest: {
                  select: {
                    id: true,
                    status: true,
                  },
                },
              },
            },
          },
        },
        container: {
          select: {
            containerNumber: true,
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

    const manifest = visit.houseBl?.masterBl?.manifest ?? null;

    return {
      id: visit.id,
      state: visit.state,
      manifestId: manifest?.id ?? null,
      manifestStatus: manifest?.status ?? null,
      containerNumber: visit.container.containerNumber,
    };
  }

  /**
   * Lock row Container Visit cho Gate-in.
   *
   * Mục tiêu:
   * - chống hai Gate-in request chạy đồng thời;
   * - serialize state transition AUTHORIZED → IN_YARD;
   * - bảo vệ UNIQUE reception ở tầng business.
   */
  async lockForGateIn(
    tx: Prisma.TransactionClient,
    visitId: string,
    icdId: string,
  ): Promise<GateInContainerContext> {
    await tx.$queryRaw(
      Prisma.sql`
        SELECT id
        FROM container_visit
        WHERE id = ${visitId}
          AND icd_id = ${icdId}
        FOR UPDATE
      `,
    );

    const visit = await tx.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId,
      },
      select: {
        id: true,
        state: true,
        sealNo: true,
        container: {
          select: {
            containerNumber: true,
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

    this.statePolicy.assertCanGateIn(visit.state);

    return {
      id: visit.id,
      state: visit.state,
      containerNumber: visit.container.containerNumber,
      expectedSeal: visit.sealNo,
    };
  }

  /**
   * Module Containers sở hữu state của Container Visit.
   *
   * Movement Order không được tự update container_visit bằng Prisma.
   */
  async authorizeByMovementOrder(
    tx: Prisma.TransactionClient,
    input: {
      visitId: string;
      icdId: string;
      movementOrderId: string;
      actorUserId: string;
    },
  ): Promise<void> {
    const visit = await tx.containerVisit.findFirst({
      where: {
        id: input.visitId,
        icdId: input.icdId,
      },
      select: {
        state: true,
      },
    });

    if (!visit) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    this.statePolicy.assertCanAuthorizeMovement(visit.state);

    const updateResult = await tx.containerVisit.updateMany({
      where: {
        id: input.visitId,
        icdId: input.icdId,
        state: ContainerVisitStatus.PENDING,
      },
      data: {
        state: ContainerVisitStatus.AUTHORIZED,
      },
    });

    if (updateResult.count !== 1) {
      throw new ConflictException({
        code: CONTAINER_ERROR_CODES.INVALID_STATE,
        message: 'Container Visit đã thay đổi trạng thái. Vui lòng tải lại dữ liệu.',
      });
    }

    await this.eventService.record(tx, {
      containerVisitId: input.visitId,
      eventType: CONTAINER_EVENT_TYPES.MOVEMENT_AUTHORIZED,
      fromState: ContainerVisitStatus.PENDING,
      toState: ContainerVisitStatus.AUTHORIZED,
      actorUserId: input.actorUserId,
      referenceType: 'movement_order',
      referenceId: input.movementOrderId,
      note: 'Container visit authorized via Movement Order',
    });
  }

  /**
   * Thu hồi quyền vào cổng khi Movement Order đã duyệt bị hủy trước Gate-in
   * (thường do lệnh quá hạn): AUTHORIZED → PENDING để tạo được lệnh mới.
   *
   * Điều kiện state + gateInAt được kiểm tra ngay tại câu UPDATE nên một
   * Gate-in vừa commit sẽ làm lệnh thu hồi thất bại thay vì ghi đè.
   */
  async revokeMovementAuthorization(
    tx: Prisma.TransactionClient,
    input: {
      visitId: string;
      icdId: string;
      movementOrderId: string;
      actorUserId: string;
    },
  ): Promise<void> {
    const result = await tx.containerVisit.updateMany({
      where: {
        id: input.visitId,
        icdId: input.icdId,
        state: ContainerVisitStatus.AUTHORIZED,
        gateInAt: null,
      },
      data: {
        state: ContainerVisitStatus.PENDING,
      },
    });

    if (result.count !== 1) {
      throw new ConflictException({
        code: CONTAINER_ERROR_CODES.INVALID_STATE,
        message: 'Container Visit đã Gate-in hoặc đổi trạng thái. Không thể thu hồi Movement Order.',
      });
    }

    await this.eventService.record(tx, {
      containerVisitId: input.visitId,
      eventType: CONTAINER_EVENT_TYPES.MOVEMENT_AUTHORIZATION_REVOKED,
      fromState: ContainerVisitStatus.AUTHORIZED,
      toState: ContainerVisitStatus.PENDING,
      actorUserId: input.actorUserId,
      referenceType: 'movement_order',
      referenceId: input.movementOrderId,
      note: 'Thu hồi Movement Order đã duyệt trước Gate-in',
    });
  }

  /**
   * Re-check state ngay tại write và chuyển state sang IN_YARD.
   */
  async markInYardByGateIn(
    tx: Prisma.TransactionClient,
    input: {
      visitId: string;
      icdId: string;
      receptionId: string;
      truckVisitId: string;
      gateInAt: Date;
      actorUserId: string;
      actualSeal: string;
      actualWeight?: number;
      conditionCode?: ContainerConditionCode;
      sealComparison: 'MATCH' | 'MISMATCH' | 'NO_REFERENCE';
    },
  ): Promise<void> {
    const result = await tx.containerVisit.updateMany({
      where: {
        id: input.visitId,
        icdId: input.icdId,
        state: ContainerVisitStatus.AUTHORIZED,
        gateInAt: null,
      },
      data: {
        state: ContainerVisitStatus.IN_YARD,
        gateInAt: input.gateInAt,
      },
    });

    if (result.count !== 1) {
      throw new ConflictException({
        code: CONTAINER_ERROR_CODES.INVALID_STATE,
        message: 'Container Visit đã thay đổi trạng thái. Không thể Gate-in.',
      });
    }

    await this.eventService.record(tx, {
      containerVisitId: input.visitId,
      eventType: CONTAINER_EVENT_TYPES.GATE_IN,
      fromState: ContainerVisitStatus.AUTHORIZED,
      toState: ContainerVisitStatus.IN_YARD,
      actorUserId: input.actorUserId,
      referenceType: 'container_reception',
      referenceId: input.receptionId,
      metadataJson: {
        truckVisitId: input.truckVisitId,
        gateInAt: input.gateInAt.toISOString(),
        actualSeal: input.actualSeal,
        actualWeight: input.actualWeight ?? null,
        conditionCode: input.conditionCode ?? null,
        sealComparison: input.sealComparison,
      },
    });
  }

  /**
   * Chuyển Container Visit sang GATE_PASS_ISSUED.
   */
  async issueGatePass(
    tx: Prisma.TransactionClient,
    input: {
      visitId: string;
      icdId: string;
    },
  ): Promise<void> {
    const result = await tx.containerVisit.updateMany({
      where: {
        id: input.visitId,
        icdId: input.icdId,
        state: ContainerVisitStatus.IN_YARD,
      },
      data: {
        state: ContainerVisitStatus.GATE_PASS_ISSUED,
      },
    });

    if (result.count !== 1) {
      throw new ConflictException({
        code: CONTAINER_ERROR_CODES.INVALID_STATE,
        message: 'Container Visit không còn ở trạng thái IN_YARD.',
      });
    }
  }

  /**
   * Restore Container Visit trở lại IN_YARD khi Gate Pass bị đóng / hủy / hết hạn.
   */
  async restoreInYardAfterGatePassClosed(
    tx: Prisma.TransactionClient,
    input: {
      visitId: string;
      icdId: string;
    },
  ): Promise<void> {
    const result = await tx.containerVisit.updateMany({
      where: {
        id: input.visitId,
        icdId: input.icdId,
        state: ContainerVisitStatus.GATE_PASS_ISSUED,
      },
      data: {
        state: ContainerVisitStatus.IN_YARD,
      },
    });

    if (result.count !== 1) {
      throw new ConflictException({
        code: CONTAINER_ERROR_CODES.INVALID_STATE,
        message: 'Không thể đưa Container Visit trở lại IN_YARD.',
      });
    }
  }

  async lockForGateOut(
    tx: Prisma.TransactionClient,
    visitId: string,
    icdId: string,
  ) {
    await tx.$queryRaw(
      Prisma.sql`
        SELECT id
        FROM container_visit
        WHERE id = ${visitId}
          AND icd_id = ${icdId}
        FOR UPDATE
      `,
    );

    const visit = await tx.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId,
      },
      include: {
        container: true,
        consignee: { select: { email: true } },
        houseBl: { select: {
          consigneeId: true, consignee: { select: { email: true } },
          clearingAgent: { select: { email: true, active: true } },
        } },
      },
    });

    if (!visit) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    return visit;
  }

  async exitByGateOut(
    tx: Prisma.TransactionClient,
    input: {
      visitId: string;
      icdId: string;
      gateOutAt: Date;
    },
  ): Promise<void> {
    const result = await tx.containerVisit.updateMany({
      where: {
        id: input.visitId,
        icdId: input.icdId,
        state: ContainerVisitStatus.GATE_PASS_ISSUED,
        gateOutAt: null,
      },
      data: {
        state: ContainerVisitStatus.EXITED,
        gateOutAt: input.gateOutAt,
      },
    });

    if (result.count !== 1) {
      throw new ConflictException({
        code: CONTAINER_ERROR_CODES.INVALID_STATE,
        message: 'Container Visit không còn ở trạng thái GATE_PASS_ISSUED.',
      });
    }
  }
}
