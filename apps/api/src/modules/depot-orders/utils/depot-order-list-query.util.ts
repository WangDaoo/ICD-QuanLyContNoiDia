import type { Prisma } from '../../../generated/prisma/client';
import type { DepotOrderSortField, QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';

type SortOrder = 'asc' | 'desc';

export function buildDepotOrderListWhere(
  siteId: string,
  query: QueryDepotOrdersDto,
  options: { includeStatus?: boolean } = {},
): Prisma.DepotOrderWhereInput {
  const where: Prisma.DepotOrderWhereInput = { siteId };
  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.shippingLineId) where.shippingLineId = query.shippingLineId;
  if (query.orderType) where.orderType = query.orderType;
  if (query.referenceNumber) where.referenceNumber = { contains: query.referenceNumber };
  return where;
}

const ORDER_BY: Record<
  DepotOrderSortField,
  (order: SortOrder) => Prisma.DepotOrderOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  dueDate: (order) => ({ dueDate: order }),
  referenceNumber: (order) => ({ referenceNumber: order }),
};

export function buildDepotOrderListOrderBy(
  query: QueryDepotOrdersDto,
): Prisma.DepotOrderOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
