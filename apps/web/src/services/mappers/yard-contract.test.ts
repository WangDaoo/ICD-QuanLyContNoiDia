import assert from 'node:assert/strict';
import test from 'node:test';
import { mapYardBlockDto, mapYardSlotDto } from './icd-view.mapper';
import { mapLiveCollections } from './live-view.mapper';

test('canonical MAINTENANCE prevents an otherwise operational slot from being offered', () => {
  const slot = mapYardSlotDto({
    id: 'maintenance-slot',
    operational: true,
    status: 'MAINTENANCE',
    yardBlock: { blockCode: 'A', operational: true },
  });

  assert.equal(slot.operational, false);
});

test('closed block prevents its operational slots from being offered', () => {
  const slot = mapYardSlotDto({
    id: 'closed-block-slot',
    operational: true,
    yardBlock: { blockCode: 'B', operational: false },
    currentContainer: { containerVisitId: 'visit-1', containerNumber: 'MSCU1234567' },
  });

  assert.equal(slot.operational, false);
  assert.equal(slot.occupiedByContainerId, 'visit-1');
  assert.equal(slot.occupiedByContainerNumber, 'MSCU1234567');
});

test('alphanumeric coordinates retain the backend row, bay and tier labels', () => {
  const slot = mapYardSlotDto({
    rowNo: 'R02',
    bayNo: 'B03',
    tierNo: 'TOP',
    slotCode: 'A/R02/B03/TOP',
    yardBlock: { blockCode: 'A' },
  });

  assert.deepEqual([slot.rowNo, slot.bayNo, slot.tierNo], ['R02', 'B03', 'TOP']);
  assert.equal(slot.slotCode, 'A/R02/B03/TOP');
});

test('zero-padded numeric coordinate strings remain distinct backend labels', () => {
  const slot = mapYardSlotDto({ rowNo: '01', bayNo: '02', tierNo: '1' });

  assert.deepEqual([slot.rowNo, slot.bayNo, slot.tierNo], ['01', '02', '1']);
});

test('legacy numeric coordinates remain compatible with existing numeric callers', () => {
  const slot = mapYardSlotDto({ row: 2, bay: 3, tier: 1 });

  assert.deepEqual([slot.rowNo, slot.bayNo, slot.tierNo], [2, 3, 1]);
});

test('explicit nonoperational slot remains unavailable even when status says AVAILABLE', () => {
  const slot = mapYardSlotDto({ operational: false, status: 'AVAILABLE' });

  assert.equal(slot.operational, false);
});

test('canonical occupied slot remains operational and keeps exact visit identity', () => {
  const slot = mapYardSlotDto({
    operational: true,
    status: 'OCCUPIED',
    yardBlock: { operational: true },
    currentContainer: { containerVisitId: 'visit-2', containerNumber: 'MSCU7654321' },
  });

  assert.equal(slot.operational, true);
  assert.equal(slot.occupiedByContainerId, 'visit-2');
});

test('booking condition notes including persisted cancellation reason are visible after reload', () => {
  const conditionNotes = 'Seal intact [Hủy: Giữ nguyên vị trí để kiểm tra]';
  const collections = mapLiveCollections(
    {
      bookings: [
        { id: 'booking-1', status: 'CANCELLED', conditionNotes, notes: 'Stale legacy notes' },
      ],
    },
    'ADMIN',
  );

  assert.equal(collections.bookings[0].notes, conditionNotes);
  assert.equal(collections.bookings[0].conditionNotes, conditionNotes);
});

test('legacy booking notes remain visible when canonical condition notes are absent', () => {
  const collections = mapLiveCollections(
    { bookings: [{ id: 'booking-2', notes: 'Legacy note' }] },
    'ADMIN',
  );

  assert.equal(collections.bookings[0].notes, 'Legacy note');
});

test('booking completion with null measured weight keeps the optional weight absent', () => {
  const collections = mapLiveCollections(
    { bookings: [{ id: 'booking-null-weight', actualWeight: null }] },
    'ADMIN',
  );

  assert.equal(collections.bookings[0].actualWeightKg, undefined);
});

test('booking completion without measured weight keeps the optional weight absent', () => {
  const collections = mapLiveCollections({ bookings: [{ id: 'booking-absent-weight' }] }, 'ADMIN');

  assert.equal(collections.bookings[0].actualWeightKg, undefined);
});

test('booking completion retains explicitly recorded zero measured weight', () => {
  for (const actualWeight of [0, '0']) {
    const collections = mapLiveCollections(
      { bookings: [{ id: 'booking-zero-weight', actualWeight }] },
      'ADMIN',
    );

    assert.equal(collections.bookings[0].actualWeightKg, 0);
  }
});

