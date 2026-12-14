import type { Prisma } from '../../../generated/prisma/client';
import type { QueryTruckVisitsDto, TruckVisitSortField } from '../dto/query-truck-visits.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildTruckVisitListWhere(
  icdId: string,
  query: QueryTruckVisitsDto,
  options: { includeStatus?: boolean } = {},
): Prisma.TruckVisitWhereInput {
  const where: Prisma.TruckVisitWhereInput = { icdId };
  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.visitType) where.visitType = query.visitType;
  if (query.transporterId) where.transporterId = query.transporterId;
  const visitCode = text(query.visitCode);
  if (visitCode) where.visitCode = { contains: visitCode };
  const gateLane = text(query.gateLane);
  if (gateLane) where.gateLane = { contains: gateLane };

  const and: Prisma.TruckVisitWhereInput[] = [];
  const search = text(query.search);
  if (search) {
    and.push({
      OR: [
        { visitCode: { contains: search } },
        { vehiclePlate: { contains: search } },
        { trailerPlate: { contains: search } },
        { driverName: { contains: search } },
        { driverPhone: { contains: search } },
      ],
    });
  }
  const plate = text(query.plate);
  if (plate) and.push({ OR: [{ vehiclePlate: { contains: plate } }, { trailerPlate: { contains: plate } }] });
  const driver = text(query.driver);
  if (driver) and.push({ OR: [{ driverName: { contains: driver } }, { driverPhone: { contains: driver } }] });
  const containerNumber = text(query.containerNumber);
  if (containerNumber) {
    and.push({
      containers: { some: { containerVisit: { container: { containerNumber: { contains: containerNumber } } } } },
    });
  }
  if (and.length > 0) where.AND = and;
  return where;
}

const ORDER_BY: Record<TruckVisitSortField, (order: SortOrder) => Prisma.TruckVisitOrderByWithRelationInput> = {
  createdAt: (order) => ({ createdAt: order }),
  appointmentAt: (order) => ({ appointmentAt: order }),
  arrivedAt: (order) => ({ arrivedAt: order }),
  visitCode: (order) => ({ visitCode: order }),
  vehiclePlate: (order) => ({ vehiclePlate: order }),
};

export function buildTruckVisitListOrderBy(query: QueryTruckVisitsDto): Prisma.TruckVisitOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
