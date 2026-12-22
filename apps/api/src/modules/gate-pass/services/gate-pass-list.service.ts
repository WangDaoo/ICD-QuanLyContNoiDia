// apps/api/src/modules/gate-pass/services/gate-pass-list.service.ts
import { Injectable } from '@nestjs/common';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { toStatusCounts } from '../../../common/utils/status-counts.util';
import { PrismaService } from '../../../database/prisma.service';
import { GatePassStatus, type Prisma } from '../../../generated/prisma/client';
import {
  buildGatePassListOrderBy,
  buildGatePassListWhere,
  type GatePassListQuery,
} from '../utils/gate-pass-list-query.util';

/** Cột trả cho bảng Xuất cổng. Liệt kê tường minh để `qrTokenHash` không bao giờ lọt ra (spec §6.1). */
export const GATE_PASS_LIST_SELECT = {
  id: true,
  code: true,
  status: true,
  containerVisitId: true,
  issuedAt: true,
  expiresAt: true,
  usedAt: true,
  vehiclePlate: true,
  receiverName: true,
  receiverIdNumber: true,
  containerVisit: {
    select: { id: true, container: { select: { containerNumber: true, size: true, type: true } } },
  },
  issuedByUser: { select: { id: true, name: true } },
} satisfies Prisma.GatePassSelect;

export interface GatePassListParams extends GatePassListQuery {
  page?: number;
  pageSize?: number;
}

@Injectable()
export class GatePassListService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(icdId: string, query: GatePassListParams = {}, now: Date = new Date()) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const where = buildGatePassListWhere(icdId, query, { now });
    const countWhere = buildGatePassListWhere(icdId, query, { includeStatus: false });

    const [total, items, groups, overdueActive] = await Promise.all([
      this.prisma.gatePass.count({ where }),
      this.prisma.gatePass.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: buildGatePassListOrderBy(query),
        select: GATE_PASS_LIST_SELECT,
      }),
      this.prisma.gatePass.groupBy({ by: ['status'], where: countWhere, _count: { _all: true } }),
      this.prisma.gatePass.count({
        where: { ...countWhere, status: GatePassStatus.ACTIVE, expiresAt: { lte: now } },
      }),
    ]);

    // Phiếu ACTIVE đã quá hạn được đếm ở tab Hết hạn, khớp với tab lọc và nhãn trạng thái trên bảng.
    const statusCounts = toStatusCounts(Object.values(GatePassStatus), groups);
    statusCounts.ACTIVE -= overdueActive;
    statusCounts.EXPIRED += overdueActive;

    return {
      data: items,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts,
      },
    };
  }
}
