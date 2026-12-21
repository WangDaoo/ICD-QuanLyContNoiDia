// apps/web/src/services/mappers/movement-order-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOVEMENT_ORDER_STATUSES, mapMovementOrderRow } from './movement-order-row.mapper';

test('ánh xạ đầy đủ các trường từ include lồng nhau', () => {
  const record = {
    id: 'abcd1234-5678-90ab-cdef-1234567890ab',
    status: 'AUTHORIZED',
    containerVisitId: 'cv-001',
    createdAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2026-12-15T00:00:00.000Z',
    authorizedAt: '2026-12-02T06:00:00.000Z',
    createdByUser: { id: 'u-1', name: 'Nguyễn Văn Admin', email: 'admin@icd.vn' },
    authorizedByUser: { id: 'u-2', name: 'Trần Thị Manager', email: 'mgr@icd.vn' },
    containerVisit: {
      state: 'AUTHORIZED',
      container: { containerNumber: 'MSCU1234567' },
      houseBl: {
        hblNumber: 'HBL-001',
        masterBl: {
          mblNumber: 'MBL-001',
          manifest: { id: 'm-1', manifestNo: 'MAN-001', status: 'SUBMITTED' },
        },
        consignee: { id: 'c-1', name: 'Công ty ABC', taxCode: '0123456789' },
      },
    },
  };
  const row = mapMovementOrderRow(record);
  assert.equal(row.id, 'abcd1234-5678-90ab-cdef-1234567890ab');
  assert.equal(row.code, 'ABCD1234');
  assert.equal(row.status, 'AUTHORIZED');
  assert.equal(row.containerVisitId, 'cv-001');
  assert.equal(row.containerVisitState, 'AUTHORIZED');
  assert.equal(row.containerNumber, 'MSCU1234567');
  assert.equal(row.manifestNo, 'MAN-001');
  assert.equal(row.mblNumber, 'MBL-001');
  assert.equal(row.hblNumber, 'HBL-001');
  assert.equal(row.consigneeName, 'Công ty ABC');
  assert.equal(row.createdAt, '2026-12-01T00:00:00.000Z');
  assert.equal(row.createdByName, 'Nguyễn Văn Admin');
  assert.equal(row.expiresAt, '2026-12-15T00:00:00.000Z');
  assert.equal(row.authorizedAt, '2026-12-02T06:00:00.000Z');
  assert.equal(row.authorizedByName, 'Trần Thị Manager');
});

test('trả chuỗi rỗng và null khi trường lồng bị thiếu', () => {
  const row = mapMovementOrderRow({ id: 'aaaabbbb-cccc-dddd-eeee-ffffffffffff' });
  assert.equal(row.code, 'AAAABBBB');
  assert.equal(row.containerNumber, '');
  assert.equal(row.manifestNo, '');
  assert.equal(row.mblNumber, '');
  assert.equal(row.hblNumber, '');
  assert.equal(row.consigneeName, '');
  assert.equal(row.createdByName, '');
  assert.equal(row.authorizedByName, '');
  assert.equal(row.expiresAt, null);
  assert.equal(row.authorizedAt, null);
  assert.equal(row.status, 'DRAFT');
});

test('status không hợp lệ dùng fallback DRAFT; MOVEMENT_ORDER_STATUSES đủ 4 giá trị', () => {
  const row = mapMovementOrderRow({ id: 'aaaabbbb-0000-0000-0000-000000000000', status: 'UNKNOWN_X' });
  assert.equal(row.status, 'DRAFT');
  assert.deepEqual([...MOVEMENT_ORDER_STATUSES], ['DRAFT', 'AUTHORIZED', 'EXPIRED', 'CANCELLED']);
});

test('lý do huỷ lấy từ cancelReason của API; thiếu thì null', () => {
  const cancelled = mapMovementOrderRow({ id: 'x', status: 'CANCELLED', cancelReason: 'Sai số container' });
  assert.equal(cancelled.cancelReason, 'Sai số container');
  assert.equal(mapMovementOrderRow({ id: 'x' }).cancelReason, null);
});
