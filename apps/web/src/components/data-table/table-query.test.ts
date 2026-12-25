// apps/web/src/components/data-table/table-query.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  TABLE_LOAD_ERROR,
  applyPatch,
  defaultTableState,
  hasActiveFilters,
  mergeSearch,
  nextSort,
  parseTableQuery,
  queryToRemember,
  readTableState,
  serializeTableQuery,
  toApiParams,
  toTableError,
  type TableConfig,
} from './table-query';

const CONFIG: TableConfig = {
  view: 'truck-visits',
  statuses: ['SCHEDULED', 'ARRIVED', 'COMPLETED'],
  defaultStatus: 'ARRIVED',
  filterKeys: ['plate', 'containerNumber'],
  sortKeys: ['createdAt', 'visitCode'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

test('the default state serializes to an empty query and parses back', () => {
  const state = defaultTableState(CONFIG);
  assert.equal(serializeTableQuery(CONFIG, state).toString(), '');
  assert.deepEqual(parseTableQuery(CONFIG, ''), state);
  assert.deepEqual(state, {
    status: 'ARRIVED',
    filters: {},
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: 1,
    pageSize: 50,
  });
});

test('a full valid query parses and serializes back in a stable order', () => {
  const search = 'status=COMPLETED&plate=51C-123&containerNumber=MSCU1234567&sortBy=visitCode&sortOrder=asc&page=3&pageSize=100';
  const state = parseTableQuery(CONFIG, `?${search}`);
  assert.deepEqual(state, {
    status: 'COMPLETED',
    filters: { plate: '51C-123', containerNumber: 'MSCU1234567' },
    sortBy: 'visitCode',
    sortOrder: 'asc',
    page: 3,
    pageSize: 100,
  });
  assert.equal(serializeTableQuery(CONFIG, state).toString(), search);
});

test('invalid values fall back to the defaults', () => {
  const fallback = defaultTableState(CONFIG);
  assert.deepEqual(
    parseTableQuery(CONFIG, '?status=GHOST&plate=ab%0Ac&sortBy=driverPhone&sortOrder=up&page=-2&pageSize=30'),
    fallback,
  );
  assert.equal(parseTableQuery(CONFIG, '?page=1.5').page, 1);
  assert.equal(parseTableQuery(CONFIG, '?page=0').page, 1);
  assert.equal(parseTableQuery(CONFIG, '?page=200000').page, 1);
  assert.deepEqual(parseTableQuery(CONFIG, `?plate=${'X'.repeat(51)}`).filters, {});
});

test('status=ALL selects the "Tất cả" tab', () => {
  const state = parseTableQuery(CONFIG, '?status=ALL');
  assert.equal(state.status, '');
  assert.equal(serializeTableQuery(CONFIG, state).toString(), 'status=ALL');
});

test('mergeSearch replaces table params and keeps foreign ones', () => {
  const state = { ...defaultTableState(CONFIG), filters: { containerNumber: 'MSCU1234567' } };
  assert.equal(
    mergeSearch(CONFIG, '?visitId=v1&plate=OLD&page=4', state),
    'visitId=v1&containerNumber=MSCU1234567',
  );
});

test('any change except an explicit page resets to page 1', () => {
  const state = { ...defaultTableState(CONFIG), page: 4 };
  assert.equal(applyPatch(state, { status: 'SCHEDULED' }).page, 1);
  assert.equal(applyPatch(state, { filters: { plate: '51C' } }).page, 1);
  assert.equal(applyPatch(state, { page: 3 }).page, 3);
  assert.equal(applyPatch(state, { page: 0 }).page, 1);
});

test('nextSort starts a new column ascending and toggles the same column', () => {
  const state = defaultTableState(CONFIG);
  assert.deepEqual(nextSort(state, 'visitCode'), { sortBy: 'visitCode', sortOrder: 'asc' });
  assert.deepEqual(nextSort({ ...state, sortBy: 'visitCode', sortOrder: 'asc' }, 'visitCode'), {
    sortBy: 'visitCode',
    sortOrder: 'desc',
  });
});

test('readTableState prefers URL table params, then the stored query', () => {
  assert.equal(readTableState(CONFIG, '?status=SCHEDULED', 'status=COMPLETED').status, 'SCHEDULED');
  assert.equal(readTableState(CONFIG, '?visitId=v1', 'status=COMPLETED').status, 'COMPLETED');
  assert.equal(readTableState(CONFIG, '?visitId=v1', null).status, 'ARRIVED');
});

test('toApiParams sends cleaned filters and an optional custom status param', () => {
  const state = { ...defaultTableState(CONFIG), filters: { plate: ' 51C ', containerNumber: '' } };
  assert.deepEqual(toApiParams({ ...CONFIG, statusParam: 'eirType' }, state), {
    eirType: 'ARRIVED',
    plate: '51C',
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: 1,
    pageSize: 50,
  });
  assert.equal('status' in toApiParams(CONFIG, { ...state, status: '' }), false);
});

test('hasActiveFilters ignores blank values', () => {
  assert.equal(hasActiveFilters({ ...defaultTableState(CONFIG), filters: { plate: '  ' } }), false);
  assert.equal(hasActiveFilters({ ...defaultTableState(CONFIG), filters: { plate: '51C' } }), true);
});

test('toTableError maps 403, server messages and network failures', () => {
  assert.deepEqual(toTableError({ status: 403 }), { kind: 'forbidden', message: 'Bạn không có quyền xem mục này.' });
  assert.deepEqual(toTableError({ status: 400, payload: { error: { message: 'Sai tham số' } } }), {
    kind: 'failed',
    message: 'Sai tham số',
  });
  assert.deepEqual(toTableError({ status: 400, payload: { message: ['a', 'b'] } }), { kind: 'failed', message: 'a, b' });
  assert.deepEqual(toTableError({ status: 0 }), { kind: 'failed', message: TABLE_LOAD_ERROR });
  assert.deepEqual(toTableError(new Error('boom')), { kind: 'failed', message: TABLE_LOAD_ERROR });
});

test('a URL carrying table params replaces the remembered query, so the menu reopens what was last shown', () => {
  assert.equal(queryToRemember(CONFIG, '?status=COMPLETED&plate=51C', 'status=SCHEDULED'), 'status=COMPLETED&plate=51C');
  // Default params remember nothing, so the menu reopens the defaults.
  assert.equal(queryToRemember(CONFIG, '?status=ARRIVED', 'status=SCHEDULED'), '');
  // A URL without table params keeps what was stored.
  assert.equal(queryToRemember(CONFIG, '?tab=x', 'status=SCHEDULED'), 'status=SCHEDULED');
  assert.equal(queryToRemember(CONFIG, '', null), null);
});

test('a patch computed from the state sees what the user changed meanwhile', () => {
  const current = { ...defaultTableState(CONFIG), page: 4, filters: { code: 'GP-1', plate: '51C' } };
  const next = applyPatch(current, (state) => ({
    filters: Object.fromEntries(Object.entries(state.filters).filter(([key]) => key !== 'code')),
  }));
  assert.deepEqual(next.filters, { plate: '51C' });
  assert.equal(next.page, 1);
});
