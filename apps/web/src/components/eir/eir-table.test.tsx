// apps/web/src/components/eir/eir-table.test.tsx
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EirRow } from '../../services/mappers/eir-row.mapper';
import { csvColumnsOf } from '../data-table/csv';
import { defaultTableState, parseTableQuery, toApiParams } from '../data-table/table-query';
import { EIR_COLUMNS, EIR_STATUS_OPTIONS, EIR_TABLE, eirRowTone, normalizeEirFilter } from './eir-table';

const row: EirRow = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  eirType: 'SURVEY',
  conditionCode: 'MAJOR_DAMAGE',
  sealStatus: 'BROKEN',
  sealNumber: 'SL-01',
  overallNotes: null,
  pdfUrl: null,
  createdAt: '2026-12-01T03:00:00.000Z',
  createdByName: 'Giám định viên',
  damageCount: 4,
  containerVisitId: 'cv-1',
  containerNumber: 'MSCU1234567',
};

test('tabs: Tất cả first and by default, then the three EIR types', () => {
  assert.deepEqual(
    EIR_STATUS_OPTIONS.map((option) => option.label),
    ['Tất cả', 'Gate-in', 'Gate-out', 'Giám định'],
  );
  assert.equal(defaultTableState(EIR_TABLE).status, '');
});

test('the type tab goes to the API as eirType, never as status', () => {
  const params = toApiParams(EIR_TABLE, { ...defaultTableState(EIR_TABLE), status: 'SURVEY' });
  assert.equal(params.eirType, 'SURVEY');
  assert.equal('status' in params, false);
  assert.equal(params.sortBy, 'createdAt');
  assert.equal(params.sortOrder, 'desc');
  assert.equal('eirType' in toApiParams(EIR_TABLE, defaultTableState(EIR_TABLE)), false);
});

test('a deep link fills the container filter and keeps the default tab', () => {
  const state = parseTableQuery(EIR_TABLE, '?containerNumber=MSCU1234567&fromDate=2026-12-01');
  assert.equal(state.status, '');
  assert.equal(state.filters.containerNumber, 'MSCU1234567');
  assert.equal(state.filters.fromDate, '2026-12-01');
});

test('columns follow the spec, have no plate column and all export to CSV', () => {
  assert.deepEqual(
    EIR_COLUMNS.map((column) => column.header),
    ['Mã EIR', 'Loại', 'Container', 'Tình trạng', 'Seal', 'Số hư hỏng', 'Người lập', 'Thời gian'],
  );
  assert.deepEqual(
    EIR_COLUMNS.filter((column) => column.sortKey).map((column) => column.sortKey),
    ['conditionCode', 'createdAt'],
  );
  assert.deepEqual(
    EIR_COLUMNS.filter((column) => column.filter).map((column) => column.key),
    ['containerNumber', 'conditionCode'],
  );
  assert.equal(csvColumnsOf(EIR_COLUMNS).length, EIR_COLUMNS.length);
  assert.deepEqual(
    EIR_COLUMNS.map((column) => column.csv?.(row)),
    ['A1B2C3D4', 'Giám định', 'MSCU1234567', 'Hư nặng', 'SL-01 · Bị phá', '4', 'Giám định viên', '01/12/2026 10:00'],
  );
});

test('damaged containers are highlighted', () => {
  assert.equal(eirRowTone(row), 'alert');
  assert.equal(eirRowTone({ ...row, conditionCode: 'SOUND' }), 'neutral');
});

test('the container filter is cleaned and upper-cased; other filters pass through', () => {
  assert.equal(normalizeEirFilter('containerNumber', ' mscu-12 '), 'MSCU12');
  assert.equal(normalizeEirFilter('conditionCode', 'MAJOR_DAMAGE'), 'MAJOR_DAMAGE');
});
