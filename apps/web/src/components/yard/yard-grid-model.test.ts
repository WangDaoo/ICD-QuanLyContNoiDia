import assert from 'node:assert/strict';
import test from 'node:test';
import type { YardBlock, YardSlot } from '../../types';
import { buildBlockGrid, groupBlocksByZone } from './yard-grid-model';

function slot(id: string, row: string, bay: string, tier: string, overrides: Partial<YardSlot> = {}): YardSlot {
  return {
    id,
    blockCode: 'A',
    rowNo: row,
    bayNo: bay,
    tierNo: tier,
    slotCode: `A-${row}-${bay}-${tier}`,
    operational: true,
    reeferPower: false,
    maxWeightKg: 30000,
    ...overrides,
  };
}

// --- buildBlockGrid ---

test('bays are sorted numerically ascending, rows ascending, tiers descending', () => {
  const slots = [
    slot('s1', '01', '03', '2'),
    slot('s2', '01', '01', '1'),
    slot('s3', '01', '02', '2'),
  ];
  const grid = buildBlockGrid(slots);
  assert.deepEqual(grid.bays, ['01', '02', '03']);
  assert.equal(grid.rows.length, 1);
  assert.equal(grid.rows[0].rowNo, '01');
  // tiers descending: tier 2 first, tier 1 second
  assert.deepEqual(grid.rows[0].tiers.map((t) => t.tierNo), ['2', '1']);
});

test('a 40ft anchor with valid partner merges to colSpan 2 and inserts MERGED', () => {
  const anchor = slot('anchor', '01', '01', '1', {
    occupiedByContainerId: 'v40',
    occupiedContainerSize: '40',
  });
  const partner = slot('partner', '01', '02', '1', {
    occupiedByContainerId: 'v40',
    occupiedContainerSize: '40',
    coveredBy: { visitId: 'v40', containerNumber: 'MSCU4000000', anchorSlotId: 'anchor', anchorSlotCode: 'A-01-01-1', size: '40' },
  });
  const grid = buildBlockGrid([anchor, partner]);
  const cells = grid.rows[0].tiers[0].cells;
  assert.equal(cells.length, 2);
  assert.equal(cells[0].kind, 'SLOT');
  if (cells[0].kind === 'SLOT') {
    assert.equal(cells[0].slot.id, 'anchor');
    assert.equal(cells[0].colSpan, 2);
  }
  assert.equal(cells[1].kind, 'MERGED');
});

test('45ft anchor also merges', () => {
  const anchor = slot('a45', '01', '01', '1', { occupiedByContainerId: 'v45', occupiedContainerSize: '45' });
  const partner = slot('p45', '01', '02', '1', {
    occupiedByContainerId: 'v45',
    coveredBy: { visitId: 'v45', containerNumber: 'MSCU4500000', anchorSlotId: 'a45', anchorSlotCode: 'A-01-01-1', size: '45' },
  });
  const grid = buildBlockGrid([anchor, partner]);
  const cells = grid.rows[0].tiers[0].cells;
  assert.equal(cells[0].kind, 'SLOT');
  if (cells[0].kind === 'SLOT') assert.equal(cells[0].colSpan, 2);
  assert.equal(cells[1].kind, 'MERGED');
});

test('no merge when anchor has OVERLAP spanIssue', () => {
  const anchor = slot('a', '01', '01', '1', {
    occupiedByContainerId: 'v40',
    occupiedContainerSize: '40',
    spanIssue: 'OVERLAP',
  });
  const partner = slot('p', '01', '02', '1', {
    occupiedByContainerId: 'v40',
    coveredBy: { visitId: 'v40', containerNumber: 'MSCU4000000', anchorSlotId: 'a', anchorSlotCode: 'A-01-01-1', size: '40' },
  });
  const grid = buildBlockGrid([anchor, partner]);
  const cells = grid.rows[0].tiers[0].cells;
  assert.equal(cells.length, 2);
  assert.equal(cells[0].kind, 'SLOT');
  if (cells[0].kind === 'SLOT') assert.equal(cells[0].colSpan, 1);
  assert.equal(cells[1].kind, 'SLOT');
});

