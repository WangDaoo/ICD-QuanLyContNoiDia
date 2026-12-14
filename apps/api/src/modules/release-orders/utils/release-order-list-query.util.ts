import type { Prisma } from '../../../generated/prisma/client';
import type {
  QueryReleaseOrdersDto,
  ReleaseOrderSortField,
} from '../dtos/query-release-orders.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildReleaseOrderListWhere(
  siteId: string,
  consigneeId: string | undefined,
  query: QueryReleaseOrdersDto,
  options: { includeStatus?: boolean } = {},
): Prisma.ReleaseOrderWhereInput {
  const where: Prisma.ReleaseOrderWhereInput = { siteId };

  if (options.includeStatus !== false && query.status) {
    where.status = query.status;
  }

  if (consigneeId) {
    where.consigneeId = consigneeId;
  }

  const refNum = text(query.referenceNumber);
  if (refNum) {
    where.referenceNumber = { contains: refNum };
  }

  const and: Prisma.ReleaseOrderWhereInput[] = [];

  const containerNumber = text(query.containerNumber);
  if (containerNumber) {
    and.push({
      items: {
        some: {
          OR: [
            { containerNumber: { contains: containerNumber } },
            {
              containerVisit: {
                container: { containerNumber: { contains: containerNumber } },
              },
            },
          ],
        },
      },
    });
  }

  if (and.length > 0) {
    where.AND = and;
  }

  return where;
}

const ORDER_BY: Record<
  ReleaseOrderSortField,
  (order: SortOrder) => Prisma.ReleaseOrderOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  validUntil: (order) => ({ validUntil: order }),
  authorizedAt: (order) => ({ authorizedAt: order }),
  referenceNumber: (order) => ({ referenceNumber: order }),
};

export function buildReleaseOrderListOrderBy(
  query: QueryReleaseOrdersDto,
): Prisma.ReleaseOrderOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
