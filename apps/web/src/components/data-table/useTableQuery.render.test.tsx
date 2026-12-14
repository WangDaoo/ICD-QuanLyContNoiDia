// apps/web/src/components/data-table/useTableQuery.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { ViewQueryContext } from '../../context/useViewQueryState';
import type { TableConfig, TablePage } from './table-query';
import { useTableQuery } from './useTableQuery';

const CONFIG: TableConfig = {
  view: 'truck-visits',
  statuses: ['SCHEDULED', 'ARRIVED', 'COMPLETED'],
  defaultStatus: 'ARRIVED',
  filterKeys: ['plate', 'containerNumber'],
  sortKeys: ['createdAt', 'visitCode'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

const APP = {
  currentUser: { id: 'u1', name: 'Điều độ', role: 'MANAGER', permissionCodes: [] },
} as unknown as AppContextType;

const fetchPage = async (): Promise<TablePage<string>> => ({
  data: [],
  meta: { page: 1, pageSize: 50, total: 0, totalPages: 0, statusCounts: {} },
});

function Probe() {
  const table = useTableQuery(CONFIG, fetchPage);
  return <output data-loading={String(table.loading)}>{JSON.stringify(table.state)}</output>;
}

function render(env?: { view: string; search: string }) {
  const tree = (
    <AppContext.Provider value={APP}>
      <Probe />
    </AppContext.Provider>
  );
  return renderToStaticMarkup(
    env ? (
      <ViewQueryContext.Provider value={{ ...env, replaceSearch: () => {} }}>{tree}</ViewQueryContext.Provider>
    ) : (
      tree
    ),
  );
}

function stateOf(html: string) {
  const json = html.match(/<output[^>]*>(.*)<\/output>/)?.[1] ?? '{}';
  return JSON.parse(json.replace(/&quot;/g, '"'));
}

test('reads the table state from the URL of the active view', () => {
  const html = render({ view: 'truck-visits', search: '?status=COMPLETED&plate=51C&page=2' });
  assert.match(html, /data-loading="true"/);
  const state = stateOf(html);
  assert.equal(state.status, 'COMPLETED');
  assert.deepEqual(state.filters, { plate: '51C' });
  assert.equal(state.page, 2);
});

test('ignores the URL while another view is active', () => {
  assert.equal(stateOf(render({ view: 'eir', search: '?status=COMPLETED' })).status, 'ARRIVED');
});

test('falls back to the defaults without a view-query provider', () => {
  const state = stateOf(render());
  assert.equal(state.status, 'ARRIVED');
  assert.equal(state.page, 1);
  assert.equal(state.pageSize, 50);
});
