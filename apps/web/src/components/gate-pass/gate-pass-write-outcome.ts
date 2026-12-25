// apps/web/src/components/gate-pass/gate-pass-write-outcome.ts
import type { CheckpointFailure } from '../../services/workflow';
import { parseCheckpointFailure } from '../../services/workflow';

export const GATE_PASS_UNKNOWN_OUTCOME =
  'Chưa rõ kết quả trên máy chủ, đã tải lại bảng; kiểm tra trạng thái trước khi thử lại.';

export const REFRESH_FAILED_SUFFIX = ' Chưa tải lại được dữ liệu, hãy làm mới trang.';

/**
 * Runtime shape shared by `CommandResult` (cancelGatePass) and the
 * `scanAndGateOut` return value. Every extra field is optional, so the
 * narrower AppContext result types are assignable without a cast.
 */
export interface WriteableResult {
  success: boolean;
  message: string;
  outcome?: string;
  refreshStatus?: string;
  error?: unknown;
  containerNumber?: string;
}

export interface NoticeLevel {
  tone: 'success' | 'info' | 'error';
  message: string;
}

/** Determine the TableNotice for a write (e.g. cancelGatePass) that returns CommandResult. */
export function writeNotice(result: WriteableResult, okMessage: string): NoticeLevel {
  if (result.outcome === 'unknown') return { tone: 'info', message: GATE_PASS_UNKNOWN_OUTCOME };
  if (result.success) {
    const msg = result.refreshStatus === 'failed' ? okMessage + REFRESH_FAILED_SUFFIX : okMessage;
    return { tone: 'success', message: msg };
  }
  return { tone: 'error', message: result.message };
}

export interface ExitOutcome {
  /** null = checkpoint failure (shown by CheckpointFailureBanner instead). */
  notice: NoticeLevel | null;
  /** Non-null = show CheckpointFailureBanner with this failure. */
  blocked: CheckpointFailure | null;
  /** true = verifiedScan, scanInput and detail drawer should be cleared. */
  clearScan: boolean;
}

/**
 * A scan narrows the table to its pass (`code`). Once that truck has left, the filter would only
 * hide the remaining passes. Anything else the operator filters by stays.
 */
export function filtersAfterExit<T extends Record<string, string>>(filters: T, exitedCode: string): T {
  if (filters.code !== exitedCode) return filters;
  const { code: _exited, ...rest } = filters;
  return rest as T;
}

/** Determine the outcome of a gate-out attempt (scanAndGateOut). */
export function exitOutcome(result: WriteableResult): ExitOutcome {
  if (result.outcome === 'unknown') {
    return { notice: { tone: 'info', message: GATE_PASS_UNKNOWN_OUTCOME }, blocked: null, clearScan: false };
  }
  if (result.success) {
    const base = result.containerNumber
      ? `Container ${result.containerNumber} đã ra cổng.`
      : result.message;
    const msg = result.refreshStatus === 'failed' ? base + REFRESH_FAILED_SUFFIX : base;
    return { notice: { tone: 'success', message: msg }, blocked: null, clearScan: true };
  }
  const failure = parseCheckpointFailure(result.error);
  if (failure) return { notice: null, blocked: failure, clearScan: false };
  return { notice: { tone: 'error', message: result.message }, blocked: null, clearScan: false };
}
