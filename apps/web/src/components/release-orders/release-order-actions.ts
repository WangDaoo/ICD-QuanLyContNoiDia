// apps/web/src/components/release-orders/release-order-actions.ts
import type { ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { hasWebPermission } from '../../services/permissions';

export type ReleaseOrderActionKind = 'authorize' | 'cancel' | 'view';

export const RELEASE_ORDER_ACTION_LABELS: Record<ReleaseOrderActionKind, string> = {
  authorize: 'Duyệt',
  cancel: 'Huỷ',
  view: 'Xem',
};

export const RELEASE_ORDER_ACTIVE_STATUSES = ['PENDING', 'AUTHORIZED'] as const;

/** Các nút thao tác hiện trên dòng, theo thứ tự hiển thị (spec §5.3). */
export function releaseOrderActions(
  row: Pick<ReleaseOrderRow, 'status'>,
  user: { permissionCodes?: string[] },
): ReleaseOrderActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: ReleaseOrderActionKind[] = [];
  if (row.status === 'PENDING') {
    if (can('release_order.authorize')) actions.push('authorize');
  }
  if (row.status === 'PENDING' || row.status === 'AUTHORIZED') {
    if (can('release_order.authorize')) actions.push('cancel');
  }
  if (can('release_order.read')) actions.push('view');
  return actions;
}
