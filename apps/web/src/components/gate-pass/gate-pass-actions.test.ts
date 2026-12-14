// apps/web/src/components/gate-pass/gate-pass-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatePassRow } from '../../services/mappers/gate-pass-row.mapper';
import {
  CANCEL_REASON_TOO_SHORT,
  GATE_PASS_ACTION_LABELS,
  canViewGatePassQr,
  cancelReasonError,
  gatePassActions,
} from './gate-pass-actions';

const NOW = Date.parse('2026-12-12T10:00:00.000Z');
const active: Pick<GatePassRow, 'id' | 'status' | 'expiresAt'> = {
  id: 'gp-1',
  status: 'ACTIVE',
  expiresAt: '2026-12-13T01:00:00.000Z',
};
const overdue = { ...active, id: 'gp-2', expiresAt: '2026-12-12T09:00:00.000Z' };
const user = (...permissionCodes: string[]) => ({ permissionCodes });
const CREATE = 'gate_pass.create';
const USE = 'gate_pass.use';

test('issuers see the QR and can cancel an active pass', () => {
  assert.deepEqual(gatePassActions(active, user(CREATE), null, NOW), ['view-qr', 'cancel']);
  assert.equal(canViewGatePassQr(active, user(CREATE), NOW), true);
  assert.equal(canViewGatePassQr(active, user(USE), NOW), false);
});

test('gate-out appears only for the pass scanned in this session, with gate_pass.use', () => {
  assert.deepEqual(gatePassActions(active, user(USE), 'gp-1', NOW), ['view', 'gate-out']);
  assert.deepEqual(gatePassActions(active, user(USE), 'gp-9', NOW), ['view']);
  assert.deepEqual(gatePassActions(active, user(USE), null, NOW), ['view']);
  assert.deepEqual(gatePassActions(active, user(CREATE), 'gp-1', NOW), ['view-qr', 'cancel']);
});

test('a pass past its expiry has no QR and cannot leave the gate, but can still be cancelled', () => {
  assert.deepEqual(gatePassActions(overdue, user(CREATE, USE), 'gp-2', NOW), ['view', 'cancel']);
  assert.equal(canViewGatePassQr(overdue, user(CREATE), NOW), false);
});

test('used passes link to the handover tab with handover.read; finished passes only open the detail', () => {
  const used = { ...active, status: 'USED' as const };
  assert.deepEqual(gatePassActions(used, user(CREATE, 'handover.read'), null, NOW), ['view', 'handover']);
  assert.deepEqual(gatePassActions(used, user(CREATE, USE), 'gp-1', NOW), ['view']);
  assert.deepEqual(gatePassActions({ ...active, status: 'CANCELLED' }, user(CREATE, USE), 'gp-1', NOW), ['view']);
  assert.deepEqual(gatePassActions({ ...active, status: 'EXPIRED' }, user(CREATE, USE), 'gp-1', NOW), ['view']);
});

test('the wildcard code grants every action that fits the status', () => {
  assert.deepEqual(gatePassActions(active, user('*'), 'gp-1', NOW), ['view-qr', 'gate-out', 'cancel']);
});

test('every action has a Vietnamese label', () => {
  assert.deepEqual(GATE_PASS_ACTION_LABELS, {
    'view-qr': 'Xem QR',
    view: 'Xem',
    'gate-out': 'Xác nhận ra cổng',
    cancel: 'Huỷ',
    handover: 'Bàn giao vận chuyển',
  });
});

test('a cancel reason needs at least 3 characters after trimming', () => {
  assert.equal(cancelReasonError('  ab  '), CANCEL_REASON_TOO_SHORT);
  assert.equal(cancelReasonError(''), CANCEL_REASON_TOO_SHORT);
  assert.equal(cancelReasonError(' abc '), null);
});
