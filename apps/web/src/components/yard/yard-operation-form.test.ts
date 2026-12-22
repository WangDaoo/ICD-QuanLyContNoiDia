import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContainerVisit, YardBlock, YardSlot } from '../../types';
import {
  canWriteYardOperation,
  findMovementDestinations,
  formatLocalDateTime,
  inspectionActivity,
  parseBookingCompletion,
  parseBookingSchedule,
  parseLocalDateTime,
  validateInspectionResult,
} from './yard-operation-form';

process.env.TZ = 'Asia/Ho_Chi_Minh';

test('schedule defaults and payload preserve the local Vietnam clock', () => {
  assert.equal(formatLocalDateTime(new Date('2026-10-02T02:15:00.000Z')), '2026-10-02T09:15');
  assert.deepEqual(parseLocalDateTime('2026-10-02T09:15'), { iso: '2026-10-02T02:15:00.000Z' });
});

test('Vietnam schedule defaults and payload are independent of browser timezone', () => {
  const previousTimezone = process.env.TZ;
  try {
    process.env.TZ = 'UTC';
    assert.equal(formatLocalDateTime(new Date('2026-10-02T02:15:00.000Z')), '2026-10-02T09:15');
    assert.deepEqual(parseLocalDateTime('2026-10-02T09:15'), { iso: '2026-10-02T02:15:00.000Z' });
    assert.deepEqual(parseLocalDateTime('2026-10-02T00:15'), { iso: '2026-10-01T17:15:00.000Z' });
  } finally {
    process.env.TZ = previousTimezone;
  }
});

test('blank, malformed and impossible schedules produce visible validation errors', () => {
  for (const value of ['', 'invalid', '2026-02-30T09:15', '2026-10-02T24:15', '2026-13-02T09:15']) {
    assert.ok(
      parseLocalDateTime(value).error,
      `Invalid schedule ${value} must not reach Date.toISOString`,
    );
  }
});

test('booking schedule uses the edited FormData value instead of the initial clock', () => {
  const data = new FormData();
  data.set('scheduledAt', '2026-10-02T17:30');
  assert.deepEqual(parseBookingSchedule(data), { iso: '2026-10-02T10:30:00.000Z' });
});

test('cleared or absent booking date controls fail without falling back to a default', () => {
  const data = new FormData();
  data.set('scheduledAt', '');
  assert.ok(parseBookingSchedule(data).error);
  data.delete('scheduledAt');
  assert.ok(parseBookingSchedule(data).error);
});

test('booking results retain optional blank fields and explicit zero results', () => {
  assert.deepEqual(parseBookingCompletion('', '', ''), {
    values: { actualPackages: undefined, actualWeightKg: undefined, conditionNotes: undefined },
  });
  assert.deepEqual(parseBookingCompletion('0', '0.125', ' Hàng nguyên vẹn '), {
    values: { actualPackages: 0, actualWeightKg: 0.125, conditionNotes: 'Hàng nguyên vẹn' },
  });
});

test('booking results reject negative and fractional package counts and invalid weights', () => {
  for (const packages of ['-1', '1.5', 'abc', 'Infinity', '1e3'])
    assert.ok(parseBookingCompletion(packages, '', '').error);
  for (const weight of ['-1', '1.2345', 'abc', 'Infinity'])
    assert.ok(parseBookingCompletion('', weight, '').error);
});

test('yard write permissions are exact and a read or role alone grants no actions', () => {
  assert.equal(canWriteYardOperation(['yard.read'], 'MOVE'), false);
  assert.equal(canWriteYardOperation(undefined, 'INSPECTION'), false);
  assert.equal(canWriteYardOperation(['yard.move'], 'MOVE'), true);
  assert.equal(canWriteYardOperation(['yard.move'], 'BOOKING'), false);
  assert.equal(canWriteYardOperation(['yard.inspect'], 'INSPECTION'), true);
  assert.equal(canWriteYardOperation(['*'], 'BOOKING'), true);
});