test('mapYardBlockDto reads zoneId when present', () => {
  const block = mapYardBlockDto({ id: 'b1', blockCode: 'A', zoneId: 'zone-1', operational: true });
  assert.equal(block.zoneId, 'zone-1');
  const noZone = mapYardBlockDto({ id: 'b2', blockCode: 'B' });
  assert.equal(noZone.zoneId, undefined);
});

test('mapYardSlotDto maps occupiedContainerSize from currentContainer.containerSize', () => {
  const slot20 = mapYardSlotDto({
    id: 's1',
    operational: true,
    yardBlock: { blockCode: 'A', operational: true },
    currentContainer: { containerVisitId: 'v1', containerNumber: 'MSCU0000001', containerSize: 'SIZE_20' },
  });
  assert.equal(slot20.occupiedContainerSize, '20');
  assert.equal(slot20.occupiedByContainerId, 'v1');

  const slot40 = mapYardSlotDto({
    id: 's2',
    operational: true,
    yardBlock: { blockCode: 'A', operational: true },
    currentContainer: { containerVisitId: 'v2', containerNumber: 'MSCU0000002', containerSize: 'SIZE_40' },
  });
  assert.equal(slot40.occupiedContainerSize, '40');

  const slot45 = mapYardSlotDto({
    id: 's3',
    operational: true,
    yardBlock: { blockCode: 'A', operational: true },
    currentContainer: { containerVisitId: 'v3', containerNumber: 'MSCU0000003', containerSize: 'SIZE_45' },
  });
  assert.equal(slot45.occupiedContainerSize, '45');
});

test('mapYardSlotDto maps coveredBy and uses it as occupiedBy fallback', () => {
  const slot = mapYardSlotDto({
    id: 'partner-slot',
    operational: true,
    yardBlock: { blockCode: 'A', operational: true },
    coveredBy: {
      containerVisitId: 'v-anchor',
      containerNumber: 'MSCU4040404',
      containerSize: 'SIZE_40',
      anchorSlotId: 'anchor-id',
      anchorSlotCode: 'A-01-01-1',
    },
  });
  assert.equal(slot.occupiedByContainerId, 'v-anchor');
  assert.equal(slot.occupiedByContainerNumber, 'MSCU4040404');
  assert.equal(slot.occupiedContainerSize, '40');
  assert.deepEqual(slot.coveredBy, {
    visitId: 'v-anchor',
    containerNumber: 'MSCU4040404',
    anchorSlotId: 'anchor-id',
    anchorSlotCode: 'A-01-01-1',
    size: '40',
  });
});

test('mapYardSlotDto maps spanIssue', () => {
  const overlap = mapYardSlotDto({ id: 'x', spanIssue: 'OVERLAP' });
  assert.equal(overlap.spanIssue, 'OVERLAP');
  const noBay = mapYardSlotDto({ id: 'y', spanIssue: 'NO_PARTNER_BAY' });
  assert.equal(noBay.spanIssue, 'NO_PARTNER_BAY');
  const clean = mapYardSlotDto({ id: 'z' });
  assert.equal(clean.spanIssue, undefined);
});

test('an inspection keeps who requested it and when it was requested and started', () => {
  const [inspection] = mapLiveCollections(
    {
      inspections: [
        {
          id: 'started-inspection',
          status: 'IN_PROGRESS',
          createdAt: '2026-12-22T05:11:24.026Z',
          startedAt: '2026-12-22T05:11:30.405Z',
          createdByUser: { name: 'Điều độ bãi' },
          completedByUser: null,
        },
      ],
    },
    'ADMIN',
  ).inspections;
  assert.equal(inspection.requestedByName, 'Điều độ bãi');
  assert.equal(inspection.requestedAt, '2026-12-22T05:11:24.026Z');
  assert.equal(inspection.startedAt, '2026-12-22T05:11:30.405Z');
});


test('a resolved HOLD keeps the resolver name and tolerates a missing one', () => {
  const resolution = { resolvedAt: '2026-12-22T05:32:00.000Z', resolvedById: 'user-uuid-1', reason: 'Đã thông quan' };
  const [named, unnamed] = mapLiveCollections(
    {
      inspections: [
        { id: 'named', status: 'COMPLETED', result: 'HOLD', holdResolution: { ...resolution, resolvedByName: 'Điều độ bãi' } },
        { id: 'unnamed', status: 'COMPLETED', result: 'HOLD', holdResolution: { ...resolution, resolvedByName: null } },
      ],
    },
    'ADMIN',
  ).inspections;
  assert.equal(named.holdResolution?.resolvedByName, 'Điều độ bãi');
  assert.equal(unnamed.holdResolution?.resolvedByName, null);
  assert.equal(unnamed.holdResolution?.resolvedById, 'user-uuid-1');
});
