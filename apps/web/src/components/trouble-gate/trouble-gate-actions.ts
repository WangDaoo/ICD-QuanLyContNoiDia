// apps/web/src/components/trouble-gate/trouble-gate-actions.ts
import type { TroubleGateRow } from '../../services/mappers/trouble-gate-row.mapper';
import { checkpointLabel, type TroubleCaseDto } from '../../services/workflow';

export const OVERRIDE_FORBIDDEN_MESSAGE = 'Chỉ quản lý được cấp quyền duyệt vượt mới thực hiện được.';

export type TroubleGateAction =
  | { kind: 'priority'; key: string; label: string; next: boolean }
  | { kind: 'recheck'; key: string; label: string; troubleCase: TroubleCaseDto }
  | { kind: 'override'; key: string; label: string; troubleCase: TroubleCaseDto }
  | { kind: 'resolve'; key: string; label: string };

export interface TroubleGateAbilities {
  /** `container.update`: priority, recheck, resolve. */
  canUpdate: boolean;
  /** `trouble_gate.override` (`canOverrideTroubleCase`). */
  canOverride: boolean;
}

export function troubleGateActions(row: TroubleGateRow, { canUpdate, canOverride }: TroubleGateAbilities): TroubleGateAction[] {
  const actions: TroubleGateAction[] = [];
  const named = row.openCases.length > 1;
  const suffix = (item: TroubleCaseDto) => (named ? `: ${checkpointLabel(item.checkpointCode)}` : '');

  if (canUpdate) {
    actions.push({
      kind: 'priority',
      key: 'priority',
      label: row.priorityFlag ? 'Bỏ ưu tiên' : 'Ưu tiên',
      next: !row.priorityFlag,
    });
  }
  for (const item of row.openCases) {
    if (canUpdate) {
      actions.push({ kind: 'recheck', key: `recheck-${item.id}`, label: `Kiểm tra lại${suffix(item)}`, troubleCase: item });
    }
    if (canOverride && item.overridable) {
      actions.push({ kind: 'override', key: `override-${item.id}`, label: `Duyệt vượt${suffix(item)}`, troubleCase: item });
    }
  }
  if (canUpdate && row.openCases.length === 0) actions.push({ kind: 'resolve', key: 'resolve', label: 'Giải quyết' });
  return actions;
}
