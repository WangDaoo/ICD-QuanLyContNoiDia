import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { PaginationQueryDto, getPaginationMeta } from '../../common/dto/pagination-query.dto';
import { ReleaseOrderService } from '../release-orders/services/release-order.service';
import { CreateReleaseOrderDto } from '../release-orders/dtos/create-release-order.dto';

const PORTAL_SCOPED_ROLES = ['CONSIGNEE', 'AGENT'] as const;

/**
 * PortalService — read-only/self-service data scoped to a consignee.
 *
 * All queries are scoped to `actor.icdId`.  The `consigneeId` parameter
 * identifies the consignee whose data the caller wishes to access; it is
 * provided explicitly in the request because there is currently no
 * User→Consignee foreign-key in the User model.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly releaseOrderService: ReleaseOrderService,
  ) {}

  /**
   * For CONSIGNEE/AGENT roles, enforce that the requested consigneeId matches the caller's
   * own consigneeId (populated from User.consigneeId at auth time).
   * Other roles (ADMIN/MANAGER/OPERATOR/GATE_STAFF/YARD_STAFF) bypass the check.
   */
  private assertConsigneeAccess(consigneeId: string, actor: AuthenticatedUser): void {
    const isPortalRole = PORTAL_SCOPED_ROLES.some((role) => actor.roleCodes.includes(role));
    if (isPortalRole && actor.consigneeId !== consigneeId) {
      throw new ForbiddenException({
        code: 'PORTAL_ACCESS_DENIED',
        message: 'Bạn không có quyền truy cập dữ liệu của chủ hàng này.',
      });
    }
  }

  async getContainers(query: PaginationQueryDto, consigneeId: string, actor: AuthenticatedUser) {
    this.assertConsigneeAccess(consigneeId, actor);
    const { page, pageSize } = query;
    const skip = (page - 1) * pageSize;

    const where = {
      icdId: actor.icdId,
      houseBl: { consigneeId },
    };

    const [data, total] = await Promise.all([
      this.prisma.containerVisit.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          container: { select: { containerNumber: true, isoCode: true } },
          houseBl: {
            include: {
              masterBl: { select: { mblNumber: true, manifest: { select: { vesselName: true } } } },
              consignee: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.containerVisit.count({ where }),
    ]);

    return { data, meta: getPaginationMeta(page, pageSize, total) };
  }

  async getInvoices(query: PaginationQueryDto, consigneeId: string, actor: AuthenticatedUser) {
    this.assertConsigneeAccess(consigneeId, actor);
    const { page, pageSize } = query;
    const skip = (page - 1) * pageSize;

    const where = {
      serviceOrder: {
        icdId: actor.icdId,
        consigneeId,
      },
    };

    const [data, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { issuedAt: 'desc' },
        include: {
          serviceOrder: {
            select: {
              id: true,
              containerVisitId: true,
              consigneeId: true,
            },
          },
        },
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return { data, meta: getPaginationMeta(page, pageSize, total) };
  }

  async getReleaseOrders(
    query: PaginationQueryDto,
    consigneeId: string,
    actor: AuthenticatedUser,
  ) {
    this.assertConsigneeAccess(consigneeId, actor);
    const { page, pageSize } = query;
    const skip = (page - 1) * pageSize;

    const where = {
      siteId: actor.icdId,
      consigneeId,
    };

    const [data, total] = await Promise.all([
      this.prisma.releaseOrder.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          consignee: { select: { name: true } },
          items: true,
        },
      }),
      this.prisma.releaseOrder.count({ where }),
    ]);

    return { data, meta: getPaginationMeta(page, pageSize, total) };
  }

  async createReleaseOrder(dto: CreateReleaseOrderDto, actor: AuthenticatedUser) {
    this.assertConsigneeAccess(dto.consigneeId, actor);
    return this.releaseOrderService.create(dto, actor, { createdByPortal: true });
  }
}