test('move destinations exclude occupied, inactive, closed block and current source slots', () => {
  const visit = {
    currentLocation: 'A-01-01-1',
    containerType: '20RF',
    grossWeightKg: 25000,
  } as ContainerVisit;
  const blocks = [
    { blockCode: 'A', operational: true },
    { blockCode: 'C', operational: false },
  ] as YardBlock[];
  const base = {
    blockCode: 'A',
    operational: true,
    supportedType: 'ALL',
    reeferPower: true,
    maxWeightKg: 30000,
  };
  const slots = [
    { ...base, id: 'valid', slotCode: 'A-01-02-1' },
    { ...base, id: 'occupied', occupiedByContainerId: 'another-visit' },
    { ...base, id: 'maintenance', operational: false },
    { ...base, id: 'closed', blockCode: 'C' },
    { ...base, id: 'same-location', slotCode: 'A-01-01-1' },
  ] as YardSlot[];
  assert.deepEqual(
    findMovementDestinations(slots, blocks, visit).map((slot) => slot.id),
    ['valid'],
  );
});

test('display type and manifest weight do not hide slots whose safety is checked by backend', () => {
  const visit = {
    currentLocation: 'A-01-01-1',
    containerType: '40HC',
    grossWeightKg: 31000,
  } as ContainerVisit;
  const blocks = [{ blockCode: 'A', operational: true }] as YardBlock[];
  const slots = [
    {
      id: 'dry',
      slotCode: 'A-01-02-1',
      blockCode: 'A',
      rowNo: 1,
      bayNo: 2,
      tierNo: 1,
      operational: true,
      supportedType: 'DRY',
      maxWeightKg: 30000,
      reeferPower: false,
    },
    // The next bay a 40ft container also takes; it has no bay after it, so it is no anchor itself.
    {
      id: 'dry-next-bay',
      slotCode: 'A-01-03-1',
      blockCode: 'A',
      rowNo: 1,
      bayNo: 3,
      tierNo: 1,
      operational: true,
      supportedType: 'DRY',
      maxWeightKg: 30000,
      reeferPower: false,
    },
  ] as YardSlot[];
  assert.deepEqual(
    findMovementDestinations(slots, blocks, visit).map((slot) => slot.id),
    ['dry'],
  );
});

test('FAIL and HOLD inspection outcomes need a nonblank note', () => {
  assert.ok(validateInspectionResult('FAIL', '   '));
  assert.ok(validateInspectionResult('HOLD', ''));
  assert.equal(validateInspectionResult('PASS', ''), undefined);
  assert.equal(validateInspectionResult('HOLD', 'Chờ giải tỏa hải quan'), undefined);
});

test('partner bay of the same container is a valid move destination; partner of another container is not', () => {
  const visit = {
    id: 'visit-40',
    currentLocation: 'A-01-01-1',
    containerType: '40GP',
    grossWeightKg: 20000,
  } as ContainerVisit;
  const blocks = [{ blockCode: 'A', operational: true }] as YardBlock[];
  const base = { blockCode: 'A', rowNo: 1, tierNo: 1, operational: true, reeferPower: false, maxWeightKg: 30000 };
  const slots = [
    // empty slot with a free next bay: valid
    { ...base, id: 'empty', slotCode: 'A-02-01-1', rowNo: 2, bayNo: 1 },
    { ...base, id: 'empty-next-bay', slotCode: 'A-02-02-1', rowNo: 2, bayNo: 2 },
    // the bay after self-partner, free, so self-partner can anchor the container
    { ...base, id: 'free-bay-3', slotCode: 'A-01-03-1', bayNo: 3 },
    // partner bay of SAME container: should be allowed (self-cover)
    {
      ...base,
      id: 'self-partner',
      slotCode: 'A-01-02-1',
      bayNo: 2,
      occupiedByContainerId: 'visit-40',
      coveredBy: { visitId: 'visit-40', containerNumber: 'MSCU4000000', anchorSlotId: 'anchor-id', anchorSlotCode: 'A-01-01-1', size: '40' as const },
    },
    // partner bay of DIFFERENT container: excluded
    {
      ...base,
      id: 'other-partner',
      slotCode: 'A-01-04-1',
      bayNo: 4,
      occupiedByContainerId: 'visit-other',
      coveredBy: { visitId: 'visit-other', containerNumber: 'OOLU9999999', anchorSlotId: 'other-anchor', anchorSlotCode: 'A-01-04-1', size: '40' as const },
    },
    // anchor of same container (currentLocation): excluded
    { ...base, id: 'self-anchor', slotCode: 'A-01-01-1', bayNo: 1, occupiedByContainerId: 'visit-40' },
  ] as YardSlot[];

  const destinations = findMovementDestinations(slots, blocks, visit).map((s) => s.id);
  assert.ok(destinations.includes('empty'), 'empty slot should be valid');
  assert.ok(destinations.includes('self-partner'), 'partner bay of same container should be valid');
  assert.ok(!destinations.includes('other-partner'), 'partner bay of other container should be excluded');
  assert.ok(!destinations.includes('self-anchor'), 'anchor slot (currentLocation) should be excluded');
});

