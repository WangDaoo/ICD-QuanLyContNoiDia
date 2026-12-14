import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPOT_ORDER_STATUSES, mapDepotOrderRow } from './depot-order-row.mapper';

test('ánh xạ trường cơ bản từ record đầy đủ', () => {
  const record = {
    id: 'abcd1234-5678-90ab-cdef-1234567890ab',
    status: 'ACTIVE',
    orderType: 'REPAIR',
    quantity: 5,
    referenceNumber: 'DEMO-DO-04',
    dueDate: '2026-12-20T00:00:00.000Z',
    notes: 'Ghi chú',
    createdAt: '2026-12-13T00:00:00.000Z',
    shippingLine: { id: 'sl-01', name: 'COSCO', scacCode: 'COSU' },
    _count: { visits: 3 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.id, 'abcd1234-5678-90ab-cdef-1234567890ab');
  assert.equal(row.code, 'ABCD1234');
  assert.equal(row.status, 'ACTIVE');
  assert.equal(row.shippingLineName, 'COSCO');
  assert.equal(row.shippingLineId, 'sl-01');
  assert.equal(row.orderType, 'REPAIR');
  assert.equal(row.quantity, 5);
  assert.equal(row.visitCount, 3);
  assert.equal(row.referenceNumber, 'DEMO-DO-04');
  assert.equal(row.dueDate, '2026-12-20T00:00:00.000Z');
  assert.equal(row.notes, 'Ghi chú');
  assert.equal(row.createdAt, '2026-12-13T00:00:00.000Z');
});

test('shippingLineName lấy từ shippingLine.name, không phải shippingLineId', () => {
  const record = {
    id: 'aaaaaaaa-0000-0000-0000-000000000001',
    shippingLine: { id: 'sl-99', name: 'Hãng A', scacCode: 'HAAA' },
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.shippingLineName, 'Hãng A');
  assert.notEqual(row.shippingLineName, row.shippingLineId);
});

test('referenceNumber null khi trường vắng', () => {
  const record = {
    id: 'bbbbbbbb-0000-0000-0000-000000000002',
    shippingLine: {},
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.referenceNumber, null);
});

test('visitCount lấy từ _count.visits', () => {
  const record = {
    id: 'cccccccc-0000-0000-0000-000000000003',
    shippingLine: {},
    _count: { visits: 7 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.visitCount, 7);
});

test('dueDate null khi vắng', () => {
  const record = {
    id: 'dddddddd-0000-0000-0000-000000000004',
    shippingLine: {},
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.dueDate, null);
});

test('status không hợp lệ dùng fallback DRAFT; DEPOT_ORDER_STATUSES đủ 4 giá trị', () => {
  const record = {
    id: 'eeeeeeee-0000-0000-0000-000000000005',
    status: 'UNKNOWN_X',
    shippingLine: {},
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.status, 'DRAFT');
  assert.deepEqual([...DEPOT_ORDER_STATUSES], ['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED']);
});
