import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_INVENTORY_FILTERS,
  INVENTORY_STATUS_ORDER,
  INVENTORY_STATUS_STYLE,
  applyInventoryFilter,
  buildInventoryQuery,
  clearInventoryFilters,
  describeInventoryContainer,
  formatInventoryDate,
  formatInventoryLocation,
  hasActiveInventoryFilter,
  inventoryPageRange,
  inventoryRowFlags,
  nextInventorySort,
} from './yard-inventory-model';
import { inventoryLocation, inventoryRow } from './yard-inventory.fixtures';

test('every row status has a label, a row tint, a left accent and a legend swatch', () => {
  assert.deepEqual([...INVENTORY_STATUS_ORDER], ['HOLD', 'ATTENTION', 'READY', 'AWAITING_SLOT']);
  assert.equal(INVENTORY_STATUS_STYLE.HOLD.rowClass, 'bg-red-50/60');
  assert.equal(INVENTORY_STATUS_STYLE.HOLD.accentClass, 'border-l-red-600');
  assert.equal(INVENTORY_STATUS_STYLE.ATTENTION.accentClass, 'border-l-yellow-500');
  assert.equal(INVENTORY_STATUS_STYLE.READY.rowClass, '');
  assert.equal(INVENTORY_STATUS_STYLE.READY.accentClass, 'border-l-green-600');
  assert.equal(INVENTORY_STATUS_STYLE.AWAITING_SLOT.label, 'Chờ xếp vị trí');
  for (const status of INVENTORY_STATUS_ORDER) {
    const style = INVENTORY_STATUS_STYLE[status];
    assert.ok(style.label && style.accentClass && style.badgeClass && style.swatchClass, status);
  }
});

test('formatInventoryLocation prefers slotCode, then block-row-bay-tier, else "Chưa xếp"', () => {
  assert.equal(formatInventoryLocation(inventoryLocation), 'A-01-03-2');
  assert.equal(formatInventoryLocation({ ...inventoryLocation, slotCode: null }), 'A-01-03-2');
  assert.equal(
    formatInventoryLocation({ ...inventoryLocation, slotCode: null, blockCode: 'B', tierNo: '4' }),
    'B-01-03-4',
  );
  assert.equal(formatInventoryLocation(null), 'Chưa xếp');
});

test('formatInventoryDate prints Vietnam local time and tolerates missing or bad values', () => {
  assert.equal(formatInventoryDate('2026-12-01T03:00:00.000Z'), '01/12/2026 10:00');
  assert.equal(formatInventoryDate('2026-12-31T17:30:00.000Z'), '01/01/2027 00:30');
  assert.equal(formatInventoryDate(null), '—');
  assert.equal(formatInventoryDate('not-a-date'), '—');
});

test('describeInventoryContainer gives size, type, full/empty and line in one line', () => {
  assert.equal(describeInventoryContainer(inventoryRow()), "20' DRY · F · MSCU");
  assert.equal(
    describeInventoryContainer(
      inventoryRow({ size: 'SIZE_40', type: 'REEFER', fullEmptyStatus: 'EMPTY', shippingLine: null }),
    ),
    "40' REEFER · E · —",
  );
});

test('buildInventoryQuery always sends paging and sorting, and only the filters that are set', () => {
  assert.deepEqual(buildInventoryQuery(DEFAULT_INVENTORY_FILTERS), {
    page: 1,
    pageSize: 50,
    sortBy: 'dwellDays',
    sortOrder: 'desc',
  });
  assert.deepEqual(
    buildInventoryQuery({
      ...DEFAULT_INVENTORY_FILTERS,
      search: '  MSCU12 ',
      blockCode: 'A',
      zoneId: 'z1',
      status: 'HOLD',
      overstay: true,
      sortBy: 'location',
      sortOrder: 'asc',
      page: 3,
      pageSize: 25,
    }),
    {
      page: 3,
      pageSize: 25,
      sortBy: 'location',
      sortOrder: 'asc',
      search: 'MSCU12',
      blockCode: 'A',
      zoneId: 'z1',
      status: 'HOLD',
      overstay: true,
    },
  );
});

test('changing a filter returns to page 1 unless the patch is a page change', () => {
  const onPage3 = { ...DEFAULT_INVENTORY_FILTERS, page: 3 };
  assert.equal(applyInventoryFilter(onPage3, { status: 'HOLD' }).page, 1);
  assert.equal(applyInventoryFilter(onPage3, { pageSize: 100 }).page, 1);
  assert.equal(applyInventoryFilter(onPage3, { page: 4 }).page, 4);
  assert.equal(applyInventoryFilter(onPage3, { status: 'HOLD' }).status, 'HOLD');
});