test('a 40/45ft move only offers slots whose next bay on the same row and tier is free for it', () => {
  const blocks = [{ blockCode: 'A', operational: true }] as YardBlock[];
  const at = (id: string, rowNo: number, bayNo: number, extra: Partial<YardSlot> = {}) =>
    ({
      id,
      slotCode: `A-0${rowNo}-0${bayNo}-1`,
      blockCode: 'A',
      rowNo,
      bayNo,
      tierNo: 1,
      operational: true,
      reeferPower: false,
      maxWeightKg: 30000,
      ...extra,
    }) as YardSlot;
  const slots = [
    at('no-next-bay', 1, 3),
    at('next-taken', 2, 1),
    at('taken', 2, 2, { occupiedByContainerId: 'other-visit' }),
    at('next-closed', 3, 1),
    at('closed', 3, 2, { operational: false }),
    at('fits', 4, 1),
    at('last-bay', 4, 2),
    at('next-is-own', 5, 1),
    at('own', 5, 2, { occupiedByContainerId: 'v40' }),
  ];
  const visit = (containerType: ContainerVisit['containerType']) =>
    ({ id: 'v40', currentLocation: 'A-05-02-1', containerType, grossWeightKg: 20000 }) as ContainerVisit;

  assert.deepEqual(
    findMovementDestinations(slots, blocks, visit('40HC')).map((slot) => slot.id),
    ['fits', 'next-is-own'],
  );
  assert.deepEqual(
    findMovementDestinations(slots, blocks, visit('20GP')).map((slot) => slot.id),
    ['no-next-bay', 'next-taken', 'next-closed', 'fits', 'last-bay', 'next-is-own'],
  );
});

// The staff/time column follows the inspection: who asked for it and when, then when it started,
// then who recorded the result. It used to stay blank until the result was in.
test('the inspection staff and time follow its latest step', () => {
  const base = {
    id: 'i1', containerVisitId: 'v1', containerNumber: 'UXTU7712012', inspectionType: 'Hải quan' as const,
    requestedByName: 'Điều độ bãi', requestedAt: '2026-12-22T05:11:24Z',
  };
  assert.deepEqual(inspectionActivity({ ...base, status: 'PENDING' }), {
    by: 'Tạo bởi Điều độ bãi', label: 'Tạo lúc', at: '2026-12-22T05:11:24Z',
  });
  assert.deepEqual(inspectionActivity({ ...base, status: 'IN_PROGRESS', startedAt: '2026-12-22T05:11:30Z' }), {
    by: 'Tạo bởi Điều độ bãi', label: 'Bắt đầu', at: '2026-12-22T05:11:30Z',
  });
  assert.deepEqual(
    inspectionActivity({
      ...base, status: 'COMPLETED', startedAt: '2026-12-22T05:11:30Z',
      inspectorName: 'Kiểm viên', inspectedAt: '2026-12-22T06:00:00Z',
    }),
    { by: 'Kiểm viên', label: 'Hoàn tất', at: '2026-12-22T06:00:00Z' },
  );
  assert.deepEqual(inspectionActivity({ ...base, status: 'CANCELLED', requestedByName: undefined }), {
    by: undefined, label: 'Tạo lúc', at: '2026-12-22T05:11:24Z',
  });
});
