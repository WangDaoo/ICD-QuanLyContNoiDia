// apps/web/src/components/gate-pass/gate-passes-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatePassRow } from '../../services/mappers/gate-pass-row.mapper';
import { defaultTableState } from '../data-table/table-query';
import {
  GATE_PASSES_TABLE,
  GATE_PASS_STATUS_OPTIONS,
  gatePassColumns,
  gatePassStatusLabel,
  normalizeGatePassFilter,
} from './gate-passes-table';

const NOW = Date.parse('2026-12-12T10:00:00.000Z');

const row: GatePassRow = {
  id: 'gp-1',
  code: 'GP-2026-0001',
  status: 'ACTIVE',
  containerVisitId: 'visit-1',
  containerNumber: 'MSCU1234567',
  containerSize: 'SIZE_20',
  containerType: 'DRY',
  vehiclePlate: '51C-12345',
  receiverName: 'Nguyễn An',
  receiverIdNumber: '079000000001',
  issuedByName: 'Trần Gate',
  issuedAt: '2026-12-12T01:00:00.000Z',
  expiresAt: '2026-12-13T01:00:00.000Z',
  usedAt: '',
};

const overdueRow: GatePassRow = { ...row, id: 'gp-2', expiresAt: '2026-12-12T09:00:00.000Z' };
const usedRow: GatePassRow = { ...row, id: 'gp-3', status: 'USED', usedAt: '2026-12-12T05:30:00.000Z' };
const emptyRow: GatePassRow = {
  ...row,
  status: 'CANCELLED',
  code: '',
  containerNumber: '',
  containerSize: '',
  containerType: '',
  vehiclePlate: '',
  receiverName: '',
  issuedByName: '',
  issuedAt: '',
  expiresAt: '',
  usedAt: '',
};

const columns = gatePassColumns(NOW);

function renderRow(target: GatePassRow): string {
  return renderToStaticMarkup(
    <table>
      <tbody>
        <tr>
          {columns.map((column) => (
            <td key={column.key}>{column.render(target)}</td>
          ))}
        </tr>
      </tbody>
    </table>,
  );
}

test('column filters are exactly the whitelisted API filters and sort keys are whitelisted', () => {
  assert.deepEqual(
    columns.filter((column) => column.filter).map((column) => column.key),
    ['code', 'containerNumber', 'vehiclePlate', 'receiverName'],
  );
  const sortKeyCandidates = columns.flatMap((c) => (c.sortKey ? [c.sortKey] : []));
  for (const sortKey of sortKeyCandidates) {
    assert.ok((['issuedAt', 'expiresAt', 'usedAt', 'code'] as string[]).includes(sortKey), sortKey);
  }
});

test('every column defines a csv export', () => {
  for (const column of columns) {
    assert.ok(typeof column.csv === 'function', `column "${column.key}" is missing csv`);
  }
});

test('the table opens on "Còn hiệu lực", newest pass first', () => {
  const state = defaultTableState(GATE_PASSES_TABLE);
  assert.equal(GATE_PASSES_TABLE.view, 'gate-pass');
  assert.equal(state.status, 'ACTIVE');
  assert.equal(state.sortBy, 'issuedAt');
  assert.equal(state.sortOrder, 'desc');
});

test('status tabs follow the spec order, then "Tất cả"', () => {
  assert.deepEqual(
    GATE_PASS_STATUS_OPTIONS.map((option) => [option.value, option.label]),
    [
      ['ACTIVE', 'Còn hiệu lực'],
      ['USED', 'Đã dùng'],
      ['EXPIRED', 'Hết hạn'],
      ['CANCELLED', 'Đã huỷ'],
      ['', 'Tất cả'],
    ],
  );
});

test('cells show code, container with spec, plate, receiver, issuer, times and status', () => {
  const html = renderRow(row);
  for (const text of [
    'GP-2026-0001',
    'MSCU1234567',
    '20 DRY',
    '51C-12345',
    'Nguyễn An',
    'Trần Gate',
    '12/12/2026 08:00',
    '13/12/2026 08:00',
    'Còn hiệu lực',
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes('Quá hạn'));
  assert.ok(renderRow(usedRow).includes('12/12/2026 12:30'), 'used at');
});

test('an ACTIVE pass past its expiry is red, marked "Quá hạn" and labelled "Hết hạn"', () => {
  const html = renderRow(overdueRow);
  assert.ok(html.includes('Quá hạn'));
  assert.ok(html.includes('text-rose-700'));
  assert.ok(html.includes('Hết hạn'));
  assert.ok(!html.includes('Còn hiệu lực'));
  assert.equal(gatePassStatusLabel(overdueRow, NOW), 'Hết hạn');
  assert.equal(gatePassStatusLabel(row, NOW), 'Còn hiệu lực');
});

test('CSV cells are plain text: empty values stay empty instead of "—"', () => {
  // Every column must have csv (checked by the dedicated test); use non-optional call here.
  assert.deepEqual(Object.fromEntries(columns.map((column) => [column.key, column.csv!(emptyRow)])), {
    code: '',
    containerNumber: '',
    vehiclePlate: '',
    receiverName: '',
    issuedBy: '',
    issuedAt: '',
    expiresAt: '',
    usedAt: '',
    status: 'Đã huỷ',
  });
  assert.equal(columns.find((column) => column.key === 'usedAt')!.csv!(usedRow), '12/12/2026 12:30');
  assert.equal(columns.find((column) => column.key === 'status')!.csv!(overdueRow), 'Hết hạn');
});

test('container CSV includes the spec label', () => {
  const col = columns.find((c) => c.key === 'containerNumber')!;
  assert.equal(col.csv!(row), 'MSCU1234567 (20 DRY)');
  // empty container + empty spec → empty string
  assert.equal(col.csv!(emptyRow), '');
});

test('code, container and plate filters are upper-cased, the receiver name is untouched', () => {
  assert.equal(normalizeGatePassFilter('code', 'gp-2026'), 'GP-2026');
  assert.equal(normalizeGatePassFilter('containerNumber', 'mscu'), 'MSCU');
  assert.equal(normalizeGatePassFilter('vehiclePlate', '51c-123'), '51C-123');
  assert.equal(normalizeGatePassFilter('receiverName', 'nguyễn'), 'nguyễn');
});
