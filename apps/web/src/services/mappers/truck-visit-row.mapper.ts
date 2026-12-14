// apps/web/src/services/mappers/truck-visit-row.mapper.ts
import type { TruckVisitStatus } from '../../types';
import { asEnum, asOptionalString, asRecord, asRecords, asString } from './api-response.mapper';

export const TRUCK_VISIT_STATUSES = [
  'SCHEDULED',
  'ARRIVED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const satisfies readonly TruckVisitStatus[];
export const TRUCK_VISIT_TYPES = ['GATE_IN', 'GATE_OUT'] as const;
export type TruckVisitType = (typeof TRUCK_VISIT_TYPES)[number];

export interface TruckVisitRowContainer {
  containerVisitId: string;
  containerNumber: string;
  sequenceNo: number | null;
}

export interface TruckVisitRow {
  id: string;
  visitCode: string;
  visitType: TruckVisitType;
  status: TruckVisitStatus;
  vehiclePlate: string;
  trailerPlate: string;
  driverName: string;
  driverPhone: string;
  transporterId: string;
  transporterName: string;
  gateLane: string;
  appointmentAt: string | null;
  arrivedAt: string | null;
  completedAt: string | null;
  /** Ordered by `sequenceNo`, unnumbered containers last. */
  containers: TruckVisitRowContainer[];
}

function sequenceOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function mapTruckVisitRow(record: Record<string, unknown>): TruckVisitRow {
  const transporter = asRecord(record.transporter);
  const containers = asRecords(record.containers)
    .map((item, index) => {
      const visit = asRecord(item.containerVisit);
      return {
        index,
        container: {
          containerVisitId: asString(item.containerVisitId, asString(visit.id)),
          containerNumber: asString(asRecord(visit.container).containerNumber),
          sequenceNo: sequenceOf(item.sequenceNo),
        },
      };
    })
    .filter(({ container }) => container.containerVisitId !== '')
    .sort(
      (a, b) =>
        (a.container.sequenceNo ?? Infinity) - (b.container.sequenceNo ?? Infinity) || a.index - b.index,
    )
    .map(({ container }) => container);
  return {
    id: asString(record.id),
    visitCode: asString(record.visitCode),
    visitType: asEnum(record.visitType, TRUCK_VISIT_TYPES, 'GATE_IN'),
    status: asEnum(record.status, TRUCK_VISIT_STATUSES, 'SCHEDULED'),
    vehiclePlate: asString(record.vehiclePlate),
    trailerPlate: asString(record.trailerPlate),
    driverName: asString(record.driverName),
    driverPhone: asString(record.driverPhone),
    transporterId: asString(record.transporterId, asString(transporter.id)),
    transporterName: asString(transporter.name),
    gateLane: asString(record.gateLane),
    appointmentAt: asOptionalString(record.appointmentAt) ?? null,
    arrivedAt: asOptionalString(record.arrivedAt) ?? null,
    completedAt: asOptionalString(record.completedAt) ?? null,
    containers,
  };
}
