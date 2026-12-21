// apps/web/src/components/movement-orders/movement-orders-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';
import {
  MOVEMENT_ORDERS_TABLE,
  MOVEMENT_ORDER_STATUS_OPTIONS,
  movementOrderColumns,
  movementOrderOverdue,
  movementOrderRowTone,
  normalizeMovementOrderFilter,
} from './movement-orders-table';

// Mốc thời gian cố định
const NOW = 1_750_000_000_000;
const BEFORE = new Date(NOW - 60_000).toISOString();  // quá hạn
const AFTER = new Date(NOW + 60_000).toISOString();   // chưa quá hạn

const baseRow: MovementOrderRow = {
  id: 'abcd1234-5678-90ab-cdef-1234567890ab',
  code: 'ABCD1234',
  status: 'DRAFT',
  containerVisitId: 'cv-1',
  containerVisitState: 'PENDING',
  containerNumber: 'MSCU1234567',
  manifestNo: 'MAN-001',
  mblNumber: 'MBL-001',
  hblNumber: 'HBL-001',
  consigneeName: 'Công ty ABC',
  createdAt: '2026-12-01T00:00:00.000Z',
  createdByName: 'Admin',
  expiresAt: null,
  authorizedAt: null,
  authorizedByName: '',
  cancelReason: null,
};

const columns = movementOrderColumns(NOW);

test('mọi cột có filter khớp đúng thứ tự filterKeys trong MOVEMENT_ORDERS_TABLE', () => {
  assert.deepEqual(
    columns.filter((col) => col.filter).map((col) => col.key),
    [...MOVEMENT_ORDERS_TABLE.filterKeys],
  );
});

test('mọi sortKey của cột nằm trong sortKeys', () => {
  for (const col of columns) {
    if (col.sortKey) {
      assert.ok(
        MOVEMENT_ORDERS_TABLE.sortKeys.includes(col.sortKey),
        `sortKey '${col.sortKey}' không có trong MOVEMENT_ORDERS_TABLE.sortKeys`,
      );
    }
  }
});

test('tab trạng thái liệt kê 4 trạng thái rồi "Tất cả"', () => {
  assert.deepEqual(
    MOVEMENT_ORDER_STATUS_OPTIONS.map((opt) => opt.value),
    ['DRAFT', 'AUTHORIZED', 'EXPIRED', 'CANCELLED', ''],
  );
  assert.equal(MOVEMENT_ORDER_STATUS_OPTIONS.at(-1)?.label, 'Tất cả');
  assert.equal(MOVEMENT_ORDER_STATUS_OPTIONS[0]?.label, 'Nháp');
  assert.equal(MOVEMENT_ORDER_STATUS_OPTIONS[1]?.label, 'Đã duyệt');
});

test('normalizeMovementOrderFilter in-hoa containerNumber, giữ nguyên key khác', () => {
  assert.equal(normalizeMovementOrderFilter('containerNumber', 'mscu1234567'), 'MSCU1234567');
  assert.equal(normalizeMovementOrderFilter('containerNumber', 'abcu'), 'ABCU');
  assert.equal(normalizeMovementOrderFilter('consigneeName', 'Công ty ABC'), 'Công ty ABC');
  assert.equal(normalizeMovementOrderFilter('manifestNo', 'man-001'), 'man-001');
  assert.equal(normalizeMovementOrderFilter('hblNumber', 'hbl-x'), 'hbl-x');
});

test('movementOrderOverdue: DRAFT/AUTHORIZED quá hạn → true; CANCELLED quá hạn → false; không có hạn → false', () => {
  assert.equal(movementOrderOverdue({ status: 'DRAFT', expiresAt: BEFORE }, NOW), true);
  assert.equal(movementOrderOverdue({ status: 'AUTHORIZED', expiresAt: BEFORE }, NOW), true);
  assert.equal(movementOrderOverdue({ status: 'CANCELLED', expiresAt: BEFORE }, NOW), false);
  assert.equal(movementOrderOverdue({ status: 'EXPIRED', expiresAt: BEFORE }, NOW), false);
  assert.equal(movementOrderOverdue({ status: 'DRAFT', expiresAt: null }, NOW), false);
  assert.equal(movementOrderOverdue({ status: 'AUTHORIZED', expiresAt: AFTER }, NOW), false);
});

test('movementOrderRowTone: quá hạn → alert; DRAFT không hạn → neutral; AUTHORIZED không hạn → active', () => {
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'DRAFT', expiresAt: BEFORE }, NOW), 'alert');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'AUTHORIZED', expiresAt: BEFORE }, NOW), 'alert');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'DRAFT', expiresAt: null }, NOW), 'neutral');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'AUTHORIZED', expiresAt: AFTER }, NOW), 'active');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'CANCELLED', expiresAt: null }, NOW), 'muted');
});

test('cột expiresAt hiển thị nhãn "Quá hạn" khi quá hạn, không hiển thị khi chưa quá', () => {
  const col = columns.find((c) => c.key === 'expiresAt');
  assert.ok(col, 'cột expiresAt tồn tại');
  const htmlOverdue = renderToStaticMarkup(
    <>{col.render({ ...baseRow, status: 'DRAFT', expiresAt: BEFORE })}</>,
  );
  assert.ok(htmlOverdue.includes('Quá hạn'), 'có nhãn Quá hạn khi quá hạn');
  const htmlOk = renderToStaticMarkup(
    <>{col.render({ ...baseRow, status: 'DRAFT', expiresAt: AFTER })}</>,
  );
  assert.ok(!htmlOk.includes('Quá hạn'), 'không có nhãn Quá hạn khi chưa quá');
});

test('cột expiresAt không có hạn hiển thị —', () => {
  const col = columns.find((c) => c.key === 'expiresAt');
  assert.ok(col);
  const html = renderToStaticMarkup(<>{col.render({ ...baseRow, expiresAt: null })}</>);
  assert.ok(html.includes('—'), 'hiển thị — khi expiresAt = null');
  assert.ok(!html.includes('Quá hạn'), 'không có nhãn Quá hạn khi không có hạn');
});
