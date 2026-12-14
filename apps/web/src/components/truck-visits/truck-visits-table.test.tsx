// apps/web/src/components/truck-visits/truck-visits-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';
import { defaultTableState } from '../data-table/table-query';
import {
  GATE_IN_ALIAS_TABLE,
  TRUCK_VISITS_TABLE,
  TRUCK_VISIT_STATUS_OPTIONS,
  normalizeTruckVisitFilter,
  truckVisitColumns,
} from './truck-visits-table';

const row: TruckVisitRow = {
  id: 'tv-1',
  visitCode: 'TV-0001',
  visitType: 'GATE_IN',
  status: 'ARRIVED',
  vehiclePlate: '51C-12345',
  trailerPlate: '51R-00001',
  driverName: 'Nguyễn Văn A',
  driverPhone: '0900000000',
  transporterId: 'tr-1',
  transporterName: 'Vận tải B',
  gateLane: 'L1',
  appointmentAt: null,
  arrivedAt: '2026-12-12T01:05:00.000Z',
  completedAt: null,
  containers: [
    { containerVisitId: 'cv-1', containerNumber: 'AAAU1111111', sequenceNo: 1 },
    { containerVisitId: 'cv-2', containerNumber: 'BBBU2222222', sequenceNo: 2 },
    { containerVisitId: 'cv-3', containerNumber: 'CCCU3333333', sequenceNo: 3 },
  ],
};

const columns = truckVisitColumns([{ id: 'tr-1', name: 'Vận tải B' }]);

test('every filterable column is a whitelisted API filter and every sort key is whitelisted', () => {
  assert.deepEqual(
    columns.filter((column) => column.filter).map((column) => column.key),
    [...TRUCK_VISITS_TABLE.filterKeys],
  );
  for (const column of columns) {
    if (column.sortKey) assert.ok(TRUCK_VISITS_TABLE.sortKeys.includes(column.sortKey), column.sortKey);
  }
});

test('the table opens on ARRIVED, newest first; the gate-in alias only changes the view', () => {
  const state = defaultTableState(TRUCK_VISITS_TABLE);
  assert.equal(state.status, 'ARRIVED');
  assert.equal(state.sortBy, 'createdAt');
  assert.equal(state.sortOrder, 'desc');
  assert.equal(GATE_IN_ALIAS_TABLE.view, 'gate-in');
  assert.deepEqual({ ...GATE_IN_ALIAS_TABLE, view: 'truck-visits' }, TRUCK_VISITS_TABLE);
});

test('status tabs list the five statuses, then "Tất cả"', () => {
  assert.deepEqual(
    TRUCK_VISIT_STATUS_OPTIONS.map((option) => option.value),
    ['SCHEDULED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', ''],
  );
});

test('the transporter filter offers the master-data transporters', () => {
  const column = columns.find((item) => item.key === 'transporterId');
  assert.deepEqual(column?.filter, { kind: 'select', options: [{ value: 'tr-1', label: 'Vận tải B' }] });
});

test('cells render plate + trailer, driver + phone, a short container list and Vietnam time', () => {
  const html = renderToStaticMarkup(
    <table>
      <tbody>
        <tr>
          {columns.map((column) => (
            <td key={column.key}>{column.render(row)}</td>
          ))}
        </tr>
      </tbody>
    </table>,
  );
  for (const text of ['51C-12345', '51R-00001', '0900000000', 'AAAU1111111, BBBU2222222 +1', 'Đã đến', '12/12/2026 08:05']) {
    assert.ok(html.includes(text), text);
  }
});

const emptyRow: TruckVisitRow = {
  id: 'tv-2',
  visitCode: 'TV-0002',
  visitType: 'GATE_IN',
  status: 'ARRIVED',
  vehiclePlate: '51C-99999',
  trailerPlate: '',
  driverName: 'Trần Thị B',
  driverPhone: '',
  transporterId: '',
  transporterName: '',
  gateLane: 'L2',
  appointmentAt: null,
  arrivedAt: '2026-12-12T02:00:00.000Z',
  completedAt: null,
  containers: [],
};

test('cells omit optional trailer/phone spans when empty; transporter falls back to em-dash', () => {
  const cell = (key: string): string => {
    const column = columns.find((candidate) => candidate.key === key);
    assert.ok(column, `column ${key} exists`);
    return renderToStaticMarkup(<>{column.render(emptyRow)}</>);
  };
  assert.equal(cell('plate'), '<span class="font-semibold">51C-99999</span>');
  assert.equal(cell('driver'), '<span>Trần Thị B</span>');
  assert.equal(cell('transporterId'), '—');
});

test('CSV values are plain text with empty cells for missing values', () => {
  const csv = Object.fromEntries(
    columns.flatMap((column) => (column.csv ? [[column.key, column.csv(row)] as const] : [])),
  );
  assert.equal(csv.visitType, 'Vào');
  assert.equal(csv.plate, '51C-12345 / 51R-00001');
  assert.equal(csv.driver, 'Nguyễn Văn A - 0900000000');
  assert.equal(csv.containerNumber, 'AAAU1111111 BBBU2222222 CCCU3333333');
  assert.equal(csv.appointmentAt, '');
  assert.equal(csv.arrivedAt, '12/12/2026 08:05');
  assert.equal(csv.status, 'Đã đến');
  assert.equal(csv.gateLane, 'L1');
});

test('plate and container filters are upper-cased, other filters are left alone', () => {
  assert.equal(normalizeTruckVisitFilter('plate', '51c-123'), '51C-123');
  assert.equal(normalizeTruckVisitFilter('containerNumber', 'mscu'), 'MSCU');
  assert.equal(normalizeTruckVisitFilter('driver', 'Nguyễn'), 'Nguyễn');
});
