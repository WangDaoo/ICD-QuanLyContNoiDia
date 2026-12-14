// apps/web/src/components/data-table/row-tone.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROW_TONE_CLASS, rowToneFor } from './row-tone';

test('maps workflow statuses to row tones', () => {
  assert.equal(rowToneFor('SCHEDULED'), 'neutral');
  assert.equal(rowToneFor('ARRIVED'), 'waiting');
  assert.equal(ROW_TONE_CLASS[rowToneFor('ARRIVED')], 'bg-amber-50');
  assert.equal(rowToneFor('IN_PROGRESS'), 'active');
  assert.equal(rowToneFor('COMPLETED'), 'done');
  assert.equal(ROW_TONE_CLASS[rowToneFor('CANCELLED')], 'bg-slate-50 text-slate-500');
});

test('unknown statuses (even prototype names) are neutral', () => {
  assert.equal(ROW_TONE_CLASS[rowToneFor('toString')], 'bg-white');
  assert.equal(rowToneFor('GHOST'), 'neutral');
});

test('order status tones for PENDING, AUTHORIZED, FULFILLED, SUBMITTED', () => {
  assert.equal(rowToneFor('PENDING'), 'waiting');
  assert.equal(rowToneFor('AUTHORIZED'), 'active');
  assert.equal(rowToneFor('FULFILLED'), 'done');
  assert.equal(rowToneFor('SUBMITTED'), 'done');
  // Các trạng thái cũ không được đổi
  assert.equal(rowToneFor('DRAFT'), 'neutral');
  assert.equal(rowToneFor('CANCELLED'), 'muted');
});
