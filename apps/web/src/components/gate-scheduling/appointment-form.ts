// apps/web/src/components/gate-scheduling/appointment-form.ts
import { vietnamDateTimeToIso } from '../../lib/time';
import type {
  AppointmentDirection,
  CreateTruckAppointmentPayload,
} from '../../services/api/truck-appointments.service';

export interface AppointmentFormValues {
  direction: AppointmentDirection;
  /** `datetime-local` values, read as Vietnam time. */
  slotStart: string;
  slotEnd: string;
  plateNumber: string;
  containerNumber: string;
  /** Only sent for outbound appointments. */
  releaseOrderId: string;
  notes: string;
}

export const EMPTY_APPOINTMENT_FORM: AppointmentFormValues = {
  direction: 'IN',
  slotStart: '',
  slotEnd: '',
  plateNumber: '',
  containerNumber: '',
  releaseOrderId: '',
  notes: '',
};

export const OUT_NEEDS_CONTAINER_OR_RELEASE = 'Lịch hẹn xe ra cần số container hoặc lệnh xuất hàng.';

export type AppointmentPayloadResult =
  | { ok: true; payload: CreateTruckAppointmentPayload }
  | { ok: false; message: string };

export function buildAppointmentPayload(values: AppointmentFormValues): AppointmentPayloadResult {
  const slotStart = vietnamDateTimeToIso(values.slotStart);
  const slotEnd = vietnamDateTimeToIso(values.slotEnd);
  if (!slotStart || !slotEnd) return { ok: false, message: 'Thời gian không hợp lệ.' };
  if (Date.parse(slotEnd) <= Date.parse(slotStart)) {
    return { ok: false, message: 'Giờ kết thúc phải sau giờ bắt đầu.' };
  }
  const isOut = values.direction === 'OUT';
  const plateNumber = values.plateNumber.trim().toUpperCase();
  const containerNumber = values.containerNumber.trim().toUpperCase();
  const releaseOrderId = isOut ? values.releaseOrderId : '';
  const notes = values.notes.trim();
  if (isOut && !containerNumber && !releaseOrderId) {
    return { ok: false, message: OUT_NEEDS_CONTAINER_OR_RELEASE };
  }
  const payload: CreateTruckAppointmentPayload = { direction: values.direction, slotStart, slotEnd };
  if (plateNumber) payload.plateNumber = plateNumber;
  if (containerNumber) payload.containerNumber = containerNumber;
  if (releaseOrderId) payload.releaseOrderId = releaseOrderId;
  if (notes) payload.notes = notes;
  return { ok: true, payload };
}

/** Option text of the release-order select, unchanged from the old form. */
export function releaseOrderOptionLabel(order: {
  id: string;
  referenceNumber?: string;
  consigneeName?: string;
  items?: readonly { containerNumber?: string }[];
}): string {
  const reference = order.referenceNumber || order.id.slice(0, 8);
  const consignee = order.consigneeName ? ` · ${order.consigneeName}` : '';
  const containers = (order.items ?? [])
    .map((item) => item.containerNumber)
    .filter((value): value is string => !!value)
    .join(', ');
  return `${reference}${consignee}${containers ? ` · ${containers}` : ''}`;
}
