// apps/web/src/components/gate-scheduling/appointment-actions.ts
import type { TruckAppointmentRow } from '../../services/mappers/truck-appointment-row.mapper';
import { canAccessWebTab, hasWebPermission } from '../../services/permissions';

export type AppointmentActionKind = 'confirm' | 'check-in' | 'cancel' | 'open-visit';
/** Actions that call the API (`open-visit` only navigates). */
export type AppointmentWriteKind = Exclude<AppointmentActionKind, 'open-visit'>;

export const APPOINTMENT_ACTION_LABELS: Record<AppointmentActionKind, string> = {
  confirm: 'Xác nhận',
  'check-in': 'Nhập cổng',
  cancel: 'Huỷ',
  'open-visit': 'Mở chuyến xe',
};

/** Row buttons of spec §5.2, in display order. */
export function appointmentActions(
  row: Pick<TruckAppointmentRow, 'status' | 'truckVisitCode'>,
  user: { permissionCodes?: string[]; role?: string },
): AppointmentActionKind[] {
  const canManage = hasWebPermission(user, 'truck_appointment.manage');
  switch (row.status) {
    case 'BOOKED':
      return canManage ? ['confirm', 'cancel'] : [];
    case 'CONFIRMED':
      return canManage ? ['check-in', 'cancel'] : [];
    case 'CHECKED_IN':
      return row.truckVisitCode && canAccessWebTab(user, 'truck-visits') ? ['open-visit'] : [];
    default:
      return [];
  }
}
