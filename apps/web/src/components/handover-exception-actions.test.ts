import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HandoverStatus } from '../types';
import { handoverExceptionActions } from './handover-exception-actions';

const ALL: HandoverStatus[] = [
  'DRAFT',
  'READY_FOR_HANDOVER',
  'PARTNER_ACCEPTED',
  'IN_TRANSIT',
  'PARTNER_CONFIRMED',
  'ICD_CONFIRMED',
  'COMPLETED',
  'PARTNER_REJECTED',
  'DELIVERY_FAILED',
  'DISPUTED',
  'CANCELLED',
];

// Khớp TransportHandoverStatePolicy.assertDisputable ở API.
test('chỉ cho khiếu nại khi bàn giao IN_TRANSIT, PARTNER_CONFIRMED hoặc DELIVERY_FAILED', () => {
  const disputable = ALL.filter((status) => handoverExceptionActions(status).mayDispute);
  assert.deepEqual(disputable, ['IN_TRANSIT', 'PARTNER_CONFIRMED', 'DELIVERY_FAILED']);
});

test('không cho khiếu nại ICD_CONFIRMED vì API không nhận trạng thái này', () => {
  assert.equal(handoverExceptionActions('ICD_CONFIRMED').mayDispute, false);
});

// Khớp HandoverService.recover (CANCEL) ở API.
test('chỉ cho hủy khi bàn giao DELIVERY_FAILED, PARTNER_REJECTED hoặc DISPUTED', () => {
  const cancellable = ALL.filter((status) => handoverExceptionActions(status).mayCancel);
  assert.deepEqual(cancellable, ['PARTNER_REJECTED', 'DELIVERY_FAILED', 'DISPUTED']);
});
