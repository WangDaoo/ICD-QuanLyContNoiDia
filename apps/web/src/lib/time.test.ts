// apps/web/src/lib/time.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDurationMinutes, formatVietnamDateTime } from './time';

test('long durations read in days and hours instead of thousands of minutes', () => {
  assert.equal(formatDurationMinutes(0), '0 phút');
  assert.equal(formatDurationMinutes(45), '45 phút');
  assert.equal(formatDurationMinutes(120), '2 giờ');
  assert.equal(formatDurationMinutes(125), '2 giờ 5 phút');
  assert.equal(formatDurationMinutes(1440), '1 ngày');
  assert.equal(formatDurationMinutes(12229), '8 ngày 11 giờ');
});

test('formats an ISO instant as dd/MM/yyyy HH:mm in Vietnam time', () => {
  assert.equal(formatVietnamDateTime('2026-12-12T01:05:00.000Z'), '12/12/2026 08:05');
  assert.equal(formatVietnamDateTime('2026-12-31T20:30:00.000Z'), '01/01/2027 03:30');
});

test('shows a dash for empty or invalid values', () => {
  assert.equal(formatVietnamDateTime(null), '—');
  assert.equal(formatVietnamDateTime(undefined), '—');
  assert.equal(formatVietnamDateTime(''), '—');
  assert.equal(formatVietnamDateTime('abc'), '—');
});
