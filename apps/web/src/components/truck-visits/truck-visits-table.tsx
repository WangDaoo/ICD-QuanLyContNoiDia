// apps/web/src/components/truck-visits/truck-visits-table.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import {
  TRUCK_VISIT_STATUSES,
  type TruckVisitRow,
  type TruckVisitType,
} from '../../services/mappers/truck-visit-row.mapper';
import type { TruckVisitStatus } from '../../types';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { containerNumbersLabel } from './container-numbers';

export const TRUCK_VISITS_TABLE: TableConfig = {
  view: 'truck-visits',
  statuses: TRUCK_VISIT_STATUSES,
  defaultStatus: 'ARRIVED',
  filterKeys: ['visitCode', 'visitType', 'plate', 'driver', 'transporterId', 'containerNumber', 'gateLane'],
  sortKeys: ['createdAt', 'appointmentAt', 'arrivedAt', 'visitCode', 'vehiclePlate'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

/** `/app/gate-in` renders the same table; only the URL it owns differs (spec §2.2). */
export const GATE_IN_ALIAS_TABLE: TableConfig = { ...TRUCK_VISITS_TABLE, view: 'gate-in' };

export const TRUCK_VISIT_STATUS_LABELS: Record<TruckVisitStatus, string> = {
  SCHEDULED: 'Đã hẹn',
  ARRIVED: 'Đã đến',
  IN_PROGRESS: 'Đang xử lý',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã huỷ',
};

export const TRUCK_VISIT_STATUS_OPTIONS: readonly StatusTabOption[] = [
  ...TRUCK_VISIT_STATUSES.map((status) => ({ value: status, label: TRUCK_VISIT_STATUS_LABELS[status] })),
  { value: '', label: 'Tất cả' },
];

export const TRUCK_VISIT_TYPE_LABELS: Record<TruckVisitType, string> = {
  GATE_IN: 'Vào',
  GATE_OUT: 'Ra',
};

const TYPE_FILTER_OPTIONS = (Object.keys(TRUCK_VISIT_TYPE_LABELS) as TruckVisitType[]).map((type) => ({
  value: type,
  label: TRUCK_VISIT_TYPE_LABELS[type],
}));

const UPPERCASE_FILTERS: ReadonlySet<string> = new Set(['plate', 'containerNumber']);

/** Plates and container numbers are stored upper-case; match what the user means. */
export function normalizeTruckVisitFilter(key: string, value: string): string {
  return UPPERCASE_FILTERS.has(key) ? value.toUpperCase() : value;
}

const dateCsv = (value: string | null): string => (value ? formatVietnamDateTime(value) : '');

export function truckVisitColumns(
  transporters: readonly { id: string; name: string }[],
): Column<TruckVisitRow>[] {
  const transporterOptions = transporters.map((transporter) => ({
    value: transporter.id,
    label: transporter.name,
  }));
  return [
    {
      key: 'visitCode',
      header: 'Mã chuyến',
      filter: { kind: 'text', placeholder: 'Mã chuyến' },
      sortKey: 'visitCode',
      render: (row) => <span className="font-mono font-semibold">{row.visitCode}</span>,
      csv: (row) => row.visitCode,
    },
    {
      key: 'visitType',
      header: 'Loại',
      filter: { kind: 'select', options: TYPE_FILTER_OPTIONS },
      render: (row) => TRUCK_VISIT_TYPE_LABELS[row.visitType],
      csv: (row) => TRUCK_VISIT_TYPE_LABELS[row.visitType],
    },
    {
      key: 'plate',
      header: 'Biển số',
      filter: { kind: 'text', placeholder: 'Biển số' },
      sortKey: 'vehiclePlate',
      render: (row) => (
        <>
          <span className="font-semibold">{row.vehiclePlate}</span>
          {row.trailerPlate && <span className="block text-slate-500">{row.trailerPlate}</span>}
        </>
      ),
      csv: (row) => [row.vehiclePlate, row.trailerPlate].filter(Boolean).join(' / '),
    },
    {
      key: 'driver',
      header: 'Tài xế',
      filter: { kind: 'text', placeholder: 'Tài xế' },
      render: (row) => (
        <>
          <span>{row.driverName}</span>
          {row.driverPhone && <span className="block text-slate-500">{row.driverPhone}</span>}
        </>
      ),
      csv: (row) => [row.driverName, row.driverPhone].filter(Boolean).join(' - '),
    },
    {
      key: 'transporterId',
      header: 'Hãng VC',
      filter: { kind: 'select', options: transporterOptions },
      render: (row) => row.transporterName || '—',
      csv: (row) => row.transporterName,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => TRUCK_VISIT_STATUS_LABELS[row.status],
      csv: (row) => TRUCK_VISIT_STATUS_LABELS[row.status],
    },
    {
      key: 'containerNumber',
      header: 'Container',
      filter: { kind: 'text', placeholder: 'Số container' },
      className: 'font-mono',
      render: (row) => {
        const numbers = row.containers.map((container) => container.containerNumber);
        return <span title={numbers.join(', ')}>{containerNumbersLabel(numbers)}</span>;
      },
      csv: (row) => row.containers.map((container) => container.containerNumber).join(' '),
    },
    {
      key: 'gateLane',
      header: 'Làn',
      filter: { kind: 'text', placeholder: 'Làn' },
      render: (row) => row.gateLane || '—',
      csv: (row) => row.gateLane,
    },
    {
      key: 'appointmentAt',
      header: 'Giờ hẹn',
      sortKey: 'appointmentAt',
      render: (row) => formatVietnamDateTime(row.appointmentAt),
      csv: (row) => dateCsv(row.appointmentAt),
    },
    {
      key: 'arrivedAt',
      header: 'Giờ đến',
      sortKey: 'arrivedAt',
      render: (row) => formatVietnamDateTime(row.arrivedAt),
      csv: (row) => dateCsv(row.arrivedAt),
    },
  ];
}
