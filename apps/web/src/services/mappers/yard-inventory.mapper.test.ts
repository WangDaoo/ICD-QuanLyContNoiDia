import assert from 'node:assert/strict';
import test from 'node:test';
import { mapYardInventoryResponse, mapZoneOptions } from './yard-inventory.mapper';

const rawRow = {
  visitId: 'v1',
  containerNumber: 'MSCU1234567',
  isoCode: '22G1',
  size: 'SIZE_20',
  type: 'DRY',
  fullEmptyStatus: 'FULL',
  category: 'IMPORT',
  shippingLine: { id: 'sl1', scacCode: 'MSCU', name: 'MSC' },
  consignee: { id: 'c1', name: 'Chủ hàng A' },
  location: {
    slotId: 's1',
    blockCode: 'A',
    zoneId: 'z1',
    bayNo: '03',
    rowNo: '01',
    tierNo: '2',
    slotCode: 'A-01-03-2',
    since: '2026-12-01T03:00:00.000Z',
  },
  gateInAt: '2026-12-01T03:00:00.000Z',
  dwellDays: 9,
  freeDaysLimit: 7,
  isOverstay: true,
  holds: [
    { id: 'h1', source: 'OPERATIONAL', holdType: 'CUSTOMS', reason: 'Chờ thông quan' },
    { id: 'i1', source: 'INSPECTION', holdType: 'INSPECTION', reason: null },
  ],
  openInspection: { id: 'i1', status: 'IN_PROGRESS' },
  repairStatus: 'PENDING',
  pendingMovement: { id: 'm1', status: 'PENDING', toSlotCode: 'B-01-01-1' },
  pendingWorkCount: 2,
  hasOpenTroubleCase: true,
  workflowStage: 'IN_YARD',
  priorityFlag: true,
  rowStatus: 'HOLD',
};

const summary = {
  inYard: 26,
  capacity: 100,
  occupied: 24,
  utilizationPct: 24,
  onHold: 3,
  overstay: 4,
  awaitingSlot: 2,
  pendingTasks: 5,
};

test('maps a full inventory payload without losing fields', () => {
  const result = mapYardInventoryResponse({
    items: [rawRow],
    meta: { page: 2, pageSize: 25, total: 26, totalPages: 2 },
    summary,
  });
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0], rawRow);
  assert.deepEqual(result.meta, { page: 2, pageSize: 25, total: 26, totalPages: 2 });
  assert.deepEqual(result.summary, summary);
});

test('falls back safely on unknown enums, missing nested records and bad items', () => {
  const result = mapYardInventoryResponse({
    items: [
      {
        visitId: 'v2',
        containerNumber: 'TGHU0000002',
        size: 'SIZE_99',
        type: 'BOX',
        fullEmptyStatus: 'HALF',
        category: 'TRANSIT',
        shippingLine: { name: 'Không có id' },
        consignee: null,
        location: { blockCode: 'A' },
        holds: [{ id: 'h9', source: 'X', holdType: 'WHATEVER' }],
        openInspection: {},
        repairStatus: 'BROKEN',
        pendingMovement: { status: 'PENDING' },
        workflowStage: 'NOPE',
        rowStatus: 'SOMETHING',
      },
      { containerNumber: 'NO-VISIT-ID' },
      'not a record',
    ],
  });
  assert.equal(result.items.length, 1);
  const row = result.items[0];
  assert.ok(row);
  assert.equal(row.size, 'SIZE_20');
  assert.equal(row.type, 'DRY');
  assert.equal(row.fullEmptyStatus, 'UNKNOWN');
  assert.equal(row.category, 'STORAGE');
  assert.equal(row.rowStatus, 'ATTENTION');
  assert.deepEqual(row.holds, [{ id: 'h9', source: 'OPERATIONAL', holdType: 'OTHER', reason: null }]);
  assert.equal(row.shippingLine, null);
  assert.equal(row.consignee, null);
  assert.equal(row.location, null);
  assert.equal(row.openInspection, null);
  assert.equal(row.pendingMovement, null);
  assert.equal(row.repairStatus, null);
  assert.equal(row.workflowStage, null);
  assert.equal(row.gateInAt, null);
  assert.equal(row.dwellDays, 0);
  assert.equal(row.isOverstay, false);
  assert.deepEqual(result.meta, { page: 1, pageSize: 50, total: 1, totalPages: 0 });
  assert.equal(result.summary.inYard, 0);
});

test('mapZoneOptions accepts a bare list or a {data} envelope and drops entries without id', () => {
  const zones = [
    { id: 'z1', name: 'Khu nhập', code: 'IMP', zoneType: 'IMPORT' },
    { name: 'Không có id' },
  ];
  const expected = [{ id: 'z1', name: 'Khu nhập', code: 'IMP', colorHex: null }];
  assert.deepEqual(mapZoneOptions(zones), expected);
  assert.deepEqual(mapZoneOptions({ data: zones }), expected);
  assert.deepEqual(mapZoneOptions(null), []);
});
