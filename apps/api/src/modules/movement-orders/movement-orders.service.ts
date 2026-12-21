import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { ContainerVisitStatus, MovementOrderStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { getPaginationMeta } from '../../common/dto/pagination-query.dto';
import { CONTAINER_EVENT_TYPES } from '../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../containers/services/container-visit-transition.service';
import { MOVEMENT_ORDER_ERROR_CODES } from './constants/movement-order-error-codes.constants';
import {
  MOVEMENT_ORDER_DETAIL_INCLUDE,
  MOVEMENT_ORDER_LIST_INCLUDE,
} from './constants/movement-order-includes.constants';
import { AuthorizeMovementOrderDto } from './dto/authorize-movement-order.dto';
import { CancelMovementOrderDto } from './dto/cancel-movement-order.dto';
import { CreateMovementOrderDto } from './dto/create-movement-order.dto';
import { QueryMovementOrdersDto } from './dto/query-movement-orders.dto';
import { UpdateMovementOrderDto } from './dto/update-movement-order.dto';
import { MovementOrderStatePolicy } from './policies/movement-order-state.policy';
import { buildMovementOrderListOrderBy, buildMovementOrderListWhere } from './utils/movement-order-list-query.util';
import { toStatusCounts } from '../../common/utils/status-counts.util';

/** Note recorded on the cancel event when the user gave no reason; not shown as a reason. */
export const MOVEMENT_ORDER_DEFAULT_CANCEL_NOTE = 'Hủy Movement Order';

@Injectable()
export class MovementOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly statePolicy: MovementOrderStatePolicy,
    private readonly containerVisitTransitionService: ContainerVisitTransitionService,
    private readonly containerEventService: ContainerEventService,
  ) {}

  async findAll(icdId: string, query: QueryMovementOrdersDto) {
    const page = query.page || 1;
    const pageSize = query.pageSize;
    const skip = (page - 1) * pageSize;
    const where = buildMovementOrderListWhere(icdId, query);
    const countWhere = buildMovementOrderListWhere(icdId, query, { includeStatus: false });

    const [total, items] = await Promise.all([
      this.prisma.movementOrder.count({ where }),
      this.prisma.movementOrder.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: buildMovementOrderListOrderBy(query),
        include: MOVEMENT_ORDER_LIST_INCLUDE,
      }),
    ]);
    const groups = await this.prisma.movementOrder.groupBy({
      by: ['status'],
      where: countWhere,
      _count: { _all: true },
    });

    const cancelReasons = await this.cancelReasonsFor(items);

    return {
      data: items.map((item) => ({ ...item, cancelReason: cancelReasons.get(item.id) ?? null })),
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(MovementOrderStatus), groups),
      },
    };
  }

  async findById(icdId: string, orderId: string) {
    const order = await this.prisma.movementOrder.findFirst({
      where: {
        id: orderId,
        containerVisit: {
          icdId,
        },
      },
      include: MOVEMENT_ORDER_DETAIL_INCLUDE,
    });

    if (!order) {
      throw new NotFoundException({
        code: MOVEMENT_ORDER_ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy Movement Order.',
      });
    }

    const cancelReasons = await this.cancelReasonsFor([order]);
    return { ...order, cancelReason: cancelReasons.get(order.id) ?? null };
  }

  /**
   * The cancel reason is not a MovementOrder column: cancel() writes it as the note of the
   * MOVEMENT_ORDER_CANCELLED container event, with the order id in metadata.referenceId.
   */
  private async cancelReasonsFor(
    orders: readonly { id: string; containerVisitId: string; status: MovementOrderStatus }[],
  ): Promise<Map<string, string | null>> {
    const reasons = new Map<string, string | null>();
    const cancelled = orders.filter((order) => order.status === MovementOrderStatus.CANCELLED);
    if (cancelled.length === 0) return reasons;

    const events = await this.prisma.containerEvent.findMany({
      where: {
        visitId: { in: [...new Set(cancelled.map((order) => order.containerVisitId))] },
        eventType: CONTAINER_EVENT_TYPES.MOVEMENT_ORDER_CANCELLED,
      },
      orderBy: { createdAt: 'desc' },
      select: { metadata: true, note: true },
    });
    for (const event of events) {
      const metadata = event.metadata;
      const orderId =
        metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata.referenceId : undefined;
      if (typeof orderId !== 'string' || reasons.has(orderId)) continue;
      const note = event.note?.trim();
      reasons.set(orderId, note && note !== MOVEMENT_ORDER_DEFAULT_CANCEL_NOTE ? note : null);
    }
    return reasons;
  }

  async create(icdId: string, visitId: string, actorId: string, dto: CreateMovementOrderDto) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const lockedVisit = await this.containerVisitTransitionService.lockForMovementOrder(
        tx,
        visitId,
        icdId,
      );

      const existingActiveOrder = await tx.movementOrder.findFirst({
        where: {
          containerVisitId: visitId,
          status: {
            in: [MovementOrderStatus.DRAFT, MovementOrderStatus.AUTHORIZED],
          },
        },
      });

      if (existingActiveOrder) {
        throw new ConflictException({
          code: MOVEMENT_ORDER_ERROR_CODES.ACTIVE_ORDER_EXISTS,
          message: 'Container Visit đã có Movement Order đang hiệu lực hoặc đang soạn thảo.',
        });
      }

      this.statePolicy.assertCanCreate(lockedVisit.state, lockedVisit.manifestStatus);

      const order = await tx.movementOrder.create({
        data: {
          containerVisitId: visitId,
          status: MovementOrderStatus.DRAFT,
          expiresAt: dto.expiresAt,
          createdById: actorId,
        },
        include: MOVEMENT_ORDER_DETAIL_INCLUDE,
      });

      await this.containerEventService.record(tx, {
        containerVisitId: visitId,
        eventType: CONTAINER_EVENT_TYPES.MOVEMENT_ORDER_CREATED,
        actorUserId: actorId,
        referenceType: 'movement_order',
        referenceId: order.id,
        note: 'Tạo lệnh vận chuyển (Movement Order DRAFT)',
      });

      return order;
    });
  }

  async update(icdId: string, orderId: string, actorId: string, dto: UpdateMovementOrderDto) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const order = await tx.movementOrder.findFirst({
        where: {
          id: orderId,
          containerVisit: {
            icdId,
          },
        },
      });

      if (!order) {
        throw new NotFoundException({
          code: MOVEMENT_ORDER_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy Movement Order.',
        });
      }

      this.statePolicy.assertCanUpdate(order.status);

      const updated = await tx.movementOrder.update({
        where: { id: orderId },
        data: {
          ...(dto.expiresAt !== undefined && { expiresAt: dto.expiresAt }),
        },
        include: MOVEMENT_ORDER_DETAIL_INCLUDE,
      });

      await this.containerEventService.record(tx, {
        containerVisitId: order.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.MOVEMENT_ORDER_UPDATED,
        actorUserId: actorId,
        referenceType: 'movement_order',
        referenceId: order.id,
        note: 'Cập nhật Movement Order',
      });

      return updated;
    });
  }

  async authorize(icdId: string, orderId: string, actorId: string, dto: AuthorizeMovementOrderDto) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const order = await tx.movementOrder.findFirst({
        where: {
          id: orderId,
          containerVisit: {
            icdId,
          },
        },
      });

      if (!order) {
        throw new NotFoundException({
          code: MOVEMENT_ORDER_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy Movement Order.',
        });
      }

      const effectiveExpiresAt = dto.expiresAt ?? order.expiresAt;

      this.statePolicy.assertCanAuthorize(order.status, effectiveExpiresAt);

      await this.containerVisitTransitionService.lockForMovementOrder(
        tx,
        order.containerVisitId,
        icdId,
      );

      await this.containerVisitTransitionService.authorizeByMovementOrder(tx, {
        visitId: order.containerVisitId,
        icdId,
        movementOrderId: order.id,
        actorUserId: actorId,
      });

      const updatedOrder = await tx.movementOrder.update({
        where: { id: orderId },
        data: {
          status: MovementOrderStatus.AUTHORIZED,
          authorizedById: actorId,
          authorizedAt: new Date(),
          expiresAt: effectiveExpiresAt,
        },
        include: MOVEMENT_ORDER_DETAIL_INCLUDE,
      });

      return updatedOrder;
    });
  }

  async cancel(icdId: string, orderId: string, actorId: string, dto: CancelMovementOrderDto) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const order = await tx.movementOrder.findFirst({
        where: {
          id: orderId,
          containerVisit: {
            icdId,
          },
        },
      });

      if (!order) {
        throw new NotFoundException({
          code: MOVEMENT_ORDER_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy Movement Order.',
        });
      }

      this.statePolicy.assertCanCancel(order.status);

      // Lock visit trước để serialize với authorize / Gate-in cùng container.
      const visit = await this.containerVisitTransitionService.lockForMovementOrder(
        tx,
        order.containerVisitId,
        icdId,
      );

      if (order.status === MovementOrderStatus.AUTHORIZED) {
        this.statePolicy.assertNotGatedIn(visit.state);
        // Visit đã bị hủy (hoặc không còn giữ quyền vào bãi) thì không còn gì để thu hồi —
        // chỉ hủy lệnh còn treo.
        if (visit.state === ContainerVisitStatus.AUTHORIZED) {
          await this.containerVisitTransitionService.revokeMovementAuthorization(tx, {
            visitId: order.containerVisitId,
            icdId,
            movementOrderId: order.id,
            actorUserId: actorId,
          });
        }
      }

      // Chỉ hủy nếu lệnh vẫn đúng trạng thái đã đọc (vd. không vừa được duyệt).
      const cancelled = await tx.movementOrder.updateMany({
        where: { id: orderId, status: order.status },
        data: {
          status: MovementOrderStatus.CANCELLED,
        },
      });

      if (cancelled.count !== 1) {
        throw new ConflictException({
          code: MOVEMENT_ORDER_ERROR_CODES.STATE_CHANGED,
          message: 'Movement Order vừa thay đổi trạng thái. Vui lòng tải lại dữ liệu.',
        });
      }

      const updated = await tx.movementOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: MOVEMENT_ORDER_DETAIL_INCLUDE,
      });

      await this.containerEventService.record(tx, {
        containerVisitId: order.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.MOVEMENT_ORDER_CANCELLED,
        actorUserId: actorId,
        referenceType: 'movement_order',
        referenceId: order.id,
        note: dto.reason || MOVEMENT_ORDER_DEFAULT_CANCEL_NOTE,
      });

      return { ...updated, cancelReason: dto.reason?.trim() || null };
    });
  }

  async getUsableForGateInOrThrow(
    tx: Prisma.TransactionClient,
    containerVisitId: string,
    icdId: string,
  ) {
    const now = new Date();
    const order = await tx.movementOrder.findFirst({
      where: {
        containerVisitId,
        containerVisit: {
          icdId,
        },
        status: MovementOrderStatus.AUTHORIZED,
        expiresAt: {
          gt: now,
        },
      },
    });

    if (!order) {
      throw new ConflictException({
        code: MOVEMENT_ORDER_ERROR_CODES.ORDER_EXPIRED,
        message:
          'Container Visit không có Movement Order nào ở trạng thái AUTHORIZED và còn hiệu lực.',
      });
    }

    return order;
  }
}
