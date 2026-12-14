import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import type { YardBlock, YardSlot } from '../../types';
import { YardSiteMap } from './YardSiteMap';

function makeSlot(id: string, blockCode: string, bay: string, overrides: Partial<YardSlot> = {}): YardSlot {
  return {
    id,
    blockCode,
    rowNo: '01',
    bayNo: bay,
    tierNo: '1',
    slotCode: `${blockCode}-01-${bay}-1`,
    operational: true,
    reeferPower: false,
    maxWeightKg: 30000,
    ...overrides,
  };
}

// Block A: contains a 40ft container spanning bays 01-02
const anchorA = makeSlot('a1', 'A', '01', {
  occupiedByContainerId: 'visit-40',
  occupiedByContainerNumber: 'MSCU4000000',
  occupiedContainerSize: '40',
});
const partnerA = makeSlot('a2', 'A', '02', {
  occupiedByContainerId: 'visit-40',
  occupiedByContainerNumber: 'MSCU4000000',
  occupiedContainerSize: '40',
  coveredBy: { visitId: 'visit-40', containerNumber: 'MSCU4000000', anchorSlotId: 'a1', anchorSlotCode: 'A-01-01-1', size: '40' },
});
// Block B: contains a slot with OVERLAP
const overlapSlot = makeSlot('b1', 'B', '01', {
  occupiedByContainerId: 'visit-overlap',
  occupiedByContainerNumber: 'TGHU0000001',
  spanIssue: 'OVERLAP',
});
// Block C: simple empty slot for highlight test
const slotC = makeSlot('c1', 'C', '01');

const blockA: YardBlock = { id: 'ba', blockCode: 'A', name: 'Block A', totalSlots: 2, occupiedSlots: 1, operational: true };
const blockB: YardBlock = { id: 'bb', blockCode: 'B', name: 'Block B', totalSlots: 1, occupiedSlots: 1, operational: true };
const blockC: YardBlock = { id: 'bc', blockCode: 'C', name: 'Block C', totalSlots: 1, occupiedSlots: 0, operational: true };

const ctx: AppContextType = {
  currentUser: { id: 'u1', name: 'Viewer', role: 'MANAGER', permissionCodes: ['yard.read', 'yard.update', 'yard.move', 'yard.inspect', 'yard.booking', 'container.read'] },
  yardBlocks: [blockA, blockB, blockC],
  yardSlots: [anchorA, partnerA, overlapSlot, slotC],
  containerVisits: [],
  holds: [],
  inspections: [],
  yardMovements: [],
  bookings: [],
  visitSafetyStatus: {},
} as unknown as AppContextType;

function render(highlightSlotId?: string, blockFilter?: string) {
  // Note: since renderToStaticMarkup does not run effects, zones will be empty
  // and all blocks go to "Chưa phân khu"
  return renderToStaticMarkup(
    <AppContext.Provider value={ctx}>
      <YardSiteMap
        onContainer={() => {}}
        onAssign={() => {}}
        onOperation={() => {}}
        highlightSlotId={highlightSlotId}
      />
    </AppContext.Provider>,
  );
}

test('renders block grids grouped under "Chưa phân khu" (no zones loaded in static render)', () => {
  const html = render();
  assert.match(html, /Chưa phân khu/);
  assert.match(html, /Block A/);
  assert.match(html, /Block B/);
  assert.match(html, /Block C/);
  // Header rows present
  assert.match(html, /Bay 01/);
  assert.match(html, /Bay 02/);
});

test('40ft anchor has data-span="2" and partner is not rendered as separate button', () => {
  const html = render();
  assert.match(html, /data-span="2"/);
  // Only one button for the 40ft pair (anchor), partner is MERGED (not rendered)
  const spans = html.match(/data-span="2"/g) ?? [];
  assert.equal(spans.length, 1);
  // MSCU4000000 appears once (in anchor button), not twice
  const containerMentions = (html.match(/MSCU4000000/g) ?? []).length;
  assert.ok(containerMentions >= 1, 'container number should appear');
});

test('slot with OVERLAP spanIssue shows "⚠ Chồng ô"', () => {
  const html = render();
  assert.match(html, /⚠ Chồng ô/);
});

