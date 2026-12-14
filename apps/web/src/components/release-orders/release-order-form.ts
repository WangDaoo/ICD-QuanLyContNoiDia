// apps/web/src/components/release-orders/release-order-form.ts
import { futureDateTimeError } from '../../lib/order-deadline';
import { vietnamDateTimeToIso } from '../../lib/time';
import type { CreateReleaseOrderPayload } from '../../services/api/release-orders.service';
import { parseContainerLines } from './container-lines';

export interface ReleaseOrderFormValues {
  consigneeId: string;
  referenceNumber: string;
  validUntil: string;
  notes: string;
  containers: string;
}

export type ReleaseOrderFormErrors = Partial<Record<keyof ReleaseOrderFormValues, string>>;

export const RELEASE_ORDER_REFERENCE_MAX = 50;
export const RELEASE_ORDER_NOTES_MAX = 2000;

export function validateReleaseOrderForm(
  values: ReleaseOrderFormValues,
  now: number = Date.now(),
): { errors: ReleaseOrderFormErrors; payload: CreateReleaseOrderPayload | null } {
  const errors: ReleaseOrderFormErrors = {};

  if (!values.consigneeId.trim()) {
    errors.consigneeId = 'Vui lòng chọn chủ hàng.';
  }

  const refTrimmed = values.referenceNumber.trim();
  if (refTrimmed.length > RELEASE_ORDER_REFERENCE_MAX) {
    errors.referenceNumber = 'Số tham chiếu tối đa 50 ký tự.';
  }

  if (values.validUntil) {
    const dtError = futureDateTimeError(values.validUntil, now);
    if (dtError !== null) errors.validUntil = dtError;
  }

  const notesTrimmed = values.notes.trim();
  if (notesTrimmed.length > RELEASE_ORDER_NOTES_MAX) {
    errors.notes = 'Ghi chú tối đa 2.000 ký tự.';
  }

  const { numbers, errors: containerErrors } = parseContainerLines(values.containers);
  if (containerErrors.length > 0) {
    errors.containers = containerErrors.join('\n');
  } else if (numbers.length === 0) {
    errors.containers = 'Nhập ít nhất 1 số container.';
  }

  if (Object.keys(errors).length > 0) {
    return { errors, payload: null };
  }

  const payload: CreateReleaseOrderPayload = {
    consigneeId: values.consigneeId,
    ...(refTrimmed ? { referenceNumber: refTrimmed } : {}),
    ...(values.validUntil ? { validUntil: vietnamDateTimeToIso(values.validUntil) ?? undefined } : {}),
    ...(notesTrimmed ? { notes: notesTrimmed } : {}),
    items: numbers.map((containerNumber) => ({ containerNumber })),
  };

  return { errors: {}, payload };
}
