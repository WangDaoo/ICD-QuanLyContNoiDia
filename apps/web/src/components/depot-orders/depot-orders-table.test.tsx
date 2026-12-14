// apps/web/src/components/depot-orders/depot-orders-table.test.tsx
import assert from 'node:assert/strict';
import React from 'react';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DepotOrderRow } from '../../services/mappers/depot-order-row.mapper';
import {
  DEPOT_ORDERS_TABLE,
  WORK_INSTRUCTION_LABELS,
  depotOrderColumns,
  depotOrderRowTone,
} from './depot-orders-table';

const PAST = '2020-01-01T00:00:00.000Z';
const FAR_FUTURE = '2099-01-01T00:00:00.000Z';

const makeRow = (overrides: Partial<DepotOrderRow> = {}): DepotOrderRow => ({
  id: 'aaaabbbb-cccc-dddd-eeee-ffffffffffff',
  code: 'AAAABBBB',
  status: 'ACTIVE',
  referenceNumber: null,
  shippingLineId: 'sl-1',
  shippingLineName: 'COSCO',
  orderType: 'REPAIR',
  quantity: 10,
  visitCount: 2,
  dueDate: null,
  notes: null,
  createdAt: '2026-12-13T00:00:00.000Z',
  ...overrides,
});

test('depotOrderColumns() trả 7 cột', () => {
  assert.equal(depotOrderColumns().length, 7);
});

test('cột referenceNumber dùng referenceNumber khi có', () => {
  const cols = depotOrderColumns();
  const col = cols.find((c) => c.key === 'referenceNumber')!;
  const html = renderToStaticMarkup(col.render(makeRow({ referenceNumber: 'DEMO-DO-01' })) as React.ReactElement);
  assert.ok(html.includes('DEMO-DO-01'));
});

test('cột referenceNumber fallback id.slice(0,8).toUpperCase() khi null', () => {
  const cols = depotOrderColumns();
  const col = cols.find((c) => c.key === 'referenceNumber')!;
  const html = renderToStaticMarkup(col.render(makeRow({ referenceNumber: null })) as React.ReactElement);
  assert.ok(html.includes('AAAABBBB'));
});

test('cột progress hiện visitCount/quantity', () => {
  const cols = depotOrderColumns();
  const progress = cols.find((c) => c.key === 'progress')!;
  const result = String(progress.render(makeRow({ visitCount: 3, quantity: 10 })));
  assert.equal(result, '3/10');
});

test('cột progress hiện 0/0 khi quantity=0', () => {
  const cols = depotOrderColumns();
  const progress = cols.find((c) => c.key === 'progress')!;
  const result = String(progress.render(makeRow({ visitCount: 0, quantity: 0 })));
  assert.equal(result, '0/0');
});

test('depotOrderRowTone ACTIVE + overdue → alert', () => {
  const now = Date.now();
  assert.equal(depotOrderRowTone(makeRow({ status: 'ACTIVE', dueDate: PAST }), now), 'alert');
});

test('depotOrderRowTone ACTIVE + tương lai → active', () => {
  const now = Date.now();
  assert.equal(depotOrderRowTone(makeRow({ status: 'ACTIVE', dueDate: FAR_FUTURE }), now), 'active');
});

test('depotOrderRowTone DRAFT không overdue → neutral', () => {
  const now = Date.now();
  assert.equal(depotOrderRowTone(makeRow({ status: 'DRAFT', dueDate: FAR_FUTURE }), now), 'neutral');
});

test('depotOrderRowTone COMPLETED → done', () => {
  assert.equal(depotOrderRowTone(makeRow({ status: 'COMPLETED' })), 'done');
});

test('depotOrderRowTone CANCELLED → muted', () => {
  assert.equal(depotOrderRowTone(makeRow({ status: 'CANCELLED' })), 'muted');
});

test('DEPOT_ORDERS_TABLE.defaultStatus === ACTIVE', () => {
  assert.equal(DEPOT_ORDERS_TABLE.defaultStatus, 'ACTIVE');
});

test('WORK_INSTRUCTION_LABELS đủ 6 key với nhãn tiếng Việt', () => {
  assert.equal(Object.keys(WORK_INSTRUCTION_LABELS).length, 6);
  assert.equal(WORK_INSTRUCTION_LABELS.MOVE, 'Di chuyển');
  assert.equal(WORK_INSTRUCTION_LABELS.REPAIR, 'Sửa chữa');
  assert.equal(WORK_INSTRUCTION_LABELS.STRIP_STUFF, 'Rút/Đóng hàng');
});
