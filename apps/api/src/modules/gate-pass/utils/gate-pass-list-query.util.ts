// apps/api/src/modules/gate-pass/utils/gate-pass-list-query.util.ts
import { GatePassStatus, type Prisma } from '../../../generated/prisma/client';
import type { GatePassSortField } from '../dto/query-gate-passes.dto';

type SortOrder = 'asc' | 'desc';

export interface GatePassListQuery {
  status?: GatePassStatus;
  code?: string;
  containerNumber?: string;
  vehiclePlate?: string;
  receiverName?: string;
  issuedFrom?: string;
  issuedTo?: string;
  sortBy?: GatePassSortField;
  sortOrder?: SortOrder;
}

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Phiếu ACTIVE đã quá `expiresAt` không còn dùng được (Gate-out từ chối) và bảng hiển thị là "Hết hạn",
 * nên tab lọc theo trạng thái hiệu lực thực tế chứ không theo cột `status` chưa kịp chuyển.
 */
function statusWhere(status: GatePassStatus, now: Date): Prisma.GatePassWhereInput {
  if (status === GatePassStatus.ACTIVE) return { status, expiresAt: { gt: now } };
  if (status === GatePassStatus.EXPIRED) {
    return { OR: [{ status }, { status: GatePassStatus.ACTIVE, expiresAt: { lte: now } }] };
  }
  return { status };
}

/** Phiếu không có cột ICD riêng — phạm vi ICD đi qua `containerVisit.icdId` (spec §6.1). */
export function buildGatePassListWhere(
  icdId: string,
  query: GatePassListQuery,
  options: { includeStatus?: boolean; now?: Date } = {},
): Prisma.GatePassWhereInput {
  const containerNumber = text(query.containerNumber);
  const where: Prisma.GatePassWhereInput = {
    containerVisit: containerNumber
      ? { icdId, container: { containerNumber: { contains: containerNumber } } }
      : { icdId },
  };
  if (options.includeStatus !== false && query.status) {
    Object.assign(where, statusWhere(query.status, options.now ?? new Date()));
  }
  const code = text(query.code);
  if (code) where.code = { contains: code };
  const vehiclePlate = text(query.vehiclePlate);
  if (vehiclePlate) where.vehiclePlate = { contains: vehiclePlate };
  const receiverName = text(query.receiverName);
  if (receiverName) where.receiverName = { contains: receiverName };
  if (query.issuedFrom || query.issuedTo) {
    where.issuedAt = {
      ...(query.issuedFrom ? { gte: new Date(query.issuedFrom) } : {}),
      ...(query.issuedTo ? { lte: new Date(query.issuedTo) } : {}),
    };
  }
  return where;
}

const ORDER_BY: Record<GatePassSortField, (order: SortOrder) => Prisma.GatePassOrderByWithRelationInput> = {
  issuedAt: (order) => ({ issuedAt: order }),
  expiresAt: (order) => ({ expiresAt: order }),
  usedAt: (order) => ({ usedAt: order }),
  code: (order) => ({ code: order }),
};

export function buildGatePassListOrderBy(
  query: Pick<GatePassListQuery, 'sortBy' | 'sortOrder'>,
): Prisma.GatePassOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder ?? 'desc';
  return [ORDER_BY[query.sortBy ?? 'issuedAt'](order), { id: order }];
}
