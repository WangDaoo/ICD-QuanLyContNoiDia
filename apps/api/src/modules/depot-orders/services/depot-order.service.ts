import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DepotOrderStatus, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CreateDepotOrderDto } from '../dtos/create-depot-order.dto';
import { QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';
import { buildDepotOrderListOrderBy, buildDepotOrderListWhere } from '../utils/depot-order-list-query.util';
import { toStatusCounts } from '../../../common/utils/status-counts.util';

export const DEPOT_ORDER_ERROR_CODES = {
  DEPOT_ORDER_NOT_FOUND: 'DEPOT_ORDER_NOT_FOUND',
  DEPOT_ORDER_INVALID_STATE: 'DEPOT_ORDER_INVALID_STATE',
  SHIPPING_LINE_NOT_FOUND: 'SHIPPING_LINE_NOT_FOUND',
  DEPOT_ORDER_ALREADY_CANCELLED: 'DEPOT_ORDER_ALREADY_CANCELLED',
} as const;

const DEPOT_ORDER_INCLUDE = {
  shippingLine: { select: { id: true, name: true, scacCode: true } },
  _count: { select: { visits: true } },
} satisfies Prisma.DepotOrderInclude;

@Injectable()
export class DepotOrderService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(query: QueryDepotOrdersDto, actor: AuthenticatedUser) {
    const { page, pageSize } = query;
    const skip = (page - 1) * pageSize;
    const where = buildDepotOrderListWhere(actor.icdId, query);
    const countWhere = buildDepotOrderListWhere(actor.icdId, query, { includeStatus: false });

    const [data, total] = await Promise.all([
      this.prisma.depotOrder.findMany({
        where,
        include: DEPOT_ORDER_INCLUDE,
        skip,
        take: pageSize,
        orderBy: buildDepotOrderListOrderBy(query),
      }),
      this.prisma.depotOrder.count({ where }),
    ]);
    const groups = await this.prisma.depotOrder.groupBy({
      by: ['status'],
      where: countWhere,
      _count: { _all: true },
    });

    return {
      data,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(DepotOrderStatus), groups),
      },
    };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const record = await this.prisma.depotOrder.findFirst({
      where: { id, siteId: actor.icdId },
      include: {
        ...DEPOT_ORDER_INCLUDE,
        visits: {
          select: {
            id: true,
            container: { select: { containerNumber: true } },
            state: true,
          },
          take: 50,
        },
      },
    });
    if (!record) {
      throw new NotFoundException({
        code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_NOT_FOUND,
        message: `Không tìm thấy lệnh kho depot ${id}.`,
      });
    }
    return record;
  }

  async create(dto: CreateDepotOrderDto, actor: AuthenticatedUser) {
    // Validate shipping line exists
    const shippingLine = await this.prisma.shippingLine.findFirst({
      where: { id: dto.shippingLineId },
    });
    if (!shippingLine) {
      throw new NotFoundException({
        code: DEPOT_ORDER_ERROR_CODES.SHIPPING_LINE_NOT_FOUND,
        message: `Không tìm thấy hãng tàu ${dto.shippingLineId}.`,
      });
    }

    const created = await this.prisma.depotOrder.create({
      data: {
        siteId: actor.icdId,
        shippingLineId: dto.shippingLineId,
        orderType: dto.orderType,
        quantity: dto.quantity ?? 0,
        referenceNumber: dto.referenceNumber ?? null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        notes: dto.notes ?? null,
        status: DepotOrderStatus.DRAFT,
      },
      include: DEPOT_ORDER_INCLUDE,
    });

    return created;
  }

  async activate(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM depot_order WHERE id = ${id} AND site_id = ${actor.icdId} FOR UPDATE`,
      );

      const order = await tx.depotOrder.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!order) {
        throw new NotFoundException({
          code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_NOT_FOUND,
          message: `Không tìm thấy lệnh kho depot ${id}.`,
        });
      }

      if (order.status !== DepotOrderStatus.DRAFT) {
        throw new ConflictException({
          code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_INVALID_STATE,
          message: `Lệnh kho depot phải ở trạng thái DRAFT mới có thể kích hoạt. Trạng thái hiện tại: ${order.status}.`,
        });
      }

      const updated = await tx.depotOrder.update({
        where: { id },
        data: { status: DepotOrderStatus.ACTIVE },
        include: DEPOT_ORDER_INCLUDE,
      });
      return updated;
    });
  }

  async cancel(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const order = await tx.depotOrder.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!order) {
        throw new NotFoundException({
          code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_NOT_FOUND,
          message: `Không tìm thấy lệnh kho depot ${id}.`,
        });
      }

      if (order.status === DepotOrderStatus.CANCELLED) {
        throw new ConflictException({
          code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_ALREADY_CANCELLED,
          message: `Lệnh kho depot đã bị hủy.`,
        });
      }

      if (order.status === DepotOrderStatus.COMPLETED) {
        throw new BadRequestException({
          code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_INVALID_STATE,
          message: `Không thể hủy lệnh kho depot đã hoàn thành.`,
        });
      }

      const updated = await tx.depotOrder.update({
        where: { id },
        data: { status: DepotOrderStatus.CANCELLED },
        include: DEPOT_ORDER_INCLUDE,
      });
      return updated;
    });
  }

  async linkContainerVisit(id: string, containerVisitId: string, actor: AuthenticatedUser) {
    const order = await this.prisma.depotOrder.findFirst({
      where: { id, siteId: actor.icdId, status: DepotOrderStatus.ACTIVE },
    });
    if (!order) {
      throw new NotFoundException({
        code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_NOT_FOUND,
        message: `Không tìm thấy lệnh kho depot đang hoạt động với ID ${id}.`,
      });
    }

    const updated = await this.prisma.containerVisit.updateMany({
      where: { id: containerVisitId, icdId: actor.icdId },
      data: { depotOrderId: id },
    });

    if (updated.count === 0) {
      throw new NotFoundException({
        code: DEPOT_ORDER_ERROR_CODES.DEPOT_ORDER_NOT_FOUND,
        message: `Không tìm thấy container visit ${containerVisitId} trong cùng ICD.`,
      });
    }

    return this.findById(id, actor);
  }
}
