import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapReleaseOrderRow } from './release-order-row.mapper';

const baseRecord = {
  id: 'ro-00000001-0000-0000-0000-000000000001',
  referenceNumber: 'REF-2026-001',
  status: 'PENDING',
  siteId: 'site-1',
  consigneeId: 'csg-00000001',
  consignee: { id: 'csg-00000001', name: 'Công ty ABC' },
  authorizedBy: null,
  authorizedAt: null,
  validUntil: null,
  notes: 'Ghi chú test',
  createdAt: '2026-12-13T00:00:00.000Z',
  items: [
    {
      id: 'item-1',
      releaseOrderId: 'ro-00000001',
      containerNumber: 'MSCU1234565',
      containerVisitId: null,
      status: 'PENDING',
      containerVisit: null,
    },
    {
      id: 'item-2',
      releaseOrderId: 'ro-00000001',
      containerNumber: null,
      containerVisitId: 'cv-1',
      status: 'MATCHED',
      containerVisit: { id: 'cv-1', container: { containerNumber: 'TGHU0123457' } },
    },
    {
      id: 'item-3',
      releaseOrderId: 'ro-00000001',
      containerNumber: null,
      containerVisitId: null,
      status: 'CANCELLED',
      containerVisit: null,
    },
  ],
  _count: { items: 3 },
};

test('maps a release order record to a flat row', () => {
  const row = mapReleaseOrderRow(baseRecord);
  assert.deepEqual(row, {
    id: 'ro-00000001-0000-0000-0000-000000000001',
    reference: 'REF-2026-001',
    referenceNumber: 'REF-2026-001',
    status: 'PENDING',
    consigneeId: 'csg-00000001',
    consigneeName: 'Công ty ABC',
    validUntil: null,
    notes: 'Ghi chú test',
    authorizedAt: null,
    authorizedByName: '',
    createdAt: '2026-12-13T00:00:00.000Z',
    items: [
      { id: 'item-1', containerNumber: 'MSCU1234565', status: 'PENDING' },
      { id: 'item-2', containerNumber: 'TGHU0123457', status: 'MATCHED' },
      { id: 'item-3', containerNumber: '', status: 'CANCELLED' },
    ],
    matchedCount: 1,
    itemCount: 3,
    containerNumbers: ['MSCU1234565', 'TGHU0123457'],
  });
});

test('reference falls back to id.slice(0, 8).toUpperCase() when referenceNumber is absent', () => {
  const row = mapReleaseOrderRow({
    id: 'abcdef01-0000-0000-0000-000000000001',
    consignee: null,
    authorizedBy: null,
    items: [],
    createdAt: '2026-12-13T00:00:00.000Z',
  });
  assert.equal(row.reference, 'ABCDEF01');
  assert.equal(row.referenceNumber, '');
});

test('consigneeName comes from consignee.name, not flat field', () => {
  const row = mapReleaseOrderRow({
    ...baseRecord,
    consignee: { id: 'csg-x', name: 'Tên đúng' },
  });
  assert.equal(row.consigneeName, 'Tên đúng');
});

test('authorizedByName and authorizedAt are mapped from nested authorizedBy and scalar field', () => {
  const row = mapReleaseOrderRow({
    ...baseRecord,
    authorizedBy: { id: 'usr-1', name: 'Người duyệt' },
    authorizedAt: '2026-12-13T07:00:00.000Z',
  });
  assert.equal(row.authorizedByName, 'Người duyệt');
  assert.equal(row.authorizedAt, '2026-12-13T07:00:00.000Z');
});

test('falls back for unknown status and missing fields', () => {
  const row = mapReleaseOrderRow({
    id: 'ro-2',
    status: 'UNKNOWN_STATUS',
    consignee: null,
    authorizedBy: null,
    items: [{ id: 'i-1', status: 'SOMETHING_ELSE', containerNumber: null, containerVisit: null }],
    createdAt: '2026-12-13T00:00:00.000Z',
  });
  assert.equal(row.status, 'PENDING');
  assert.equal(row.items[0].status, 'PENDING');
  assert.equal(row.consigneeName, '');
  assert.equal(row.authorizedByName, '');
  assert.equal(row.validUntil, null);
  assert.deepEqual(row.containerNumbers, []);
});
