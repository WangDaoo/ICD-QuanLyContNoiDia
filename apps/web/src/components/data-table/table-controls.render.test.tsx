// apps/web/src/components/data-table/table-controls.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StatusTabs } from './StatusTabs';
import { TablePager } from './TablePager';

const OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'ARRIVED', label: 'Đã đến' },
];

test('status tabs show counts and mark the selected tab', () => {
  const html = renderToStaticMarkup(
    <StatusTabs
      label="Trạng thái chuyến xe"
      options={OPTIONS}
      value="ARRIVED"
      counts={{ ALL: 7, ARRIVED: 3 }}
      onChange={() => {}}
    />,
  );
  assert.match(html, /role="group" aria-label="Trạng thái chuyến xe"/);
  assert.match(html, /aria-pressed="false"[^>]*>Tất cả<span[^>]*>7<\/span>/);
  assert.match(html, /aria-pressed="true"[^>]*>Đã đến<span[^>]*>3<\/span>/);
});

test('status tabs hide counts until they are known', () => {
  const html = renderToStaticMarkup(
    <StatusTabs label="Trạng thái" options={OPTIONS} value="" counts={null} onChange={() => {}} />,
  );
  assert.doesNotMatch(html, /<span/);
  assert.match(html, /aria-pressed="true"[^>]*>Tất cả</);
});

test('the pager shows the visible range and the page position', () => {
  const html = renderToStaticMarkup(
    <TablePager page={2} pageSize={20} total={45} onPageChange={() => {}} onPageSizeChange={() => {}} />,
  );
  assert.ok(html.includes('21–40 / 45 dòng'));
  assert.ok(html.includes('Trang 2/3'));
  assert.match(html, /<option value="20" selected="">20<\/option>/);
  assert.doesNotMatch(html, /disabled=""/);
});

test('the pager disables both arrows when there are no rows', () => {
  const html = renderToStaticMarkup(
    <TablePager page={1} pageSize={50} total={0} onPageChange={() => {}} onPageSizeChange={() => {}} />,
  );
  assert.ok(html.includes('0–0 / 0 dòng'));
  assert.ok(html.includes('Trang 1/1'));
  assert.equal((html.match(/disabled=""/g) ?? []).length, 2);
});
