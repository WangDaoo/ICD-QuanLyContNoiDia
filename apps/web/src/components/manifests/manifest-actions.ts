import { hasWebPermission } from '../../services/permissions';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';

export type ManifestActionKind = 'submit' | 'cancel' | 'view';

export const MANIFEST_ACTION_LABELS: Record<ManifestActionKind, string> = {
  submit: 'Nộp',
  cancel: 'Huỷ',
  view: 'Xem',
};

/**
 * Danh sách trạng thái còn hiệu lực — đặt ở đây (không phải manifests-table)
 * để tránh vòng import: actions → table → actions.
 * manifests-table.tsx import lại từ đây.
 */
export const MANIFEST_ACTIVE_STATUSES = ['DRAFT', 'SUBMITTED'] as const;

type ActionRow = Pick<ManifestRow, 'status'>;

/** Nút nào hiện trên dòng manifest, theo đúng thứ tự (spec §7.3). */
export function manifestActions(
  row: ActionRow,
  user: { permissionCodes?: string[] },
): ManifestActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: ManifestActionKind[] = [];
  if (row.status === 'DRAFT') {
    if (can('manifest.submit')) actions.push('submit');
    if (can('manifest.cancel')) actions.push('cancel');
  }
  if (row.status === 'SUBMITTED') {
    if (can('manifest.cancel')) actions.push('cancel');
  }
  if (can('manifest.read')) actions.push('view');
  return actions;
}
