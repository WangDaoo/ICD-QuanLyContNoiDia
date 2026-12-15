import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MANIFEST_STATUSES, mapManifestRow } from './manifest-row.mapper';

test('ánh xạ đầy đủ các trường từ response', () => {
  const record = {
    id: 'abcd1234-5678-90ab-cdef-1234567890ab',
    manifestNo: 'MNF-001',
    vesselName: 'EVER GIVEN',
    voyageNo: '001W',
    eta: '2026-12-15T00:00:00.000Z',
    portOfLoading: 'VNSGN (Cát Lái)',
    portOfDischarge: 'VNICD (ICD Hưng Yên)',
    status: 'DRAFT',
    createdAt: '2026-12-01T00:00:00.000Z',
    shippingLine: { id: 'sl-1', name: 'Evergreen', scacCode: 'EGLV' },
    createdByUser: { id: 'u-1', name: 'Nguyễn Văn Admin', email: 'admin@icd.vn' },
    masterBlCount: 3,
  };
  const row = mapManifestRow(record);
  assert.equal(row.id, 'abcd1234-5678-90ab-cdef-1234567890ab');
  assert.equal(row.code, 'ABCD1234');
  assert.equal(row.manifestNo, 'MNF-001');
  assert.equal(row.vesselName, 'EVER GIVEN');
  assert.equal(row.voyageNo, '001W');
  assert.equal(row.eta, '2026-12-15T00:00:00.000Z');
  assert.equal(row.portOfLoading, 'VNSGN (Cát Lái)');
  assert.equal(row.portOfDischarge, 'VNICD (ICD Hưng Yên)');
  assert.equal(row.status, 'DRAFT');
  assert.equal(row.shippingLineName, 'Evergreen');
  assert.equal(row.shippingLineId, 'sl-1');
  assert.equal(row.createdByName, 'Nguyễn Văn Admin');
  assert.equal(row.masterBlCount, 3);
  assert.equal(row.createdAt, '2026-12-01T00:00:00.000Z');
});

test('trả chuỗi rỗng và 0 khi trường lồng bị thiếu', () => {
  const row = mapManifestRow({ id: 'aaaabbbb-cccc-dddd-eeee-ffffffffffff' });
  assert.equal(row.code, 'AAAABBBB');
  assert.equal(row.shippingLineName, '');
  assert.equal(row.shippingLineId, '');
  assert.equal(row.createdByName, '');
  assert.equal(row.masterBlCount, 0);
  assert.equal(row.status, 'DRAFT');
});

test('status không hợp lệ dùng fallback DRAFT; MANIFEST_STATUSES đủ 3 giá trị', () => {
  const row = mapManifestRow({ id: 'aaaabbbb-0000-0000-0000-000000000000', status: 'UNKNOWN_X' });
  assert.equal(row.status, 'DRAFT');
  assert.deepEqual([...MANIFEST_STATUSES], ['DRAFT', 'SUBMITTED', 'CANCELLED']);
});
