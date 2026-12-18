import type { ConfirmDialogInput } from './data-table/ConfirmDialog';

/** Limits mirror the API DTOs, so the dialog rejects what the server would reject. */

/** ResolveEdiAlertDto.resolutionNote: required, at most 1000 characters. */
export const RESOLVE_EDI_ALERT_INPUT: ConfirmDialogInput = {
  label: 'Ghi chú xử lý',
  required: true,
  multiline: true,
  maxLength: 1000,
};

/** CancelContainerVisitDto.reason: required, at most 500 characters. */
export const CANCEL_CONTAINER_VISIT_INPUT: ConfirmDialogInput = {
  label: 'Lý do hủy',
  required: true,
  multiline: true,
  maxLength: 500,
};

/** ReleaseOperationalHoldDto.releaseReason: trimmed, 3 to 2000 characters. */
export const RELEASE_HOLD_INPUT: ConfirmDialogInput = {
  label: 'Lý do giải phóng',
  required: true,
  multiline: true,
  maxLength: 2000,
  validate: (value) => (value.length < 3 ? 'Lý do giải phóng cần ít nhất 3 ký tự.' : null),
};
