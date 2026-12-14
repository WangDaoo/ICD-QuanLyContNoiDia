// apps/web/src/components/movement-orders/movement-order-actions.ts
import { isOverdue } from '../../lib/order-deadline';
import { hasWebPermission } from '../../services/permissions';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';

export type MovementOrderActionKind = 'authorize' | 'cancel' | 'truck-visit' | 'view';

export const MOVEMENT_ORDER_ACTION_LABELS: Record<MovementOrderActionKind, string> = {
  authorize: 'Duyệt',
  cancel: 'Huỷ',
  'truck-visit': 'Tạo chuyến xe',
  view: 'Xem',
};

/**
 * Danh sách trạng thái còn hiệu lực — đặt ở đây (không phải movement-orders-table)
 * để tránh vòng import: actions → table → actions.
 * movement-orders-table.tsx import lại từ đây.
 */
export const MOVEMENT_ORDER_ACTIVE_STATUSES = ['DRAFT', 'AUTHORIZED'] as const;

type ActionRow = Pick<MovementOrderRow, 'status' | 'expiresAt'>;

/** Nút nào hiện trên dòng lệnh di chuyển, theo đúng thứ tự (spec §4.3). */
export function movementOrderActions(
  row: ActionRow,
  user: { permissionCodes?: string[] },
  now: number = Date.now(),
): MovementOrderActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: MovementOrderActionKind[] = [];
  if (row.status === 'DRAFT') {
    if (can('movement_order.authorize')) actions.push('authorize');
    if (can('movement_order.cancel')) actions.push('cancel');
  }
  if (
    row.status === 'AUTHORIZED' &&
    !isOverdue(row.status, row.expiresAt, MOVEMENT_ORDER_ACTIVE_STATUSES, now)
  ) {
    if (can('truck_visit.create')) actions.push('truck-visit');
  }
  if (can('movement_order.read')) actions.push('view');
  return actions;
}
