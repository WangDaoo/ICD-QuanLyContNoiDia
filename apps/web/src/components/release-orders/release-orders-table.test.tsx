// apps/web/src/components/release-orders/release-orders-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { defaultTableState } from '../data-table/table-query';
import {
  RELEASE_ORDERS_TABLE,
  RELEASE_ORDER_STATUS_OPTIONS,
  normalizeReleaseOrderFilter,
  releaseOrderColumns,
  releaseOrderOverdue,
  releaseOrderRowTone,
} from './release-orders-table';

const now = new Date('2026-12-13T10:00:00Z').getTime();
const pastDate = '2026-12-12T00:00:00.000Z';

const baseRow: ReleaseOrderRow = {
  id: 'ro-1',
  reference: 'REF-001',
  referenceNumber: 'REF-001',
  status: 'PENDING',
  consigneeId: 'csg-1',
  consigneeName: 'Công ty ABC',
  validUntil: null,
  notes: '',
  authorizedAt: null,
  authorizedByName: '',
  createdAt: '2026-12-13T00:00:00.000Z',
  items: [],
  matchedCount: 0,
  itemCount: 0,
  containerNumbers: ['MSCU1234565'],
};

const consignees = [{ id: 'csg-1', name: 'Công ty ABC' }];
const columns = releaseOrderColumns(consignees, { showConsignee: true }, now);

test('mọi cột có filter là filter key hợp lệ; mọi sortKey là sort key hợp lệ (showConsignee: true)', () => {
  assert.deepEqual(
    columns.filter((col) => col.filter).map((col) => col.key),
    [...RELEASE_ORDERS_TABLE.filterKeys],
  );
  for (const col of columns) {
    if (col.sortKey) assert.ok(RELEASE_ORDERS_TABLE.sortKeys.includes(col.sortKey), col.sortKey);
  }
});

test('bảng mở ở trạng thái PENDING, sắp xếp createdAt desc', () => {
  const state = defaultTableState(RELEASE_ORDERS_TABLE);
  assert.equal(state.status, 'PENDING');
  assert.equal(state.sortBy, 'createdAt');
  assert.equal(state.sortOrder, 'desc');
});

test('tab trạng thái liệt kê 4 trạng thái rồi Tất cả', () => {
  assert.deepEqual(
    RELEASE_ORDER_STATUS_OPTIONS.map((opt) => opt.value),
    ['PENDING', 'AUTHORIZED', 'FULFILLED', 'CANCELLED', ''],
  );
  assert.deepEqual(
    RELEASE_ORDER_STATUS_OPTIONS.map((opt) => opt.label),
    ['Chờ duyệt', 'Đã duyệt', 'Hoàn thành', 'Đã huỷ', 'Tất cả'],
  );
});

test('bộ lọc chủ hàng là select từ danh mục consignees', () => {
  const col = columns.find((c) => c.key === 'consigneeId');
  assert.deepEqual(col?.filter, {
    kind: 'select',
    options: [{ value: 'csg-1', label: 'Công ty ABC' }],
  });
});

test('showConsignee: false bỏ cột consigneeId khỏi danh sách cột', () => {
  const cols = releaseOrderColumns(consignees, { showConsignee: false }, now);
  assert.ok(!cols.some((c) => c.key === 'consigneeId'), 'không có cột consigneeId');
  assert.ok(cols.some((c) => c.key === 'referenceNumber' && c.filter), 'referenceNumber vẫn có filter');
  assert.ok(cols.some((c) => c.key === 'containerNumber' && c.filter), 'containerNumber vẫn có filter');
});

test('normalizeReleaseOrderFilter: containerNumber → uppercase; các key khác giữ nguyên', () => {
  assert.equal(normalizeReleaseOrderFilter('containerNumber', 'mscu'), 'MSCU');
  assert.equal(normalizeReleaseOrderFilter('referenceNumber', 'ref-001'), 'ref-001');
  assert.equal(normalizeReleaseOrderFilter('consigneeId', 'some-uuid'), 'some-uuid');
});

test('releaseOrderOverdue: active + quá hạn = true; không active hoặc không deadline = false', () => {
  assert.equal(releaseOrderOverdue({ status: 'PENDING', validUntil: pastDate }, now), true);
  assert.equal(releaseOrderOverdue({ status: 'AUTHORIZED', validUntil: pastDate }, now), true);
  assert.equal(releaseOrderOverdue({ status: 'CANCELLED', validUntil: pastDate }, now), false);
  assert.equal(releaseOrderOverdue({ status: 'FULFILLED', validUntil: pastDate }, now), false);
  assert.equal(releaseOrderOverdue({ status: 'PENDING', validUntil: null }, now), false);
});

test('releaseOrderRowTone: quá hạn → alert; PENDING → waiting; AUTHORIZED → active; CANCELLED → muted', () => {
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'PENDING', validUntil: pastDate }, now), 'alert');
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'PENDING', validUntil: null }, now), 'waiting');
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'AUTHORIZED', validUntil: null }, now), 'active');
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'CANCELLED', validUntil: null }, now), 'muted');
});

test('cột validUntil hiển thị badge "Quá hạn" khi quá hạn, không hiển thị khi không', () => {
  const col = columns.find((c) => c.key === 'validUntil');
  assert.ok(col, 'cột validUntil tồn tại');
  const overdueRow: ReleaseOrderRow = { ...baseRow, status: 'PENDING', validUntil: pastDate };
  const html = renderToStaticMarkup(<>{col.render(overdueRow)}</>);
  assert.ok(html.includes('Quá hạn'), 'có badge Quá hạn khi quá hạn');
  const normalRow: ReleaseOrderRow = { ...baseRow, status: 'PENDING', validUntil: null };
  const html2 = renderToStaticMarkup(<>{col.render(normalRow)}</>);
  assert.ok(!html2.includes('Quá hạn'), 'không có badge Quá hạn khi chưa quá hạn');
});
