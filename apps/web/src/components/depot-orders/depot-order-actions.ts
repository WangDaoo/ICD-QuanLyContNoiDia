import { hasWebPermission } from '../../services/permissions';
import type { DepotOrderRow } from '../../services/mappers/depot-order-row.mapper';

export type DepotOrderActionKind = 'activate' | 'cancel' | 'view';

/** Trạng thái còn hiệu lực — đặt tại đây để tránh vòng import với depot-orders-table.tsx. */
export const DEPOT_ORDER_ACTIVE_STATUSES = ['DRAFT', 'ACTIVE'] as const;

export const DEPOT_ORDER_ACTION_LABELS: Record<DepotOrderActionKind, string> = {
  activate: 'Kích hoạt',
  cancel: 'Huỷ',
  view: 'Xem',
};

/** Nút nào hiện trên dòng lệnh kho depot, theo đúng thứ tự (spec §6.3). */
export function depotOrderActions(
  row: Pick<DepotOrderRow, 'status'>,
  user: { permissionCodes?: string[] },
): DepotOrderActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: DepotOrderActionKind[] = [];
  if (row.status === 'DRAFT' && can('depot_order.manage')) actions.push('activate');
  if ((row.status === 'DRAFT' || row.status === 'ACTIVE') && can('depot_order.manage')) {
    actions.push('cancel');
  }
  if (can('depot_order.read')) actions.push('view');
  return actions;
}
