import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GatePassStatus,
  Prisma,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { toStatusCounts } from '../../../common/utils/status-counts.util';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CreateReleaseOrderDto } from '../dtos/create-release-order.dto';
import { QueryReleaseOrdersDto } from '../dtos/query-release-orders.dto';
import {
  buildReleaseOrderListOrderBy,
  buildReleaseOrderListWhere,
} from '../utils/release-order-list-query.util';

export const RELEASE_ORDER_ERROR_CODES = {
  RELEASE_ORDER_NOT_FOUND: 'RELEASE_ORDER_NOT_FOUND',
  RELEASE_ORDER_INVALID_STATE: 'RELEASE_ORDER_INVALID_STATE',
  CONSIGNEE_NOT_FOUND: 'CONSIGNEE_NOT_FOUND',
  RELEASE_ORDER_ALREADY_CANCELLED: 'RELEASE_ORDER_ALREADY_CANCELLED',
  RELEASE_ORDER_CANNOT_AUTHORIZE: 'RELEASE_ORDER_CANNOT_AUTHORIZE',
  RELEASE_ORDER_IN_USE: 'RELEASE_ORDER_IN_USE',
  RELEASE_ORDER_CONTAINER_NOT_FOUND: 'RELEASE_ORDER_CONTAINER_NOT_FOUND',
} as const;

const RELEASE_ORDER_INCLUDE = {
  consignee: { select: { id: true, name: true } },
  authorizedBy: { select: { id: true, name: true } },
  items: {
    include: {
      containerVisit: {
        select: {
          id: true,
          container: { select: { containerNumber: true } },
        },
      },
    },
  },
  _count: { select: { items: true } },
} satisfies Prisma.ReleaseOrderInclude;

@Injectable()
export class ReleaseOrderService {
  constructor(private readonly prisma: PrismaService) {}

  private isPortalRole(actor: AuthenticatedUser): boolean {
    const codes = actor.roleCodes ?? [];
    return codes.includes('CONSIGNEE') || codes.includes('AGENT');
  }

  /**
   * Consignee a CONSIGNEE/AGENT account is limited to; undefined for internal staff.
   * Fails closed: a portal account with no linked consignee must not see every consignee.
   */
  private portalConsigneeScope(actor: AuthenticatedUser): string | undefined {
    if (!this.isPortalRole(actor)) {
      return undefined;
    }
    if (!actor.consigneeId) {
      throw new ForbiddenException({
        code: 'CUSTOMER_SCOPE_NOT_CONFIGURED',
        message:
          'Tài khoản chưa được liên kết với phạm vi chủ hàng hoặc đại lý. Vui lòng liên hệ quản trị viên.',
      });
    }
    return actor.consigneeId;
  }

