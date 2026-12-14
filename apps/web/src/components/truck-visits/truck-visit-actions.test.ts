// apps/web/src/components/truck-visits/truck-visit-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';
import { TRUCK_VISIT_ACTION_LABELS, truckVisitActions } from './truck-visit-actions';

const one = [{ containerVisitId: 'cv-1', containerNumber: 'AAAU1111111', sequenceNo: 1 }];
const row = (
  status: TruckVisitRow['status'],
  visitType: TruckVisitRow['visitType'] = 'GATE_IN',
  containers: TruckVisitRow['containers'] = one,
) => ({ status, visitType, containers });
const user = (...permissionCodes: string[]) => ({ permissionCodes });

test('a scheduled visit can be arrived, cancelled and viewed', () => {
  assert.deepEqual(truckVisitActions(row('SCHEDULED'), user('*')), ['arrive', 'cancel', 'view']);
  assert.deepEqual(truckVisitActions(row('SCHEDULED'), user('truck_visit.read')), ['view']);
  assert.deepEqual(truckVisitActions(row('SCHEDULED'), user('truck_visit.cancel')), ['cancel']);
});

test('a visit at the gate offers gate-in or gate-out by its type', () => {
  assert.deepEqual(truckVisitActions(row('ARRIVED'), user('gate_in.create', 'truck_visit.read')), ['gate-in', 'view']);
  assert.deepEqual(truckVisitActions(row('IN_PROGRESS', 'GATE_OUT'), user('gate_pass.use')), ['gate-out']);
  assert.deepEqual(truckVisitActions(row('ARRIVED', 'GATE_OUT'), user('gate_in.create')), []);
  assert.deepEqual(truckVisitActions(row('ARRIVED', 'GATE_IN', []), user('*')), ['view']);
});

test('finished visits and users without codes get no write actions', () => {
  assert.deepEqual(truckVisitActions(row('COMPLETED'), user('*')), ['view']);
  assert.deepEqual(truckVisitActions(row('CANCELLED', 'GATE_OUT'), user('*')), ['view']);
  assert.deepEqual(truckVisitActions(row('SCHEDULED'), {}), []);
});

test('every action has a Vietnamese label', () => {
  assert.deepEqual(TRUCK_VISIT_ACTION_LABELS, {
    arrive: 'Đã đến',
    cancel: 'Huỷ',
    'gate-in': 'Gate-in',
    'gate-out': 'Xuất cổng',
    view: 'Xem',
  });
});
