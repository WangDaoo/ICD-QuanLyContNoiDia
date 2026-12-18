import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmInputError } from './data-table/ConfirmDialog';
import {
  CANCEL_CONTAINER_VISIT_INPUT,
  RELEASE_HOLD_INPUT,
  RESOLVE_EDI_ALERT_INPUT,
} from './reason-inputs';

test('the EDI resolution note is required and capped like ResolveEdiAlertDto', () => {
  assert.equal(RESOLVE_EDI_ALERT_INPUT.maxLength, 1000);
  assert.ok(confirmInputError(RESOLVE_EDI_ALERT_INPUT, '   '));
  assert.equal(confirmInputError(RESOLVE_EDI_ALERT_INPUT, 'Đã gửi lại cho hãng tàu'), null);
});

test('the container visit cancel reason is required and capped like CancelContainerVisitDto', () => {
  assert.equal(CANCEL_CONTAINER_VISIT_INPUT.maxLength, 500);
  assert.ok(confirmInputError(CANCEL_CONTAINER_VISIT_INPUT, ''));
  assert.equal(confirmInputError(CANCEL_CONTAINER_VISIT_INPUT, 'Khai sai số container'), null);
});

test('the hold release reason needs 3 to 2000 characters like ReleaseOperationalHoldDto', () => {
  assert.equal(RELEASE_HOLD_INPUT.maxLength, 2000);
  assert.ok(confirmInputError(RELEASE_HOLD_INPUT, ''));
  assert.ok(confirmInputError(RELEASE_HOLD_INPUT, ' ok '), 'two characters after trimming are rejected');
  assert.equal(confirmInputError(RELEASE_HOLD_INPUT, 'Hải quan đã thông quan'), null);
});
