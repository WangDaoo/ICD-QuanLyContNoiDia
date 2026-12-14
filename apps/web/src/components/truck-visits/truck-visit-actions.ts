// apps/web/src/components/truck-visits/truck-visit-actions.ts
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';
import { hasWebPermission } from '../../services/permissions';

export type TruckVisitActionKind = 'arrive' | 'cancel' | 'gate-in' | 'gate-out' | 'view';

export const TRUCK_VISIT_ACTION_LABELS: Record<TruckVisitActionKind, string> = {
  arrive: 'Đã đến',
  cancel: 'Huỷ',
  'gate-in': 'Gate-in',
  'gate-out': 'Xuất cổng',
  view: 'Xem',
};

type ActionRow = Pick<TruckVisitRow, 'status' | 'visitType' | 'containers'>;

/** Which row buttons to show, in display order (spec §4.3). */
export function truckVisitActions(
  row: ActionRow,
  user: { permissionCodes?: string[] },
): TruckVisitActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: TruckVisitActionKind[] = [];
  if (row.status === 'SCHEDULED') {
    if (can('truck_visit.arrive')) actions.push('arrive');
    if (can('truck_visit.cancel')) actions.push('cancel');
  }
  const atGate = row.status === 'ARRIVED' || row.status === 'IN_PROGRESS';
  if (atGate && row.containers.length > 0) {
    if (row.visitType === 'GATE_IN' && can('gate_in.create')) actions.push('gate-in');
    if (row.visitType === 'GATE_OUT' && can('gate_pass.use')) actions.push('gate-out');
  }
  if (can('truck_visit.read')) actions.push('view');
  return actions;
}
