// apps/web/src/components/gate-scheduling/appointment-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TruckAppointmentRow } from '../../services/mappers/truck-appointment-row.mapper';
import { APPOINTMENT_ACTION_LABELS, appointmentActions } from './appointment-actions';

const row = (status: TruckAppointmentRow['status'], truckVisitCode = '') => ({ status, truckVisitCode });
const user = (...permissionCodes: string[]) => ({ permissionCodes });
const MANAGE = 'truck_appointment.manage';

test('managers confirm or cancel a booked appointment, check in or cancel a confirmed one', () => {
  assert.deepEqual(appointmentActions(row('BOOKED'), user(MANAGE)), ['confirm', 'cancel']);
  assert.deepEqual(appointmentActions(row('CONFIRMED'), user(MANAGE)), ['check-in', 'cancel']);
});

test('without truck_appointment.manage there are no write actions', () => {
  assert.deepEqual(appointmentActions(row('BOOKED'), user('truck_visit.read')), []);
  assert.deepEqual(appointmentActions(row('CONFIRMED'), user()), []);
});

test('a checked-in appointment opens its truck visit only with truck_visit.read and a linked visit', () => {
  assert.deepEqual(appointmentActions(row('CHECKED_IN', 'TV-0001'), user('truck_visit.read')), ['open-visit']);
  assert.deepEqual(appointmentActions(row('CHECKED_IN', 'TV-0001'), user(MANAGE)), []);
  assert.deepEqual(appointmentActions(row('CHECKED_IN'), user('truck_visit.read')), []);
});

test('finished appointments have no actions; the wildcard code grants the rest', () => {
  assert.deepEqual(appointmentActions(row('COMPLETED', 'TV-0001'), user('*')), []);
  assert.deepEqual(appointmentActions(row('CANCELLED'), user('*')), []);
  assert.deepEqual(appointmentActions(row('BOOKED'), user('*')), ['confirm', 'cancel']);
  assert.deepEqual(appointmentActions(row('CHECKED_IN', 'TV-0001'), user('*')), ['open-visit']);
});

test('action labels follow the spec wording', () => {
  assert.deepEqual(APPOINTMENT_ACTION_LABELS, {
    confirm: 'Xác nhận',
    'check-in': 'Nhập cổng',
    cancel: 'Huỷ',
    'open-visit': 'Mở chuyến xe',
  });
});
