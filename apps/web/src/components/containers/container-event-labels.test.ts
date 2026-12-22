import assert from 'node:assert/strict';
import { test } from 'node:test';
import { containerEventLabel } from './container-event-labels';

// Event types the API records (apps/api/src/modules/containers/constants/container-event-types.constants.ts).
const API_EVENT_TYPES = [
  'VISIT_CREATED', 'VISIT_UPDATED', 'STATUS_CHANGED', 'VISIT_CANCELLED',
  'MOVEMENT_ORDER_CREATED', 'MOVEMENT_ORDER_UPDATED', 'MOVEMENT_AUTHORIZED', 'MOVEMENT_AUTHORIZATION_REVOKED',
  'MOVEMENT_ORDER_CANCELLED', 'MOVEMENT_ORDER_EXPIRED',
  'TRUCK_VISIT_SCHEDULED', 'TRUCK_VISIT_ARRIVED', 'TRUCK_VISIT_CANCELLED',
  'HOLD_APPLIED', 'HOLD_RELEASED', 'GATE_IN', 'GATE_IN_SEAL_MISMATCH',
  'YARD_ASSIGNED', 'YARD_MOVEMENT_REQUESTED', 'YARD_MOVEMENT_STARTED', 'YARD_MOVED', 'YARD_MOVEMENT_CANCELLED',
  'INSPECTION_REQUESTED', 'INSPECTION_STARTED', 'INSPECTION_COMPLETED', 'INSPECTION_HOLD_RESOLVED', 'INSPECTION_CANCELLED',
  'IN_YARD_BOOKING_CREATED', 'IN_YARD_BOOKING_STARTED', 'IN_YARD_BOOKING_COMPLETED', 'IN_YARD_BOOKING_CANCELLED',
  'SERVICE_ORDER_CREATED', 'SERVICE_ORDER_RECALCULATED', 'SERVICE_ORDER_CONFIRMED', 'SERVICE_ORDER_CANCELLED',
  'INVOICE_ISSUED', 'PAYMENT_RECORDED', 'INVOICE_PARTIALLY_PAID', 'INVOICE_PAID',
  'OPERATIONAL_HOLD_PLACED', 'OPERATIONAL_HOLD_RELEASED',
  'GATE_PASS_ISSUED', 'GATE_PASS_CANCELLED', 'GATE_PASS_EXPIRED', 'GATE_OUT',
  'TROUBLE_GATE_REDIRECT', 'TROUBLE_GATE_CLEARED',
  'WORK_INSTRUCTION_CREATED', 'WORK_INSTRUCTION_STARTED', 'WORK_INSTRUCTION_COMPLETED', 'WORK_INSTRUCTION_CANCELLED',
  'TROUBLE_CASE_OPENED', 'TROUBLE_CASE_OVERRIDDEN', 'TROUBLE_CASE_RESOLVED',
];

test('every container event the API records has a Vietnamese name', () => {
  const raw = API_EVENT_TYPES.filter((type) => /^[A-Z_]+$/.test(containerEventLabel(type)));
  assert.deepEqual(raw, []);
});

test('container events read as what happened to the container', () => {
  assert.equal(containerEventLabel('GATE_IN'), 'Vào cổng');
  assert.equal(containerEventLabel('INVOICE_PAID'), 'Hóa đơn đã thanh toán đủ');
  assert.equal(containerEventLabel('INSPECTION_HOLD_RESOLVED'), 'Đã xử lý kết quả giữ sau kiểm định');
});

test('an event type the screen does not know yet is shown as recorded', () => {
  assert.equal(containerEventLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});
