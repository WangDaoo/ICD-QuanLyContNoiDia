// apps/web/src/components/gate-pass/gate-pass-actions.ts
import { isPastExpiry, type GatePassRow } from '../../services/mappers/gate-pass-row.mapper';
import { hasWebPermission } from '../../services/permissions';

export type GatePassActionKind = 'view-qr' | 'view' | 'gate-out' | 'cancel' | 'handover';

export const GATE_PASS_ACTION_LABELS: Record<GatePassActionKind, string> = {
  'view-qr': 'Xem QR',
  view: 'Xem',
  'gate-out': 'Xác nhận ra cổng',
  cancel: 'Huỷ',
  handover: 'Bàn giao vận chuyển',
};

type Actor = { permissionCodes?: string[] };
type ActionRow = Pick<GatePassRow, 'id' | 'status' | 'expiresAt'>;

/** `GET /gate-passes/:id/qr` needs `gate_pass.create` and answers 409 unless the pass is still usable. */
export function canViewGatePassQr(row: ActionRow, user: Actor, now = Date.now()): boolean {
  return hasWebPermission(user, 'gate_pass.create') && row.status === 'ACTIVE' && !isPastExpiry(row, now);
}

/**
 * Row actions in menu order. `scannedPassId` is the pass whose latest scan in this session
 * returned `canGateOut`; gate-out is offered for that pass only (spec §6.2).
 */
export function gatePassActions(
  row: ActionRow,
  user: Actor,
  scannedPassId: string | null,
  now = Date.now(),
): GatePassActionKind[] {
  const usable = row.status === 'ACTIVE' && !isPastExpiry(row, now);
  const actions: GatePassActionKind[] = [canViewGatePassQr(row, user, now) ? 'view-qr' : 'view'];
  if (usable && scannedPassId === row.id && hasWebPermission(user, 'gate_pass.use')) actions.push('gate-out');
  if (row.status === 'ACTIVE' && hasWebPermission(user, 'gate_pass.create')) actions.push('cancel');
  if (row.status === 'USED' && hasWebPermission(user, 'handover.read')) actions.push('handover');
  return actions;
}

export const CANCEL_REASON_MIN_LENGTH = 3;
export const CANCEL_REASON_MAX_LENGTH = 1000;
export const CANCEL_REASON_TOO_SHORT = 'Lý do huỷ cần ít nhất 3 ký tự.';

/** `CancelGatePassDto.cancelReason` is 3–1000 characters. Pass as `ConfirmDialogInput.validate`. */
export function cancelReasonError(reason: string): string | null {
  return reason.trim().length < CANCEL_REASON_MIN_LENGTH ? CANCEL_REASON_TOO_SHORT : null;
}