test('no merge when next bay partner has different anchorSlotId', () => {
  const anchor = slot('a', '01', '01', '1', { occupiedByContainerId: 'v40', occupiedContainerSize: '40' });
  const wrongPartner = slot('wp', '01', '02', '1', {
    coveredBy: { visitId: 'other', containerNumber: 'OOLU9999999', anchorSlotId: 'other-id', anchorSlotCode: 'X-01-01-1', size: '40' },
  });
  const grid = buildBlockGrid([anchor, wrongPartner]);
  const cells = grid.rows[0].tiers[0].cells;
  assert.equal(cells[0].kind, 'SLOT');
  if (cells[0].kind === 'SLOT') assert.equal(cells[0].colSpan, 1);
  assert.equal(cells[1].kind, 'SLOT');
  if (cells[1].kind === 'SLOT') assert.equal(cells[1].colSpan, 1);
});

test('missing bay produces a MISSING cell with the bayNo', () => {
  const slots = [slot('s1', '01', '01', '1'), slot('s3', '01', '03', '1')];
  const grid = buildBlockGrid(slots);
  const cells = grid.rows[0].tiers[0].cells;
  assert.equal(cells.length, 3);
  assert.equal(cells[0].kind, 'SLOT');
  assert.equal(cells[1].kind, 'MISSING');
  if (cells[1].kind === 'MISSING') assert.equal(cells[1].bayNo, '02');
  assert.equal(cells[2].kind, 'SLOT');
});

test('duplicate coords: first by slotCode wins', () => {
  const s1 = slot('id1', '01', '01', '1', { slotCode: 'A-01-01-1' });
  const s2 = slot('id2', '01', '01', '1', { slotCode: 'A-01-01-1-dup' });
  const grid = buildBlockGrid([s2, s1]);
  const cells = grid.rows[0].tiers[0].cells;
  assert.equal(cells.length, 1);
  if (cells[0].kind === 'SLOT') assert.equal(cells[0].slot.id, 'id1');
});

// --- groupBlocksByZone ---

function block(id: string, blockCode: string, zoneId?: string): YardBlock {
  return { id, blockCode, name: `Block ${blockCode}`, totalSlots: 0, occupiedSlots: 0, operational: true, zoneId };
}

test('blocks with known zoneId are grouped under their zone, others go to Chưa phân khu at end', () => {
  const blocks = [block('b1', 'A', 'z1'), block('b2', 'B'), block('b3', 'C', 'z2'), block('b4', 'D', 'z1')];
  const zones = [{ id: 'z1', name: 'Khu nhập', colorHex: '#FF0000' }, { id: 'z2', name: 'Khu xuất', colorHex: null }];
  const groups = groupBlocksByZone(blocks, zones);
  // Named zones sorted by name: 'Khu nhập' < 'Khu xuất' (alphabetical)
  assert.equal(groups.length, 3);
  assert.equal(groups[0].name, 'Khu nhập');
  assert.equal(groups[0].zoneId, 'z1');
  assert.equal(groups[0].colorHex, '#FF0000');
  assert.deepEqual(groups[0].blocks.map((b) => b.blockCode), ['A', 'D']);
  assert.equal(groups[1].name, 'Khu xuất');
  assert.equal(groups[2].zoneId, null);
  assert.equal(groups[2].name, 'Chưa phân khu');
  assert.deepEqual(groups[2].blocks.map((b) => b.blockCode), ['B']);
});

test('block with zoneId not in zone list goes to Chưa phân khu', () => {
  const blocks = [block('b1', 'A', 'unknown-zone')];
  const groups = groupBlocksByZone(blocks, []);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].zoneId, null);
  assert.equal(groups[0].name, 'Chưa phân khu');
});

test('empty zones: all blocks go to Chưa phân khu', () => {
  const blocks = [block('b1', 'A'), block('b2', 'B')];
  const groups = groupBlocksByZone(blocks, []);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].blocks.length, 2);
});

test('no Chưa phân khu group when all blocks have matching zoneId', () => {
  const blocks = [block('b1', 'A', 'z1')];
  const zones = [{ id: 'z1', name: 'Khu A', colorHex: null }];
  const groups = groupBlocksByZone(blocks, zones);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, 'Khu A');
  assert.ok(!groups.some((g) => g.name === 'Chưa phân khu'));
});
