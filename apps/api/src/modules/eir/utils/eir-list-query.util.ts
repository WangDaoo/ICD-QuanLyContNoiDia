import type { Prisma } from '../../../generated/prisma/client';
import type { EirSortField, QueryEirDto } from '../dtos/query-eir.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** Ngày không đọc được thì bỏ qua thay vì để Prisma ném lỗi (spec §8: tham số hỏng → mặc định). */
function dateOf(value: string | undefined): Date | undefined {
  const raw = text(value);
  if (!raw) return undefined;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** `includeType: false` dựng `where` cho `statusCounts` (đếm mọi loại EIR, giữ các bộ lọc khác). */
export function buildEirListWhere(
  siteId: string,
  query: QueryEirDto,
  options: { includeType?: boolean } = {},
): Prisma.EirRecordWhereInput {
  const where: Prisma.EirRecordWhereInput = { siteId };
  if (options.includeType !== false && query.eirType) where.eirType = query.eirType;
  if (query.conditionCode) where.conditionCode = query.conditionCode;
  if (query.containerVisitId) where.containerVisitId = query.containerVisitId;
  const from = dateOf(query.fromDate);
  const to = dateOf(query.toDate);
  if (from || to) where.createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  const containerNumber = text(query.containerNumber)?.toUpperCase();
  if (containerNumber) {
    where.containerVisit = { container: { containerNumber: { contains: containerNumber } } };
  }
  return where;
}

const ORDER_BY: Record<EirSortField, (order: SortOrder) => Prisma.EirRecordOrderByWithRelationInput> = {
  createdAt: (order) => ({ createdAt: order }),
  conditionCode: (order) => ({ conditionCode: order }),
};

export function buildEirListOrderBy(query: QueryEirDto): Prisma.EirRecordOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