test('sorting toggles the same column and picks a natural first order for a new column', () => {
  const desc = nextInventorySort({ ...DEFAULT_INVENTORY_FILTERS, page: 2 }, 'dwellDays');
  assert.equal(desc.sortOrder, 'asc');
  assert.equal(desc.page, 1);
  const byLocation = nextInventorySort(DEFAULT_INVENTORY_FILTERS, 'location');
  assert.equal(byLocation.sortBy, 'location');
  assert.equal(byLocation.sortOrder, 'asc');
  const backToDwell = nextInventorySort(byLocation, 'dwellDays');
  assert.equal(backToDwell.sortOrder, 'desc');
});

test('clearing filters keeps sort and page size; active-filter check ignores them', () => {
  const busy = {
    ...DEFAULT_INVENTORY_FILTERS,
    search: 'MSCU',
    status: 'HOLD' as const,
    overstay: true,
    sortBy: 'location' as const,
    sortOrder: 'asc' as const,
    pageSize: 100,
    page: 4,
  };
  assert.equal(hasActiveInventoryFilter(busy), true);
  const cleared = clearInventoryFilters(busy);
  assert.deepEqual(cleared, {
    ...DEFAULT_INVENTORY_FILTERS,
    sortBy: 'location',
    sortOrder: 'asc',
    pageSize: 100,
  });
  assert.equal(hasActiveInventoryFilter(cleared), false);
  assert.equal(hasActiveInventoryFilter({ ...DEFAULT_INVENTORY_FILTERS, search: '   ' }), false);
});

test('inventoryPageRange reports the visible row numbers', () => {
  assert.deepEqual(inventoryPageRange(1, 50, 0), { from: 0, to: 0 });
  assert.deepEqual(inventoryPageRange(2, 25, 60), { from: 26, to: 50 });
  assert.deepEqual(inventoryPageRange(2, 50, 60), { from: 51, to: 60 });
});

test('inventoryRowFlags lists holds first, then trouble, work in progress and queue info', () => {
  const flags = inventoryRowFlags(
    inventoryRow({
      holds: [
        { id: 'h1', source: 'OPERATIONAL', holdType: 'CUSTOMS', reason: null },
        { id: 'i1', source: 'INSPECTION', holdType: 'INSPECTION', reason: null },
      ],
      hasOpenTroubleCase: true,
      openInspection: { id: 'i1', status: 'IN_PROGRESS' },
      repairStatus: 'PENDING',
      pendingMovement: { id: 'm1', status: 'PENDING', toSlotCode: 'B-01-01-1' },
      priorityFlag: true,
      pendingWorkCount: 2,
    }),
  );
  assert.deepEqual(
    flags.map((flag) => [flag.label, flag.tone]),
    [
      ['Hold hải quan', 'red'],
      ['Hold kiểm định', 'red'],
      ['Sự cố', 'red'],
      ['Đang kiểm định', 'amber'],
      ['Đang sửa chữa', 'amber'],
      ['Chờ di chuyển → B-01-01-1', 'blue'],
      ['Ưu tiên', 'slate'],
      ['2 việc chờ', 'slate'],
    ],
  );
  assert.equal(new Set(flags.map((flag) => flag.key)).size, flags.length);
});

test('inventoryRowFlags skips finished repairs and handles a move without a target', () => {
  const flags = inventoryRowFlags(
    inventoryRow({
      repairStatus: 'COMPLETED',
      pendingMovement: { id: 'm1', status: 'IN_PROGRESS', toSlotCode: null },
    }),
  );
  assert.deepEqual(
    flags.map((flag) => flag.label),
    ['Chờ di chuyển'],
  );
  assert.deepEqual(inventoryRowFlags(inventoryRow()), []);
});

test('inventoryRowFlags skips finished repairs (alias test 10)', () => {
  assert.deepEqual(inventoryRowFlags(inventoryRow({ repairStatus: 'CANCELLED' })), []);
  assert.deepEqual(inventoryRowFlags(inventoryRow({ repairStatus: 'COMPLETED' })), []);
});

test('inventoryPageRange edge: page 1, partial fill', () => {
  assert.deepEqual(inventoryPageRange(1, 50, 30), { from: 1, to: 30 });
  assert.deepEqual(inventoryPageRange(1, 50, 50), { from: 1, to: 50 });
});
