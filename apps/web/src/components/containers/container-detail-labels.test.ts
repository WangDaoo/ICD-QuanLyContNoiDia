import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holdStatusLabel, holdTypeLabel } from './container-detail-labels';

test('the holds tab names hold types in Vietnamese', () => {
  assert.equal(holdTypeLabel('CUSTOMS'), 'Hải quan');
  assert.equal(holdTypeLabel('SHIPPING_LINE'), 'Hãng tàu');
});

test('the holds tab says whether a hold is still in force', () => {
  assert.equal(holdStatusLabel('ACTIVE'), 'Đang giữ');
  assert.equal(holdStatusLabel('RELEASED'), 'Đã gỡ');
});
