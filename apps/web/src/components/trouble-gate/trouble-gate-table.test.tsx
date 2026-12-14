// apps/web/src/components/trouble-gate/trouble-gate-table.test.tsx
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TroubleGateRow } from '../../services/mappers/trouble-gate-row.mapper';
import type { TroubleCaseDto } from '../../services/workflow';
import { csvColumnsOf } from '../data-table/csv';
import { defaultTableState, parseTableQuery, serializeTableQuery, toApiParams } from '../data-table/table-query';
import {
  TROUBLE_GATE_STATUS_OPTIONS,
  TROUBLE_GATE_TABLE,
  formatWaitDuration,
  normalizeTroubleGateFilter,
  troubleGateColumns,
  troubleGateRowTone,
} from './trouble-gate-table';

const openCase: TroubleCaseDto = {
  id: 'tc-1',
  containerVisitId: 'cv-1',
  truckVisitId: null,
  stage: 'GATE_IN',
  checkpointCode: 'APPOINTMENT_MISSING',
  overridable: true,
  status: 'OPEN',
  detailJson: null,
  openedAt: '2026-12-01T01:00:00.000Z',
  openedBy: null,
  overriddenAt: null,
  overriddenBy: null,
  overrideReason: null,
  resolvedAt: null,
};

const row: TroubleGateRow = {
  id: 'cv-1',
  containerNumber: 'MSCU1234567',
  priorityFlag: true,
  troubleGateAt: '2026-12-01T01:00:00.000Z',
  truckVisitCodes: ['TV-001'],
  plates: ['51C-12345'],
  transporterNames: ['Vận tải B'],
  holds: ['CUSTOMS'],
  openCases: [openCase],
};

const NOW = Date.parse('2026-12-01T03:15:30.000Z');

test('tabs: Đang vướng is the default, Tất cả comes last', () => {
  assert.deepEqual(
    TROUBLE_GATE_STATUS_OPTIONS.map((option) => [option.value, option.label]),
    [
      ['STUCK', 'Đang vướng'],
      ['READY', 'Chờ giải phóng'],
      ['PRIORITY', 'Ưu tiên'],
      ['', 'Tất cả'],
    ],
  );
  const state = defaultTableState(TROUBLE_GATE_TABLE);
  assert.equal(state.status, 'STUCK');
  assert.deepEqual([state.sortBy, state.sortOrder], ['troubleGateAt', 'desc']);
  assert.equal(toApiParams(TROUBLE_GATE_TABLE, state).status, 'STUCK');
});

test('the Tất cả tab survives the URL and sends no status', () => {
  const all = { ...defaultTableState(TROUBLE_GATE_TABLE), status: '' };
  const search = serializeTableQuery(TROUBLE_GATE_TABLE, all).toString();
  assert.equal(parseTableQuery(TROUBLE_GATE_TABLE, search).status, '');
  assert.equal('status' in toApiParams(TROUBLE_GATE_TABLE, all), false);
});

test('URL filters are read and unknown sort keys fall back', () => {
  const state = parseTableQuery(TROUBLE_GATE_TABLE, '?status=READY&plate=51C&checkpointCode=OPERATIONAL_HOLD&sortBy=bogus');
  assert.equal(state.status, 'READY');
  assert.deepEqual(state.filters, { plate: '51C', checkpointCode: 'OPERATIONAL_HOLD' });
  assert.equal(state.sortBy, 'troubleGateAt');
});

test('wait time reads as hours and minutes', () => {
  assert.equal(formatWaitDuration('2026-12-01T01:00:00.000Z', NOW), '2 giờ 15 phút');
  assert.equal(formatWaitDuration('2026-12-01T02:35:00.000Z', NOW), '40 phút');
  assert.equal(formatWaitDuration('2026-11-30T00:00:00.000Z', NOW), '1 ngày 3 giờ');
  assert.equal(formatWaitDuration('2026-12-01T04:00:00.000Z', NOW), '0 phút');
  assert.equal(formatWaitDuration('', NOW), '—');
});

test('columns follow the spec and all export to CSV', () => {
  const columns = troubleGateColumns(NOW);
  assert.deepEqual(
    columns.map((column) => column.header),
    ['Container', 'Chuyến xe/Biển số', 'Hãng VC', 'Lỗi kiểm tra', 'Hold đang có', 'Vào sự cố lúc', 'Thời gian chờ'],
  );
  assert.deepEqual(
    columns.filter((column) => column.filter).map((column) => column.key),
    ['containerNumber', 'plate', 'checkpointCode'],
  );
  assert.deepEqual(
    columns.filter((column) => column.sortKey).map((column) => column.sortKey),
    ['priorityFlag', 'troubleGateAt'],
  );
  assert.equal(csvColumnsOf(columns).length, columns.length);
  assert.deepEqual(columns.map((column) => column.csv?.(row)), [
    'MSCU1234567',
    'TV-001 · 51C-12345',
    'Vận tải B',
    'Chưa có lịch hẹn xe',
    'Hải quan',
    '01/12/2026 08:00',
    '2 giờ 15 phút',
  ]);
});

test('open cases are highlighted; filters are upper-cased', () => {
  assert.equal(troubleGateRowTone(row), 'alert');
  assert.equal(troubleGateRowTone({ ...row, openCases: [] }), 'neutral');
  assert.equal(normalizeTroubleGateFilter('containerNumber', 'mscu1'), 'MSCU1');
  assert.equal(normalizeTroubleGateFilter('plate', '51c'), '51C');
  assert.equal(normalizeTroubleGateFilter('checkpointCode', 'OPERATIONAL_HOLD'), 'OPERATIONAL_HOLD');
});
