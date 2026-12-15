import type { Prisma } from '../../../generated/prisma/client';
import type {
  ManifestSortField,
  QueryManifestsDto,
} from '../dto/manifest/query-manifests.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildManifestListWhere(
  icdId: string,
  query: QueryManifestsDto,
  options: { includeStatus?: boolean } = {},
): Prisma.ManifestWhereInput {
  const where: Prisma.ManifestWhereInput = { icdId };

  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.shippingLineId) where.shippingLineId = query.shippingLineId;

  if (query.etaFrom || query.etaTo) {
    where.eta = {
      ...(query.etaFrom ? { gte: new Date(query.etaFrom) } : {}),
      ...(query.etaTo ? { lte: new Date(query.etaTo) } : {}),
    };
  }

  const and: Prisma.ManifestWhereInput[] = [];

  const search = text(query.search);
  if (search) {
    and.push({
      OR: [
        { manifestNo: { contains: search } },
        { vesselName: { contains: search } },
        { voyageNo: { contains: search } },
      ],
    });
  }

  const vessel = text(query.vessel);
  if (vessel) {
    and.push({
      OR: [
        { vesselName: { contains: vessel } },
        { voyageNo: { contains: vessel } },
      ],
    });
  }

  const manifestNo = text(query.manifestNo);
  if (manifestNo) {
    and.push({ manifestNo: { contains: manifestNo } });
  }

  if (and.length > 0) where.AND = and;
  return where;
}

const ORDER_BY: Record<
  ManifestSortField,
  (order: SortOrder) => Prisma.ManifestOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  eta: (order) => ({ eta: order }),
  manifestNo: (order) => ({ manifestNo: order }),
};

export function buildManifestListOrderBy(
  query: QueryManifestsDto,
): Prisma.ManifestOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
