// apps/web/src/services/mappers/truck-appointment-row.mapper.ts
import type { AppointmentDirection, AppointmentStatus } from '../api/truck-appointments.service';
import { asEnum, asRecord, asString } from './api-response.mapper';

/** Order of the status tabs (spec §5.2). */
export const TRUCK_APPOINTMENT_STATUSES = [
  'BOOKED',
  'CONFIRMED',
  'CHECKED_IN',
  'COMPLETED',
  'CANCELLED',
] as const satisfies readonly AppointmentStatus[];
export const APPOINTMENT_DIRECTIONS = ['IN', 'OUT'] as const satisfies readonly AppointmentDirection[];

export interface TruckAppointmentRow {
  id: string;
  direction: AppointmentDirection;
  status: AppointmentStatus;
  slotStart: string;
  slotEnd: string;
  plateNumber: string;
  containerNumber: string;
  transporterId: string;
  transporterName: string;
  releaseOrderId: string;
  releaseOrderLabel: string;
  truckVisitId: string;
  truckVisitCode: string;
  createdByName: string;
  createdAt: string;
}

/** Reference number, else the first 8 characters of the id upper-cased (spec §5.1). */
export function releaseOrderLabel(id: string, referenceNumber: string): string {
  if (!id) return '';
  return referenceNumber || id.slice(0, 8).toUpperCase();
}

export function mapTruckAppointmentRow(record: Record<string, unknown>): TruckAppointmentRow {
  const transporter = asRecord(record.transporter);
  const releaseOrder = asRecord(record.releaseOrder);
  const truckVisit = asRecord(record.truckVisit);
  const createdBy = asRecord(record.createdBy);
  const releaseOrderId = asString(record.releaseOrderId, asString(releaseOrder.id));
  return {
    id: asString(record.id),
    direction: asEnum(record.direction, APPOINTMENT_DIRECTIONS, 'IN'),
    status: asEnum(record.status, TRUCK_APPOINTMENT_STATUSES, 'BOOKED'),
    slotStart: asString(record.slotStart),
    slotEnd: asString(record.slotEnd),
    plateNumber: asString(record.plateNumber),
    containerNumber: asString(record.containerNumber),
    transporterId: asString(record.transporterId, asString(transporter.id)),
    transporterName: asString(transporter.name),
    releaseOrderId,
    releaseOrderLabel: releaseOrderLabel(releaseOrderId, asString(releaseOrder.referenceNumber)),
    truckVisitId: asString(record.truckVisitId, asString(truckVisit.id)),
    truckVisitCode: asString(truckVisit.visitCode),
    createdByName: asString(createdBy.name) || asString(createdBy.email),
    createdAt: asString(record.createdAt),
  };
}
