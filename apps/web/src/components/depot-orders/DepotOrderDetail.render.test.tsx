// apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DepotOrderDetail } from './DepotOrderDetail';

const baseRecord: Record<string, unknown> = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  orderType: 'REPAIR',
  quantity: 5,
  notes: 'Ghi chú test',
  status: 'ACTIVE',
  shippingLine: { id: 'sl-1', name: 'Hãng A', scacCode: 'HA' },
  referenceNumber: 'REF-001',
  dueDate: '2027-06-01T00:00:00.000Z',
  createdAt: '2026-12-01T01:00:00.000Z',
  visits: [],
};

test('detail hiển thị thông tin cơ bản', () => {
  const html = renderToStaticMarkup(<DepotOrderDetail record={baseRecord} />);
  assert.ok(html.includes('Hãng A'), 'shippingLineName');
  assert.ok(html.includes('Sửa chữa'), 'orderType label REPAIR');
  assert.ok(html.includes('5'), 'quantity');
  assert.ok(html.includes('Ghi chú test'), 'notes');
  assert.ok(html.includes('REF-001'), 'referenceNumber');
});

test('detail hiển thị "Container trong lệnh (0)" khi visits rỗng', () => {
  const html = renderToStaticMarkup(<DepotOrderDetail record={baseRecord} />);
  assert.ok(html.includes('Container trong lệnh (0)'), 'nhãn số container');
  assert.ok(html.includes('Chưa có container nào được gắn vào lệnh này.'), 'thông báo danh sách rỗng');
});

test('detail hiển thị số container của visit', () => {
  const recordWithVisit: Record<string, unknown> = {
    ...baseRecord,
    visits: [
      { id: 'v1', container: { containerNumber: 'MSCU0000001' }, state: 'IN_YARD' },
    ],
  };
  const html = renderToStaticMarkup(<DepotOrderDetail record={recordWithVisit} />);
  assert.ok(html.includes('MSCU0000001'), 'containerNumber trong visit list');
  assert.ok(html.includes('IN_YARD'), 'trạng thái visit');
  assert.ok(html.includes('Container trong lệnh (1)'), 'nhãn số container');
});
