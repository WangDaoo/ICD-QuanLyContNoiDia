import { TroubleCaseStatus, type Prisma } from '../../../generated/prisma/client';
import type {
  QueryTroubleGateDto,
  TroubleGateSortField,
  TroubleGateStatus,
} from '../dtos/query-trouble-gate.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export const TROUBLE_GATE_STATUS_WHERE: Record<TroubleGateStatus, Prisma.ContainerVisitWhereInput> = {
  STUCK: { troubleCases: { some: { status: TroubleCaseStatus.OPEN } } },
  READY: { troubleCases: { none: { status: TroubleCaseStatus.OPEN } } },
  PRIORITY: { priorityFlag: true },
};

/**
 * `status` mặc định lấy từ query; truyền `null` hoặc một tab khác để đếm `statusCounts`
 * với cùng bộ lọc cột (spec §7.2).
 */
export function buildTroubleGateListWhere(
  icdId: string,
  query: QueryTroubleGateDto,
  status: TroubleGateStatus | null = query.status ?? null,
): Prisma.ContainerVisitWhereInput {
  const and: Prisma.ContainerVisitWhereInput[] = [];
  const containerNumber = text(query.containerNumber)?.toUpperCase();
  if (containerNumber) and.push({ container: { containerNumber: { contains: containerNumber } } });
  const plate = text(query.plate);
  if (plate) and.push({ truckVisitLinks: { some: { truckVisit: { vehiclePlate: { contains: plate } } } } });
  // Khớp đúng mã: `contains` sẽ để APPOINTMENT_MISSING khớp cả OUTBOUND_APPOINTMENT_MISSING.
  const checkpointCode = text(query.checkpointCode);
  if (checkpointCode) and.push({ troubleCases: { some: { status: TroubleCaseStatus.OPEN, checkpointCode } } });
  if (status) and.push(TROUBLE_GATE_STATUS_WHERE[status]);

  const where: Prisma.ContainerVisitWhereInput = { icdId, troubleGateAt: { not: null } };
  if (and.length) where.AND = and;
  return where;
}

const ORDER_BY: Record<TroubleGateSortField, (order: SortOrder) => Prisma.ContainerVisitOrderByWithRelationInput> = {
  troubleGateAt: (order) => ({ troubleGateAt: order }),
  priorityFlag: (order) => ({ priorityFlag: order }),
};

export function buildTroubleGateListOrderBy(
  query: QueryTroubleGateDto,
): Prisma.ContainerVisitOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'troubleGateAt'](order), { id: order }];
}