  async findMany(query: QueryReleaseOrdersDto, actor: AuthenticatedUser) {
    const { page, pageSize } = query;
    const skip = (page - 1) * pageSize;

    // CONSIGNEE/AGENT can only view their own consignee's orders
    const effectiveConsigneeId = this.isPortalRole(actor)
      ? this.portalConsigneeScope(actor)
      : (query.consigneeId ?? undefined);

    const where = buildReleaseOrderListWhere(actor.icdId, effectiveConsigneeId, query);
    const countWhere = buildReleaseOrderListWhere(actor.icdId, effectiveConsigneeId, query, {
      includeStatus: false,
    });

    const [data, total] = await Promise.all([
      this.prisma.releaseOrder.findMany({
        where,
        include: RELEASE_ORDER_INCLUDE,
        skip,
        take: pageSize,
        orderBy: buildReleaseOrderListOrderBy(query),
      }),
      this.prisma.releaseOrder.count({ where }),
    ]);
    const groups = await this.prisma.releaseOrder.groupBy({
      by: ['status'],
      where: countWhere,
      _count: { _all: true },
    });

    return {
      data,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(ReleaseOrderStatus), groups),
      },
    };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    // Another consignee's order answers 404, so a portal account cannot probe ids.
    const consigneeId = this.portalConsigneeScope(actor);
    const record = await this.prisma.releaseOrder.findFirst({
      where: { id, siteId: actor.icdId, ...(consigneeId ? { consigneeId } : {}) },
      include: RELEASE_ORDER_INCLUDE,
    });
    if (!record) {
      throw new NotFoundException({
        code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_NOT_FOUND,
        message: `Không tìm thấy lệnh xuất hàng ${id}.`,
      });
    }
    return record;
  }

  async create(
    dto: CreateReleaseOrderDto,
    actor: AuthenticatedUser,
    options: { createdByPortal?: boolean } = {},
  ) {
    // CONSIGNEE/AGENT may only create orders for their own consignee
    if (this.isPortalRole(actor) && dto.consigneeId !== actor.consigneeId) {
      throw new BadRequestException({
        code: 'RELEASE_ORDER_CONSIGNEE_MISMATCH',
        message: 'Bạn chỉ có thể tạo lệnh xuất hàng cho khách hàng của chính mình.',
      });
    }

    // Consignee là danh mục dùng chung (không gắn ICD), chỉ cần tồn tại.
    const consignee = await this.prisma.consignee.findFirst({
      where: { id: dto.consigneeId },
    });
    if (!consignee) {
      throw new NotFoundException({
        code: RELEASE_ORDER_ERROR_CODES.CONSIGNEE_NOT_FOUND,
        message: `Không tìm thấy khách hàng ${dto.consigneeId}.`,
      });
    }

    await this.assertItemVisitsAccessible(dto, actor);

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.releaseOrder.create({
        data: {
          siteId: actor.icdId,
          consigneeId: dto.consigneeId,
          referenceNumber: dto.referenceNumber ?? null,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          notes: dto.notes ?? null,
          createdByPortal: options.createdByPortal ?? false,
          items: dto.items?.length
            ? {
                create: dto.items.map((item) => ({
                  containerNumber: item.containerNumber ?? null,
                  containerVisitId: item.containerVisitId ?? null,
                  status: ReleaseOrderItemStatus.PENDING,
                })),
              }
            : undefined,
        },
        include: RELEASE_ORDER_INCLUDE,
      });
      return created;
    });
  }

  async authorize(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Lock and re-read
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM release_order WHERE id = ${id} AND site_id = ${actor.icdId} FOR UPDATE`,
      );

      const order = await tx.releaseOrder.findFirst({
        where: { id, siteId: actor.icdId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException({
          code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_NOT_FOUND,
          message: `Không tìm thấy lệnh xuất hàng ${id}.`,
        });
      }

      if (order.status !== ReleaseOrderStatus.PENDING) {
        throw new ConflictException({
          code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_INVALID_STATE,
          message: `Lệnh xuất hàng phải ở trạng thái PENDING mới có thể phê duyệt. Trạng thái hiện tại: ${order.status}.`,
        });
      }

      // Spec D-1: all items must have containerNumber or containerVisitId
      const unidentified = order.items.filter(
        (item) => !item.containerNumber && !item.containerVisitId,
      );
      if (unidentified.length > 0) {
        throw new BadRequestException({
          code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_CANNOT_AUTHORIZE,
          message: 'Tất cả các container phải có số container hoặc mã chuyến để phê duyệt.',
        });
      }

      const updated = await tx.releaseOrder.update({
        where: { id },
        data: {
          status: ReleaseOrderStatus.AUTHORIZED,
          authorizedAt: new Date(),
          authorizedById: actor.id,
        },
        include: RELEASE_ORDER_INCLUDE,
      });
      return updated;
    });
  }

  async cancel(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Mọi khóa phải lấy TRƯỚC lần đọc thường đầu tiên: snapshot REPEATABLE READ
      // của MySQL mở ở lần đọc thường đầu tiên, nên các kiểm tra phía dưới chỉ
      // thấy Gate Pass vừa phát hành song song khi snapshot mở sau khi chờ khóa.
      const [locked] = await tx.$queryRaw<Array<{ status: ReleaseOrderStatus }>>(
        Prisma.sql`SELECT status FROM release_order WHERE id = ${id} AND site_id = ${actor.icdId} FOR UPDATE`,
      );
      if (locked?.status === ReleaseOrderStatus.AUTHORIZED) {
        await this.lockPendingItemVisits(tx, id, actor.icdId);
      }

      const order = await tx.releaseOrder.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!order) {
        throw new NotFoundException({
          code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_NOT_FOUND,
          message: `Không tìm thấy lệnh xuất hàng ${id}.`,
        });
      }

      if (order.status === ReleaseOrderStatus.CANCELLED) {
        throw new ConflictException({
          code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_ALREADY_CANCELLED,
          message: `Lệnh xuất hàng đã bị hủy.`,
        });
      }

      if (order.status === ReleaseOrderStatus.FULFILLED) {
        throw new BadRequestException({
          code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_INVALID_STATE,
          message: `Không thể hủy lệnh xuất hàng đã hoàn thành.`,
        });
      }

      // Spec §9: không huỷ được RO đang gắn với Gate Pass còn hiệu lực
      if (order.status === ReleaseOrderStatus.AUTHORIZED) {
        await this.assertNotInUseByActiveGatePass(tx, id, actor.icdId);
      }

      const updated = await tx.releaseOrder.update({
        where: { id },
        data: { status: ReleaseOrderStatus.CANCELLED },
        include: RELEASE_ORDER_INCLUDE,
      });
      return updated;
    });
  }

  /**
   * Mỗi containerVisitId trong lệnh phải thuộc ICD của người tạo. Với khách
   * (CONSIGNEE/AGENT), container còn phải thuộc chủ hàng của chính họ: mọi
   * liên kết chủ hàng (visit, house B/L) khác null đều phải trùng, và phải có
   * ít nhất một liên kết. Container không đạt trả cùng lỗi "không tìm thấy"
   * để không lộ container của chủ hàng khác.
   */
  private async assertItemVisitsAccessible(
    dto: CreateReleaseOrderDto,
    actor: AuthenticatedUser,
  ): Promise<void> {
    const visitIds = [
      ...new Set(
        (dto.items ?? [])
          .map((item) => item.containerVisitId)
          .filter((value): value is string => Boolean(value)),
      ),
    ];
    if (visitIds.length === 0) {
      return;
    }

    const visits = await this.prisma.containerVisit.findMany({
      where: { id: { in: visitIds }, icdId: actor.icdId },
      select: { id: true, consigneeId: true, houseBl: { select: { consigneeId: true } } },
    });
    const visitsById = new Map(visits.map((visit) => [visit.id, visit]));
    const customerConsigneeId = this.isPortalRole(actor) ? actor.consigneeId : undefined;

    const inaccessible = visitIds.filter((visitId) => {
      const visit = visitsById.get(visitId);
      if (!visit) {
        return true;
      }
      if (customerConsigneeId === undefined) {
        return false;
      }
      const links = [visit.consigneeId, visit.houseBl?.consigneeId].filter(
        (value): value is string => Boolean(value),
      );
      return links.length === 0 || links.some((link) => link !== customerConsigneeId);
    });

    if (inaccessible.length > 0) {
      throw new BadRequestException({
        code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_CONTAINER_NOT_FOUND,
        message: 'Không tìm thấy container được chọn trong lệnh xuất hàng.',
      });
    }
  }

  /**
   * Match a container visit to the next PENDING release order item for a given release order.
   * Called by GateOutService after a successful gate-out, with icdId scoping already enforced.
   */
  async matchContainerToItem(
    releaseOrderId: string,
    containerVisitId: string,
    tx: Prisma.TransactionClient,
    containerNumber?: string,
  ) {
    const item = await tx.releaseOrderItem.findFirst({
      where: {
        releaseOrderId,
        status: ReleaseOrderItemStatus.PENDING,
        // Gate-out matches the exact container line, never an arbitrary pending line of the order.
        ...(containerNumber ? { containerNumber } : {}),
      },
    });

    if (!item) return;

    await tx.releaseOrderItem.update({
      where: { id: item.id },
      data: {
        containerVisitId,
        status: ReleaseOrderItemStatus.MATCHED,
      },
    });

    // Check if all items matched → fulfill the order
    const remaining = await tx.releaseOrderItem.count({
      where: {
        releaseOrderId,
        status: ReleaseOrderItemStatus.PENDING,
      },
    });

    if (remaining === 0) {
      await tx.releaseOrder.update({
        where: { id: releaseOrderId },
        data: { status: ReleaseOrderStatus.FULFILLED },
      });
    }
  }

  /**
   * GatePassService.issue phát hành Gate Pass dưới khóa FOR UPDATE của dòng
   * container_visit. Khóa chia sẻ cùng các dòng đó để chờ giao dịch phát hành
   * đang chạy kết thúc, và chặn phát hành mới cho tới khi lệnh huỷ xong.
   * Chỉ dùng locking read để không mở snapshot sớm.
   */
  private async lockPendingItemVisits(
    tx: Prisma.TransactionClient,
    releaseOrderId: string,
    icdId: string,
  ): Promise<void> {
    const items = await tx.$queryRaw<
      Array<{ containerVisitId: string | null; containerNumber: string | null }>
    >(
      Prisma.sql`SELECT container_visit_id AS containerVisitId, container_number AS containerNumber
        FROM release_order_item
        WHERE release_order_id = ${releaseOrderId} AND status = ${ReleaseOrderItemStatus.PENDING}
        FOR SHARE`,
    );

    const visitIds = items
      .map((item) => item.containerVisitId)
      .filter((value): value is string => Boolean(value));
    const containerNumbers = items
      .map((item) => item.containerNumber)
      .filter((value): value is string => Boolean(value));

    if (visitIds.length > 0) {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM container_visit
          WHERE icd_id = ${icdId} AND id IN (${Prisma.join(visitIds)})
          FOR SHARE`,
      );
    }
    if (containerNumbers.length > 0) {
      await tx.$queryRaw(
        Prisma.sql`SELECT cv.id FROM container_visit cv
          JOIN container c ON c.id = cv.container_id
          WHERE cv.icd_id = ${icdId} AND c.container_number IN (${Prisma.join(containerNumbers)})
          FOR SHARE`,
      );
    }
  }

  private async assertNotInUseByActiveGatePass(
    tx: Prisma.TransactionClient,
    releaseOrderId: string,
    icdId: string,
  ): Promise<void> {
    const items = await tx.releaseOrderItem.findMany({
      where: { releaseOrderId, status: ReleaseOrderItemStatus.PENDING },
      select: { containerVisitId: true, containerNumber: true },
    });

    const visitIds = items
      .map((item) => item.containerVisitId)
      .filter((value): value is string => Boolean(value));
    const containerNumbers = items
      .map((item) => item.containerNumber)
      .filter((value): value is string => Boolean(value));

    const containerMatchers: Prisma.ContainerVisitWhereInput[] = [];
    if (visitIds.length > 0) {
      containerMatchers.push({ id: { in: visitIds } });
    }
    if (containerNumbers.length > 0) {
      containerMatchers.push({ container: { containerNumber: { in: containerNumbers } } });
    }
    if (containerMatchers.length === 0) {
      return;
    }

    const activePass = await tx.gatePass.findFirst({
      where: {
        status: GatePassStatus.ACTIVE,
        expiresAt: { gt: new Date() },
        containerVisit: { icdId, OR: containerMatchers },
      },
      select: { id: true, code: true },
    });

    if (activePass) {
      throw new ConflictException({
        code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_IN_USE,
        message: 'Lệnh xuất hàng đang gắn với Gate Pass còn hiệu lực.',
        details: { gatePassId: activePass.id, gatePassCode: activePass.code },
      });
    }
  }
}