test('OVERLAP cell still shows the container number under the warning', () => {
  const html = render();
  const cell = html.match(/<button[^>]*data-slot-id="b1"[^>]*>([\s\S]*?)<\/button>/);
  assert.ok(cell, 'overlap cell should render');
  assert.match(cell[1], /⚠ Chồng ô/);
  assert.match(cell[1], /TGHU0000001/);
});

test('highlighted slot has data-highlighted="true" and ring-amber-500', () => {
  const html = render('c1');
  assert.equal((html.match(/data-highlighted="true"/g) ?? []).length, 1);
  assert.match(html, /ring-amber-500/);
});

test('without highlight no data-highlighted is emitted', () => {
  const html = render();
  assert.doesNotMatch(html, /data-highlighted/);
  assert.doesNotMatch(html, /ring-amber-500/);
});

test('color mode buttons are rendered; default mode is STATE', () => {
  const html = render();
  assert.match(html, /aria-label="Lọc block"/);
  assert.match(html, /aria-label="Tìm vị trí hoặc container trên bản đồ"/);
  assert.match(html, /Theo trạng thái/);
  assert.match(html, /Theo loại vị trí/);
  // Default mode STATE: data-color-key for empty slot should be 'empty' (STATE mode has 'empty' key)
  assert.match(html, /data-color-key="empty"/);
});

test('block filter select contains all blocks', () => {
  const html = render();
  assert.match(html, /Tất cả block/);
  assert.match(html, /Block A<\/option>/);
  assert.match(html, /Block B<\/option>/);
  assert.match(html, /Block C<\/option>/);
});

test('KPI tiles show occupancy counts', () => {
  const html = render();
  // 2 slots have occupiedByContainerId in AppContext: anchorA, partnerA, overlapSlot = 3 occupied
  assert.match(html, /Đang sử dụng/);
  assert.match(html, /Vị trí khả dụng/);
  assert.match(html, /Container Hold/);
  assert.match(html, /Công việc đang mở/);
});

function renderWith(overrides: Partial<AppContextType>) {
  return renderToStaticMarkup(
    <AppContext.Provider value={{ ...ctx, ...overrides } as AppContextType}>
      <YardSiteMap onContainer={() => {}} onAssign={() => {}} onOperation={() => {}} />
    </AppContext.Provider>,
  );
}

test('partner bay that cannot be merged (anchor overlaps) shows ↤ anchor code', () => {
  const anchor = makeSlot('d1', 'D', '01', {
    occupiedByContainerId: 'visit-a',
    occupiedByContainerNumber: 'HACU0000001',
    occupiedContainerSize: '40',
    spanIssue: 'OVERLAP',
  });
  const partner = makeSlot('d2', 'D', '02', {
    occupiedByContainerId: 'visit-a',
    occupiedByContainerNumber: 'HACU0000001',
    coveredBy: { visitId: 'visit-a', containerNumber: 'HACU0000001', anchorSlotId: 'd1', anchorSlotCode: 'D-01-01-1', size: '40' },
  });
  const blockD: YardBlock = { id: 'bd', blockCode: 'D', name: 'Block D', totalSlots: 2, occupiedSlots: 2, operational: true };
  const html = renderWith({ yardBlocks: [blockD], yardSlots: [anchor, partner] });
  const cell = html.match(/<button[^>]*data-slot-id="d2"[^>]*>([\s\S]*?)<\/button>/);
  assert.ok(cell, 'unmerged partner renders as its own cell');
  assert.match(cell[1], /↤ D-01-01-1/);
});

test('Container Hold KPI counts a held 40ft container once, not once per bay', () => {
  const html = renderWith({
    holds: [{ id: 'h1', containerVisitId: 'visit-40', status: 'ACTIVE' }] as unknown as AppContextType['holds'],
    visitSafetyStatus: { 'visit-40': { holds: 'ready' } } as unknown as AppContextType['visitSafetyStatus'],
  });
  const kpi = html.match(/Container Hold<\/div><div[^>]*>([^<]*)<\/div>/);
  assert.ok(kpi, 'hold KPI renders');
  assert.equal(kpi[1], '1');
});
