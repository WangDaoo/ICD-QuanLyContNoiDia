import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEPOT_ORDER_ACTION_LABELS,
  DEPOT_ORDER_ACTIVE_STATUSES,
  depotOrderActions,
} from './depot-order-actions';

const manage = { permissionCodes: ['depot_order.manage', 'depot_order.read'] };
const manageOnly = { permissionCodes: ['depot_order.manage'] };
const readOnly = { permissionCodes: ['depot_order.read'] };
const noPerms = { permissionCodes: [] };

test('DRAFT + manage + read: activate, cancel, view', () => {
  assert.deepEqual(depotOrderActions({ status: 'DRAFT' }, manage), ['activate', 'cancel', 'view']);
});

test('DRAFT + chỉ manage, không read: activate, cancel', () => {
  assert.deepEqual(depotOrderActions({ status: 'DRAFT' }, manageOnly), ['activate', 'cancel']);
});

test('ACTIVE + manage + read: cancel, view', () => {
  assert.deepEqual(depotOrderActions({ status: 'ACTIVE' }, manage), ['cancel', 'view']);
});

test('ACTIVE + chỉ read: view', () => {
  assert.deepEqual(depotOrderActions({ status: 'ACTIVE' }, readOnly), ['view']);
});

test('COMPLETED + read: view', () => {
  assert.deepEqual(depotOrderActions({ status: 'COMPLETED' }, readOnly), ['view']);
});

test('COMPLETED không có quyền gì: []', () => {
  assert.deepEqual(depotOrderActions({ status: 'COMPLETED' }, noPerms), []);
});

test('CANCELLED + read: view', () => {
  assert.deepEqual(depotOrderActions({ status: 'CANCELLED' }, readOnly), ['view']);
});

test('DEPOT_ORDER_ACTIVE_STATUSES gồm DRAFT và ACTIVE', () => {
  assert.deepEqual([...DEPOT_ORDER_ACTIVE_STATUSES], ['DRAFT', 'ACTIVE']);
});

test('DEPOT_ORDER_ACTION_LABELS đầy đủ 3 key', () => {
  assert.equal(DEPOT_ORDER_ACTION_LABELS.activate, 'Kích hoạt');
  assert.equal(DEPOT_ORDER_ACTION_LABELS.cancel, 'Huỷ');
  assert.equal(DEPOT_ORDER_ACTION_LABELS.view, 'Xem');
});
