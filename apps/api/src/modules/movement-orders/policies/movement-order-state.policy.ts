import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  ContainerVisitStatus,
  ManifestStatus,
  MovementOrderStatus,
} from '../../../generated/prisma/client';

import { MOVEMENT_ORDER_ERROR_CODES } from '../constants/movement-order-error-codes.constants';

/** Trạng thái Container Visit cho biết container đã Gate-in (đã dùng lệnh vào bãi). */
const GATED_IN_VISIT_STATES: ReadonlySet<ContainerVisitStatus> = new Set([
  ContainerVisitStatus.IN_YARD,
  ContainerVisitStatus.GATE_PASS_ISSUED,
  ContainerVisitStatus.EXITED,
]);

@Injectable()
export class MovementOrderStatePolicy {
  assertCanCreate(visitState: ContainerVisitStatus, manifestStatus: ManifestStatus | null): void {
    if (visitState !== ContainerVisitStatus.PENDING) {
      throw new ConflictException({
        code: MOVEMENT_ORDER_ERROR_CODES.CONTAINER_VISIT_INVALID_STATE,
        message: 'Chỉ Container Visit ở trạng thái PENDING mới được tạo Movement Order.',
      });
    }

    if (manifestStatus !== ManifestStatus.SUBMITTED) {
      throw new ConflictException({
        code: MOVEMENT_ORDER_ERROR_CODES.MANIFEST_NOT_SUBMITTED,
        message: 'Manifest chứa container này chưa được nộp (SUBMITTED).',
      });
    }
  }

  assertCanUpdate(status: MovementOrderStatus): void {
    if (status !== MovementOrderStatus.DRAFT) {
      throw new ConflictException({
        code: MOVEMENT_ORDER_ERROR_CODES.NOT_DRAFT,
        message: 'Chỉ Movement Order ở trạng thái DRAFT mới được cập nhật.',
      });
    }
  }

  assertCanAuthorize(
    status: MovementOrderStatus,
    expiresAt: Date | null,
    now: Date = new Date(),
  ): void {
    if (status !== MovementOrderStatus.DRAFT) {
      throw new ConflictException({
        code: MOVEMENT_ORDER_ERROR_CODES.NOT_DRAFT,
        message: 'Chỉ Movement Order ở trạng thái DRAFT mới được Authorize.',
      });
    }

    if (!expiresAt) {
      throw new BadRequestException({
        code: MOVEMENT_ORDER_ERROR_CODES.EXPIRES_AT_MUST_BE_FUTURE,
        message: 'Thời hạn lệnh (expiresAt) là bắt buộc khi Authorize.',
      });
    }

    if (expiresAt.getTime() <= now.getTime()) {
      throw new BadRequestException({
        code: MOVEMENT_ORDER_ERROR_CODES.EXPIRES_AT_MUST_BE_FUTURE,
        message: 'Thời hạn lệnh (expiresAt) phải lớn hơn thời điểm hiện tại.',
      });
    }
  }

  /**
   * DRAFT hủy thẳng; AUTHORIZED được hủy (thu hồi) khi container chưa Gate-in —
   * service kiểm tra điều kiện Gate-in sau khi lock Container Visit.
   */
  assertCanCancel(status: MovementOrderStatus): void {
    if (status !== MovementOrderStatus.DRAFT && status !== MovementOrderStatus.AUTHORIZED) {
      throw new ConflictException({
        code: MOVEMENT_ORDER_ERROR_CODES.NOT_CANCELLABLE,
        message: 'Chỉ Movement Order ở trạng thái DRAFT hoặc AUTHORIZED mới được hủy.',
      });
    }
  }

  assertNotGatedIn(visitState: ContainerVisitStatus): void {
    if (GATED_IN_VISIT_STATES.has(visitState)) {
      throw new ConflictException({
        code: MOVEMENT_ORDER_ERROR_CODES.ALREADY_GATED_IN,
        message: 'Container đã Gate-in theo Movement Order này nên không thể hủy lệnh.',
      });
    }
  }
}
