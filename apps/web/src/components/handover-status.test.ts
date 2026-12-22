import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HandoverStatus } from '../types';
import { HANDOVER_STATUS_LABELS, handoverStatusLabel } from './handover-status';

const STATUSES: HandoverStatus[] = [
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

test('every handover status has a Vietnamese label instead of the raw code', () => {
  for (const status of STATUSES) {
    const label = HANDOVER_STATUS_LABELS[status];
    assert.ok(label, status);
    assert.notEqual(label, status);
    assert.doesNotMatch(label, /^[A-Z_]+$/, `${status} → ${label}`);
  }
  assert.equal(handoverStatusLabel('IN_TRANSIT'), 'Đang vận chuyển');
  assert.equal(handoverStatusLabel('PARTNER_CONFIRMED'), 'Chờ duyệt POD');
});

test('an unknown status from the server is shown as is', () => {
  assert.equal(handoverStatusLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});
