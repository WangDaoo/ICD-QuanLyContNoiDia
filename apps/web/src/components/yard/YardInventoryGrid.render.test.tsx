import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { YardInventoryRow } from '../../types';
import { YardInventoryGridView, type YardInventoryGridViewProps } from './YardInventoryGrid';
import type { YardInventoryLoadState } from './useYardInventory';
import { DEFAULT_INVENTORY_FILTERS } from './yard-inventory-model';
import { inventoryRow, inventorySummary } from './yard-inventory.fixtures';

const rows: YardInventoryRow[] = [
  inventoryRow({
    visitId: 'v-hold',
    containerNumber: 'TGHU1111111',
    rowStatus: 'HOLD',
    holds: [{ id: 'h1', source: 'OPERATIONAL', holdType: 'CUSTOMS', reason: null }],
  }),
  inventoryRow({ visitId: 'v-ready', containerNumber: 'MSCU2222222', isOverstay: false, dwellDays: 2 }),
  inventoryRow({
    visitId: 'v-await',
    containerNumber: 'OOLU3333333',
    rowStatus: 'AWAITING_SLOT',
    location: null,
    isOverstay: false,
    dwellDays: 0,
  }),
];

function ready(items: YardInventoryRow[] = rows): YardInventoryLoadState {
  return {
    status: 'ready',
    refreshing: false,
    data: {
      items,
      meta: { page: 1, pageSize: 50, total: items.length, totalPages: items.length ? 1 : 0 },
      summary: inventorySummary,
    },
  };
}

const noop = () => {};

function render(overrides: Partial<YardInventoryGridViewProps> = {}) {
  const props: YardInventoryGridViewProps = {
    state: ready(),
    filters: DEFAULT_INVENTORY_FILTERS,
    searchInput: '',
    blocks: [{ id: 'a', blockCode: 'A' }],
    zones: [{ id: 'z1', name: 'Khu nhập', code: 'IMP' }],
    permissions: { move: true, inspect: true, assign: true },
    onSearchInput: noop,
    onFilter: noop,
    onSort: noop,
    onClear: noop,
    onRefresh: noop,
    onOpenContainer: noop,
    onMove: noop,
    onInspect: noop,
    onAssign: noop,
    onShowOnMap: noop,
    ...overrides,
  };
  return renderToStaticMarkup(<YardInventoryGridView {...props} />);
}

test('shows KPI tiles, filter controls and the sortable column headers', () => {
  const html = render();
  for (const label of ['Đang trong bãi', 'Lấp đầy', 'Đang Hold', 'Quá hạn lưu', 'Chờ xếp vị trí', 'Việc đang chờ']) {
    assert.match(html, new RegExp(label));
  }
  assert.match(html, />10%</);
  assert.match(html, />2\/20 vị trí</);
  assert.match(html, /aria-label="Tìm số container"/);
  assert.match(html, /aria-label="Lọc theo block"/);
  assert.match(html, />Block A</);
  assert.match(html, />IMP · Khu nhập</);
  assert.match(html, /role="group" aria-label="Lọc trạng thái"/);
  for (const column of ['Container', 'Vị trí', 'Ngày vào', 'Lưu bãi', 'Cờ \/ việc chờ', 'Thao tác']) {
    assert.match(html, new RegExp(column));
  }
  assert.match(html, /aria-sort="descending"/);
  assert.equal((html.match(/aria-sort="none"/g) ?? []).length, 2);
});

test('colours each row by status and shows location, date, dwell and flags', () => {
  const html = render();
  assert.match(html, /<tr[^>]*data-visit-id="v-hold"[^>]*class="[^"]*bg-red-50\/60/);
  assert.match(html, /data-row-status="HOLD"/);
  assert.match(html, /border-l-red-600/);
  assert.match(html, /border-l-green-600/);
  assert.match(html, /border-l-slate-400/);
  assert.match(html, />A-01-03-2</);
  assert.match(html, />01\/12\/2026 10:00</);
  assert.match(html, />9 ngày</);
  assert.match(html, />Quá hạn</);
  assert.match(html, />Hold hải quan</);
  assert.match(html, />20&#x27; DRY · F · MSCU</);
});

test('a row without a location offers placement instead of move and map', () => {
  const html = render();
  assert.match(html, />Chưa xếp</);
  assert.match(html, /aria-label="Xếp vị trí OOLU3333333"/);
  assert.doesNotMatch(html, /aria-label="Di chuyển OOLU3333333"/);
  assert.doesNotMatch(html, /aria-label="Xem sơ đồ OOLU3333333"/);
  assert.match(html, /aria-label="Di chuyển TGHU1111111"/);
  assert.match(html, /aria-label="Xem sơ đồ TGHU1111111"/);
  assert.doesNotMatch(html, /aria-label="Xếp vị trí TGHU1111111"/);
});

test('actions follow the user permissions; map view stays available to readers', () => {
  const html = render({ permissions: { move: false, inspect: false, assign: false } });
  assert.doesNotMatch(html, /aria-label="Di chuyển /);
  assert.doesNotMatch(html, /aria-label="Kiểm định /);
  assert.doesNotMatch(html, /aria-label="Xếp vị trí /);
  assert.doesNotMatch(html, />Xếp vị trí thủ công</);
  assert.match(html, /aria-label="Xem sơ đồ TGHU1111111"/);
  assert.match(render(), />Xếp vị trí thủ công</);
});

test('loading shows skeleton rows and an error shows a retry button', () => {
  const loading = render({ state: { status: 'loading' } });
  assert.equal((loading.match(/data-skeleton-row="true"/g) ?? []).length, 8);
  assert.match(loading, /Đang trong bãi<\/span><span class="block text-2xl font-bold text-slate-900">—/);
  const failed = render({ state: { status: 'error', message: 'Không tải được danh sách tồn bãi.' } });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Không tải được danh sách tồn bãi\./);
  assert.match(failed, />Thử lại</);
});

test('an empty yard and an empty filter result read differently', () => {
  const empty = render({ state: ready([]) });
  assert.match(empty, />Bãi đang trống</);
  assert.doesNotMatch(empty, /Xoá bộ lọc/);
  assert.match(empty, />0–0 \/ 0 container</);
  const filtered = render({ state: ready([]), filters: { ...DEFAULT_INVENTORY_FILTERS, status: 'HOLD' } });
  assert.match(filtered, />Không có container khớp bộ lọc</);
  assert.match(filtered, />Xoá bộ lọc</);
});

test('footer shows the row range, page count and a legend for the row colours', () => {
  const html = render();
  assert.match(html, />1–3 \/ 3 container</);
  assert.match(html, />Trang 1 \/ 1</);
  assert.match(html, /aria-label="Trang trước" disabled=""/);
  assert.match(html, /aria-label="Trang sau" disabled=""/);
  assert.match(html, /<ul aria-label="Chú giải"/);
  for (const label of ['Hold', 'Cần chú ý', 'Sẵn sàng', 'Chờ xếp vị trí']) {
    assert.match(html, new RegExp(`<\/span>${label}<\/li>`));
  }
});

test('pressed filter chips and KPI tiles reflect the active filters', () => {
  const html = render({ filters: { ...DEFAULT_INVENTORY_FILTERS, status: 'HOLD', overstay: true } });
  assert.match(html, /aria-pressed="true"[^>]*><span class="block text-xs text-slate-500">Đang Hold</);
  assert.match(html, /aria-pressed="true"[^>]*><span class="block text-xs text-slate-500">Quá hạn lưu</);
  assert.match(html, /aria-pressed="false"[^>]*>Tất cả</);
});
