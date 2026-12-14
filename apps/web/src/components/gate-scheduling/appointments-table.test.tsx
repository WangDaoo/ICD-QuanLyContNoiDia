// apps/web/src/components/gate-scheduling/appointments-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TruckAppointmentRow } from '../../services/mappers/truck-appointment-row.mapper';
import { defaultTableState } from '../data-table/table-query';
import {
  APPOINTMENTS_TABLE,
  APPOINTMENT_STATUS_OPTIONS,
  appointmentColumns,
  appointmentSlotLabel,
  normalizeAppointmentFilter,
  toAppointmentApiParams,
} from './appointments-table';

const row: TruckAppointmentRow = {
  id: 'ap-1',
  direction: 'OUT',
  status: 'CHECKED_IN',
  slotStart: '2026-12-12T01:00:00.000Z',
  slotEnd: '2026-12-12T03:00:00.000Z',
  plateNumber: '51C-12345',
  containerNumber: 'MSCU1234567',
  transporterId: 'tr-1',
  transporterName: 'Vận tải B',
  releaseOrderId: 'ro-1',
  releaseOrderLabel: 'RO-0001',
  truckVisitId: 'tv-1',
  truckVisitCode: 'TV-0001',
  createdByName: 'Nguyễn Văn A',
  createdAt: '2026-12-11T09:00:00.000Z',
};

const emptyRow: TruckAppointmentRow = {
  ...row,
  direction: 'IN',
  status: 'BOOKED',
  slotStart: '',
  slotEnd: '',
  plateNumber: '',
  containerNumber: '',
  transporterId: '',
  transporterName: '',
  releaseOrderId: '',
  releaseOrderLabel: '',
  truckVisitId: '',
  truckVisitCode: '',
  createdByName: '',
  createdAt: '',
};

const columns = appointmentColumns([{ id: 'tr-1', name: 'Vận tải B' }]);

test('column filters plus the two date inputs are exactly the whitelisted API filters', () => {
  assert.deepEqual(
    [...columns.filter((column) => column.filter).map((column) => column.key), 'dateFrom', 'dateTo'],
    [...APPOINTMENTS_TABLE.filterKeys],
  );
  for (const column of columns) {
    if (column.sortKey) assert.ok(APPOINTMENTS_TABLE.sortKeys.includes(column.sortKey), column.sortKey);
  }
  // Pinned to match TRUCK_APPOINTMENT_SORT_FIELDS in query-truck-appointments.dto.ts
  assert.deepEqual([...APPOINTMENTS_TABLE.sortKeys], ['slotStart', 'createdAt', 'plateNumber']);
});

test('the table opens on "Chờ xác nhận", earliest slot first', () => {
  const state = defaultTableState(APPOINTMENTS_TABLE);
  assert.equal(APPOINTMENTS_TABLE.view, 'gate-scheduling');
  assert.equal(state.status, 'BOOKED');
  assert.equal(state.sortBy, 'slotStart');
  assert.equal(state.sortOrder, 'asc');
});

test('status tabs follow the spec order, then "Tất cả"', () => {
  assert.deepEqual(
    APPOINTMENT_STATUS_OPTIONS.map((option) => [option.value, option.label]),
    [
      ['BOOKED', 'Chờ xác nhận'],
      ['CONFIRMED', 'Đã xác nhận'],
      ['CHECKED_IN', 'Đã vào cổng'],
      ['COMPLETED', 'Hoàn tất'],
      ['CANCELLED', 'Đã huỷ'],
      ['', 'Tất cả'],
    ],
  );
});

test('direction and transporter are select filters', () => {
  assert.deepEqual(columns.find((column) => column.key === 'direction')?.filter, {
    kind: 'select',
    options: [
      { value: 'IN', label: 'Vào' },
      { value: 'OUT', label: 'Ra' },
    ],
  });
  assert.deepEqual(columns.find((column) => column.key === 'transporterId')?.filter, {
    kind: 'select',
    options: [{ value: 'tr-1', label: 'Vận tải B' }],
  });
});

test('slot label keeps one date for same-day slots and both dates across midnight (Vietnam time)', () => {
  assert.equal(appointmentSlotLabel('2026-12-12T01:00:00.000Z', '2026-12-12T03:00:00.000Z'), '12/12/2026 08:00–10:00');
  assert.equal(
    appointmentSlotLabel('2026-12-12T16:00:00.000Z', '2026-12-12T18:00:00.000Z'),
    '12/12/2026 23:00–13/12/2026 01:00',
  );
  assert.equal(appointmentSlotLabel('', ''), '—');
  // Unparsable slotEnd: returns just the start label (code: `if (end === '—') return start`)
  assert.equal(appointmentSlotLabel('2026-12-12T01:00:00.000Z', 'not-a-date'), '12/12/2026 08:00');
});

test('cells show slot, direction, plate, container, transporter, release order, truck visit, creator and status', () => {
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
  for (const text of [
    '12/12/2026 08:00–10:00',
    '</td><td>Ra</td><td>',
    '51C-12345',
    'MSCU1234567',
    'Vận tải B',
    'RO-0001',
    'TV-0001',
    'Nguyễn Văn A',
    '11/12/2026 16:00',
    'Đã vào cổng',
  ]) {
    assert.ok(html.includes(text), text);
  }
});

test('CSV cells are plain text: empty values stay empty instead of "—"', () => {
  assert.deepEqual(Object.fromEntries(columns.map((column) => [column.key, column.csv?.(emptyRow) ?? ''])), {
    slot: '',
    direction: 'Vào',
    plate: '',
    containerNumber: '',
    transporterId: '',
    releaseOrder: '',
    truckVisit: '',
    createdBy: '',
    status: 'Chờ xác nhận',
  });
  assert.equal(columns.find((column) => column.key === 'createdBy')?.csv?.(row), 'Nguyễn Văn A - 11/12/2026 16:00');
});

test('date filters become Vietnam-day instants; invalid dates are dropped', () => {
  assert.deepEqual(
    toAppointmentApiParams({ status: 'BOOKED', dateFrom: '2026-12-12', dateTo: '2026-12-12', page: 1 }),
    { status: 'BOOKED', dateFrom: '2026-12-11T17:00:00.000Z', dateTo: '2026-12-12T16:59:59.999Z', page: 1 },
  );
  assert.deepEqual(toAppointmentApiParams({ dateFrom: '12/12/2026', dateTo: '2026-02-30', page: 2 }), { page: 2 });
  // Only dateTo: result has dateTo (last ms of that Vietnam day) and no dateFrom key
  assert.deepEqual(
    toAppointmentApiParams({ dateTo: '2026-12-13', page: 3 }),
    { dateTo: '2026-12-13T16:59:59.999Z', page: 3 },
  );
  // Input object is not mutated
  const input = { dateFrom: '2026-12-12', dateTo: '2026-12-13', page: 4 };
  const inputCopy = { ...input };
  toAppointmentApiParams(input);
  assert.deepEqual(input, inputCopy);
});

test('plate and container filters are upper-cased, others untouched', () => {
  assert.equal(normalizeAppointmentFilter('plate', '51c-123'), '51C-123');
  assert.equal(normalizeAppointmentFilter('containerNumber', 'mscu'), 'MSCU');
  assert.equal(normalizeAppointmentFilter('direction', 'OUT'), 'OUT');
});
