// apps/web/src/components/data-table/DenseTable.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DenseTable, type Column, type DenseTableProps } from './DenseTable';

interface Row {
  id: string;
  plate: string;
  status: string;
}

const COLUMNS: Column<Row>[] = [
  {
    key: 'plate',
    header: 'Biển số',
    render: (row) => row.plate,
    sortKey: 'vehiclePlate',
    filter: { kind: 'text', placeholder: '51C-…' },
  },
  {
    key: 'status',
    header: 'Trạng thái',
    render: (row) => row.status,
    filter: { kind: 'select', options: [{ value: 'ARRIVED', label: 'Đã đến' }] },
  },
  { key: 'visitCode', header: 'Mã chuyến', render: (row) => row.id, sortKey: 'visitCode' },
];

const ROW: Row = { id: 'TV-001', plate: '51C-12345', status: 'ARRIVED' };

function render(props: Partial<DenseTableProps<Row>> = {}) {
  return renderToStaticMarkup(
    <DenseTable
      caption="Danh sách chuyến xe"
      columns={COLUMNS}
      rows={[]}
      rowKey={(row) => row.id}
      sortBy="visitCode"
      sortOrder="asc"
      onSort={() => {}}
      filters={{}}
      onFilterChange={() => {}}
      loading={false}
      error={null}
      onRetry={() => {}}
      emptyText="Chưa có chuyến xe."
      {...props}
    />,
  );
}

test('marks the sorted column and offers sorting on sortable headers', () => {
  const html = render({ rows: [ROW] });
  assert.match(html, /<caption class="sr-only">Danh sách chuyến xe<\/caption>/);
  assert.match(html, /aria-sort="ascending"[^>]*><button[^>]*>Mã chuyến<span aria-hidden="true">▲<\/span>/);
  assert.match(html, /aria-sort="none"[^>]*><button[^>]*>Biển số<span aria-hidden="true">↕<\/span>/);
  assert.match(html, /<th scope="col" class="[^"]*">Trạng thái<\/th>/);
});

test('renders a filter row with text and select filters', () => {
  const html = render({ filters: { plate: '51C' } });
  assert.match(html, /aria-label="Lọc Biển số"/);
  assert.match(html, /value="51C"/);
  assert.match(html, /maxlength="50"/i);
  assert.match(html, /aria-label="Lọc Trạng thái"/);
  assert.match(html, /<option value=""[^>]*>Tất cả<\/option><option value="ARRIVED"[^>]*>Đã đến<\/option>/);
});

test('tints rows by tone and renders their cells', () => {
  const html = render({ rows: [ROW], rowTone: () => 'waiting' });
  assert.match(html, /<tr class="bg-amber-50[^"]*">/);
  assert.ok(html.includes('51C-12345'));
});

test('shows eight hidden skeleton rows while the first page loads', () => {
  const html = render({ loading: true });
  assert.equal((html.match(/<tr aria-hidden="true" data-skeleton-row="true">/g) ?? []).length, 8);
  assert.ok(!html.includes('Chưa có chuyến xe.'));
});

test('keeps existing rows and sets aria-busy while reloading', () => {
  const html = render({ rows: [ROW], loading: true });
  assert.equal((html.match(/<tr aria-hidden="true" data-skeleton-row="true">/g) ?? []).length, 0);
  assert.ok(html.includes('51C-12345'));
  assert.match(html, /aria-busy="true"/);
});

test('offers a retry only for failed loads', () => {
  const failed = render({ error: { kind: 'failed', message: 'Không tải được dữ liệu.' } });
  assert.match(failed, /role="alert"/);
  assert.ok(failed.includes('Không tải được dữ liệu.'));
  assert.ok(failed.includes('Thử lại'));
  const forbidden = render({ error: { kind: 'forbidden', message: 'Bạn không có quyền xem mục này.' } });
  assert.ok(forbidden.includes('Bạn không có quyền xem mục này.'));
  assert.ok(!forbidden.includes('Thử lại'));
});

test('offers to clear filters only when filtering empties the table', () => {
  const filtered = render({ filters: { plate: 'XYZ' }, onClearFilters: () => {} });
  assert.ok(filtered.includes('Chưa có chuyến xe.'));
  assert.ok(filtered.includes('Xoá bộ lọc'));
  assert.ok(!render({ onClearFilters: () => {} }).includes('Xoá bộ lọc'));
});

test('keeps three actions inline and moves the rest under ⋯', () => {
  const html = render({
    rows: [ROW],
    rowActions: () =>
      ['Chi tiết', 'Xác nhận đến', 'Nhập cổng', 'Huỷ chuyến'].map((label) => ({ key: label, label, onSelect: () => {} })),
  });
  assert.match(html, /<th scope="col"[^>]*>Thao tác<\/th>/);
  const [inline, overflow = ''] = html.split('aria-label="Thao tác khác"');
  for (const label of ['Chi tiết', 'Xác nhận đến', 'Nhập cổng']) assert.ok(inline.includes(`>${label}</button>`));
  assert.ok(!inline.includes('Huỷ chuyến'));
  assert.ok(overflow.includes('>Huỷ chuyến</button>'));
});
