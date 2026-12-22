import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppointmentSummary } from '../services/workflow';
import { appointmentText, releaseOrderText } from './CheckpointChecklist';

test('the checklist names the release order status in Vietnamese', () => {
  assert.equal(
    releaseOrderText({ id: 'ro-1', referenceNumber: 'RO-1', status: 'AUTHORIZED', validUntil: null }),
    'RO-1 · Đã duyệt',
  );
  assert.equal(releaseOrderText({ id: 'ro-2', referenceNumber: null, status: 'FULFILLED', validUntil: null }), 'ro-2 · Hoàn thành');
  assert.equal(releaseOrderText(null), 'Chưa có');
});

test('the checklist names the appointment status in Vietnamese', () => {
  const appointment = {
    id: 'a-1',
    direction: 'OUT',
    status: 'CONFIRMED',
    slotStart: '2026-12-22T06:00:00.000Z',
    slotEnd: '2026-12-22T07:00:00.000Z',
    plateNumber: '51D-77120',
    containerNumber: null,
    releaseOrderId: null,
  } as AppointmentSummary;
  const text = appointmentText(appointment);
  assert.match(text, / · Đã xác nhận · 51D-77120$/);
  assert.doesNotMatch(text, /CONFIRMED/);
  assert.equal(appointmentText(null), 'Chưa có');
});
