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

/**
 * Trạng thái Container Visit mà container chưa Gate-in — lệnh AUTHORIZED còn huỷ được
 * (khớp MovementOrderStatePolicy.assertNotGatedIn phía API). CANCELLED: visit đã bị huỷ
 * trước, lệnh còn treo cần dọn.
 */
const NOT_GATED_IN_VISIT_STATES: ReadonlySet<string> = new Set(['PENDING', 'AUTHORIZED', 'CANCELLED']);

type ActionRow = Pick<MovementOrderRow, 'status' | 'expiresAt'> &
  Partial<Pick<MovementOrderRow, 'containerVisitState'>>;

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
  // Lệnh đã duyệt nhưng container chưa Gate-in (thường do quá hạn) được thu hồi để
  // container quay về chờ lệnh mới; lệnh đã dùng để Gate-in thì không huỷ được.
  if (
    row.status === 'AUTHORIZED' &&
    row.containerVisitState !== undefined &&
    NOT_GATED_IN_VISIT_STATES.has(row.containerVisitState) &&
    can('movement_order.cancel')
  ) {
    actions.push('cancel');
  }
  if (can('movement_order.read')) actions.push('view');
  return actions;
}
