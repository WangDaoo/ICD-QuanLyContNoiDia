// apps/web/src/components/gate-scheduling/appointments-table.tsx
import React from 'react';
import { formatVietnamDateTime, vietnamBusinessDateToIso } from '../../lib/time';
import type { AppointmentDirection, AppointmentStatus } from '../../services/api/truck-appointments.service';
import {
  APPOINTMENT_DIRECTIONS,
  TRUCK_APPOINTMENT_STATUSES,
  type TruckAppointmentRow,
} from '../../services/mappers/truck-appointment-row.mapper';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableApiParams, TableConfig } from '../data-table/table-query';

export const APPOINTMENTS_TABLE: TableConfig = {
  view: 'gate-scheduling',
  statuses: TRUCK_APPOINTMENT_STATUSES,
  defaultStatus: 'BOOKED',
  // `dateFrom` / `dateTo` are the two date inputs above the table, not column filters.
  filterKeys: ['direction', 'plate', 'containerNumber', 'transporterId', 'dateFrom', 'dateTo'],
  sortKeys: ['slotStart', 'createdAt', 'plateNumber'],
  defaultSort: { sortBy: 'slotStart', sortOrder: 'asc' },
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  BOOKED: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Đã vào cổng',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã huỷ',
};

export const APPOINTMENT_STATUS_OPTIONS: readonly StatusTabOption[] = [
  ...TRUCK_APPOINTMENT_STATUSES.map((status) => ({ value: status, label: APPOINTMENT_STATUS_LABELS[status] })),
  { value: '', label: 'Tất cả' },
];

export const APPOINTMENT_DIRECTION_LABELS: Record<AppointmentDirection, string> = {
  IN: 'Vào',
  OUT: 'Ra',
};

const DIRECTION_FILTER_OPTIONS = APPOINTMENT_DIRECTIONS.map((direction) => ({
  value: direction,
  label: APPOINTMENT_DIRECTION_LABELS[direction],
}));

const UPPERCASE_FILTERS: ReadonlySet<string> = new Set(['plate', 'containerNumber']);

/** Plates and container numbers are stored upper-case; match what the user means. */
export function normalizeAppointmentFilter(key: string, value: string): string {
  return UPPERCASE_FILTERS.has(key) ? value.toUpperCase() : value;
}

/** `12/12/2026 08:00–10:00`; the end keeps its date when the slot crosses midnight (Vietnam time). */
export function appointmentSlotLabel(slotStart: string, slotEnd: string): string {
  const start = formatVietnamDateTime(slotStart);
  if (start === '—') return '—';
  const end = formatVietnamDateTime(slotEnd);
  if (end === '—') return start;
  const [startDate] = start.split(' ');
  const [endDate, endTime] = end.split(' ');
  return startDate === endDate ? `${start}–${endTime}` : `${start}–${end}`;
}

const DAY_MS = 86_400_000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The date inputs hold `YYYY-MM-DD` (a Vietnam business day). The API filters `slotStart` by instant,
 * so send the start of `dateFrom` and the last millisecond of `dateTo`; drop anything unparsable.
 */
export function toAppointmentApiParams(params: TableApiParams): TableApiParams {
  const next: TableApiParams = { ...params };
  for (const key of ['dateFrom', 'dateTo'] as const) {
    const raw = next[key];
    if (raw === undefined) continue;
    const dayStart = typeof raw === 'string' && DATE_ONLY.test(raw) ? vietnamBusinessDateToIso(raw) : null;
    if (!dayStart) {
      delete next[key];
      continue;
    }
    next[key] = key === 'dateFrom' ? dayStart : new Date(Date.parse(dayStart) + DAY_MS - 1).toISOString();
  }
  return next;
}

const dateCsv = (value: string): string => (value ? formatVietnamDateTime(value) : '');

export function appointmentColumns(
  transporters: readonly { id: string; name: string }[],
): Column<TruckAppointmentRow>[] {
  const transporterOptions = transporters.map((transporter) => ({
    value: transporter.id,
    label: transporter.name,
  }));
  return [
    {
      key: 'slot',
      header: 'Giờ hẹn',
      sortKey: 'slotStart',
      render: (row) => (
        <span className="whitespace-nowrap">{appointmentSlotLabel(row.slotStart, row.slotEnd)}</span>
      ),
      csv: (row) => {
        const label = appointmentSlotLabel(row.slotStart, row.slotEnd);
        return label === '—' ? '' : label;
      },
    },
    {
      key: 'direction',
      header: 'Chiều',
      filter: { kind: 'select', options: DIRECTION_FILTER_OPTIONS },
      render: (row) => APPOINTMENT_DIRECTION_LABELS[row.direction],
      csv: (row) => APPOINTMENT_DIRECTION_LABELS[row.direction],
    },
    {
      key: 'plate',
      header: 'Biển số',
      filter: { kind: 'text', placeholder: 'Biển số' },
      sortKey: 'plateNumber',
      render: (row) => (row.plateNumber ? <span className="font-semibold">{row.plateNumber}</span> : '—'),
      csv: (row) => row.plateNumber,
    },
    {
      key: 'containerNumber',
      header: 'Container',
      filter: { kind: 'text', placeholder: 'Số container' },
      className: 'font-mono',
      render: (row) => row.containerNumber || '—',
      csv: (row) => row.containerNumber,
    },
    {
      key: 'transporterId',
      header: 'Hãng VC',
      filter: { kind: 'select', options: transporterOptions },
      render: (row) => row.transporterName || '—',
      csv: (row) => row.transporterName,
    },
    {
      key: 'releaseOrder',
      header: 'Lệnh xuất',
      render: (row) =>
        row.releaseOrderLabel ? <span className="font-mono">{row.releaseOrderLabel}</span> : '—',
      csv: (row) => row.releaseOrderLabel,
    },
    {
      key: 'truckVisit',
      header: 'Chuyến xe',
      render: (row) => (row.truckVisitCode ? <span className="font-mono">{row.truckVisitCode}</span> : '—'),
      csv: (row) => row.truckVisitCode,
    },
    {
      key: 'createdBy',
      header: 'Người tạo',
      sortKey: 'createdAt',
      render: (row) => (
        <>
          <span>{row.createdByName || '—'}</span>
          {row.createdAt && (
            <span className="block text-slate-500">{formatVietnamDateTime(row.createdAt)}</span>
          )}
        </>
      ),
      csv: (row) => [row.createdByName, dateCsv(row.createdAt)].filter(Boolean).join(' - '),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => APPOINTMENT_STATUS_LABELS[row.status],
      csv: (row) => APPOINTMENT_STATUS_LABELS[row.status],
    },
  ];
}
