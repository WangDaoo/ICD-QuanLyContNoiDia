import type { Prisma } from '../../../generated/prisma/client';
import type {
  MovementOrderSortField,
  QueryMovementOrdersDto,
} from '../dto/query-movement-orders.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildMovementOrderListWhere(
  icdId: string,
  query: QueryMovementOrdersDto,
  options: { includeStatus?: boolean } = {},
): Prisma.MovementOrderWhereInput {
  const where: Prisma.MovementOrderWhereInput = { containerVisit: { icdId } };
  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.containerVisitId) where.containerVisitId = query.containerVisitId;

  const and: Prisma.MovementOrderWhereInput[] = [];

  const search = text(query.search);
  if (search) {
    and.push({
      OR: [
        { containerVisit: { container: { containerNumber: { contains: search } } } },
        { containerVisit: { houseBl: { hblNumber: { contains: search } } } },
        {
          containerVisit: {
            houseBl: { masterBl: { manifest: { manifestNo: { contains: search } } } },
          },
        },
      ],
    });
  }

  const containerNumber = text(query.containerNumber);
  if (containerNumber) {
    and.push({
      containerVisit: { container: { containerNumber: { contains: containerNumber } } },
    });
  }

  const manifestNo = text(query.manifestNo);
  if (manifestNo) {
    and.push({
      containerVisit: {
        houseBl: { masterBl: { manifest: { manifestNo: { contains: manifestNo } } } },
      },
    });
  }

  const hblNumber = text(query.hblNumber);
  if (hblNumber) {
    and.push({ containerVisit: { houseBl: { hblNumber: { contains: hblNumber } } } });
  }

  const consigneeName = text(query.consigneeName);
  if (consigneeName) {
    and.push({
      containerVisit: { houseBl: { consignee: { name: { contains: consigneeName } } } },
    });
  }

  if (and.length > 0) where.AND = and;
  return where;
}

const ORDER_BY: Record<
  MovementOrderSortField,
  (order: SortOrder) => Prisma.MovementOrderOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  expiresAt: (order) => ({ expiresAt: order }),
  authorizedAt: (order) => ({ authorizedAt: order }),
};

export function buildMovementOrderListOrderBy(
  query: QueryMovementOrdersDto,
): Prisma.MovementOrderOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
