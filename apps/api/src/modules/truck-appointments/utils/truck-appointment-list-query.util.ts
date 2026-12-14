// apps/api/src/modules/truck-appointments/utils/truck-appointment-list-query.util.ts
import type { Prisma } from '../../../generated/prisma/client';
import type { AppointmentDirection, AppointmentStatus } from '../../../generated/prisma/enums';
import type { TruckAppointmentSortField } from '../dtos/query-truck-appointments.dto';

type SortOrder = 'asc' | 'desc';

/** Bộ lọc danh sách — controller truyền DTO, code nội bộ có thể truyền object thường. */
export interface TruckAppointmentListQuery {
  status?: AppointmentStatus;
  direction?: AppointmentDirection;
  transporterId?: string;
  dateFrom?: string;
  dateTo?: string;
  plate?: string;
  containerNumber?: string;
  sortBy?: TruckAppointmentSortField;
  sortOrder?: SortOrder;
}

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildTruckAppointmentListWhere(
  siteId: string,
  query: TruckAppointmentListQuery,
  options: { includeStatus?: boolean } = {},
): Prisma.TruckAppointmentWhereInput {
  const where: Prisma.TruckAppointmentWhereInput = { siteId };
  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.direction) where.direction = query.direction;
  if (query.transporterId) where.transporterId = query.transporterId;
  if (query.dateFrom || query.dateTo) {
    where.slotStart = {
      ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
      ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
    };
  }
  const plate = text(query.plate);
  if (plate) where.plateNumber = { contains: plate };
  const containerNumber = text(query.containerNumber);
  if (containerNumber) where.containerNumber = { contains: containerNumber };
  return where;
}

const ORDER_BY: Record<
  TruckAppointmentSortField,
  (order: SortOrder) => Prisma.TruckAppointmentOrderByWithRelationInput
> = {
  slotStart: (order) => ({ slotStart: order }),
  createdAt: (order) => ({ createdAt: order }),
  plateNumber: (order) => ({ plateNumber: order }),
};

/** Không có `sortBy` → thứ tự cũ `slotStart asc` (spec §5.1); luôn thêm `id` làm khoá phụ. */
export function buildTruckAppointmentListOrderBy(
  query: Pick<TruckAppointmentListQuery, 'sortBy' | 'sortOrder'>,
): Prisma.TruckAppointmentOrderByWithRelationInput[] {
  if (!query.sortBy) return [{ slotStart: 'asc' }, { id: 'asc' }];
  const order: SortOrder = query.sortOrder ?? 'desc';
  return [ORDER_BY[query.sortBy](order), { id: order }];
}
