// apps/web/src/services/mappers/table-page.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapTablePage } from './table-page.mapper';

const mapId = (record: Record<string, unknown>) => String(record.id);

test('maps rows and meta of the list envelope, dropping junk rows', () => {
  const page = mapTablePage(
    {
      data: [{ id: 'a' }, 'junk', null, { id: 'b' }],
      meta: {
        page: 2,
        pageSize: 20,
        total: 22,
        totalPages: 2,
        statusCounts: { ALL: 22, ARRIVED: 5, SCHEDULED: 'x', CANCELLED: -1 },
      },
    },
    mapId,
  );
  assert.deepEqual(page.data, ['a', 'b']);
  assert.deepEqual(page.meta, {
    page: 2,
    pageSize: 20,
    total: 22,
    totalPages: 2,
    statusCounts: { ALL: 22, ARRIVED: 5, SCHEDULED: 0, CANCELLED: 0 },
  });
});

test('derives meta when the API omits it', () => {
  const page = mapTablePage({ data: [{ id: 'a' }, { id: 'b' }] }, mapId);
  assert.deepEqual(page.meta, { page: 1, pageSize: 2, total: 2, totalPages: 1, statusCounts: {} });
  const empty = mapTablePage({ data: [] }, mapId);
  assert.deepEqual(empty.meta, { page: 1, pageSize: 1, total: 0, totalPages: 0, statusCounts: {} });
});

test('rejects a body without a data array', () => {
  assert.throws(() => mapTablePage({ data: { items: 'nope' } }, mapId), /Invalid list response/);
  assert.throws(() => mapTablePage(null, mapId), /Invalid list response/);
});
