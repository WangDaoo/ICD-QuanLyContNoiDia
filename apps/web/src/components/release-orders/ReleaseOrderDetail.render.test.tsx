// apps/web/src/components/release-orders/ReleaseOrderDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReleaseOrderItemRow, ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { ReleaseOrderDetail, RELEASE_ORDER_ITEM_STATUS_LABELS } from './ReleaseOrderDetail';

const items: ReleaseOrderItemRow[] = [
  { id: 'i-1', containerNumber: 'MSCU1234566', status: 'MATCHED' },
  { id: 'i-2', containerNumber: 'TCKU1234560', status: 'PENDING' },
];

const row: ReleaseOrderRow = {
  id: 'ro-1',
  reference: 'REF-001',
  referenceNumber: 'REF-001',
  status: 'PENDING',
  consigneeId: 'c-1',
  consigneeName: 'Công ty ABC',
  validUntil: '2027-01-01T00:00:00.000Z',
  notes: 'Ghi chú test',
  authorizedAt: null,
  authorizedByName: '',
  createdAt: '2026-12-13T05:00:00.000Z',
  items,
  matchedCount: 1,
  itemCount: 2,
  containerNumbers: ['MSCU1234566', 'TCKU1234560'],
};

test('ReleaseOrderDetail renders all header fields', () => {
  const html = renderToStaticMarkup(
    <ReleaseOrderDetail row={row} now={new Date('2026-12-01T00:00:00.000Z').getTime()} />,
  );
  for (const text of ['REF-001', 'Công ty ABC', 'Chờ duyệt', '01/01/2027', 'Ghi chú test']) {
    assert.ok(html.includes(text), `missing: ${text}`);
  }
  assert.ok(!html.includes('Quá hạn'), 'no overdue badge when validUntil is in future');
});

test('item table shows all items and summary', () => {
  const html = renderToStaticMarkup(<ReleaseOrderDetail row={row} />);
  assert.ok(html.includes('MSCU1234566'), 'container 1');
  assert.ok(html.includes('TCKU1234560'), 'container 2');
  assert.ok(html.includes(RELEASE_ORDER_ITEM_STATUS_LABELS.MATCHED), 'Đã khớp label');
  assert.ok(html.includes(RELEASE_ORDER_ITEM_STATUS_LABELS.PENDING), 'Chờ label');
  assert.ok(html.includes('Đã khớp 1/2'), 'summary');
});

test('overdue badge appears when validUntil is past and status is PENDING', () => {
  const pastRow: ReleaseOrderRow = { ...row, validUntil: '2020-01-01T00:00:00.000Z' };
  const html = renderToStaticMarkup(
    <ReleaseOrderDetail row={pastRow} now={new Date('2026-12-13T00:00:00.000Z').getTime()} />,
  );
  assert.ok(html.includes('Quá hạn'), 'overdue badge');
});

test('CANCELLED item status renders with correct label', () => {
  const cancelledItems: ReleaseOrderItemRow[] = [
    { id: 'i-3', containerNumber: 'HLCU1234568', status: 'CANCELLED' },
  ];
  const html = renderToStaticMarkup(
    <ReleaseOrderDetail
      row={{ ...row, items: cancelledItems, matchedCount: 0, itemCount: 1 }}
    />,
  );
  assert.ok(html.includes(RELEASE_ORDER_ITEM_STATUS_LABELS.CANCELLED), 'Đã huỷ label');
  assert.ok(html.includes('Đã khớp 0/1'), 'summary 0/1');
});
