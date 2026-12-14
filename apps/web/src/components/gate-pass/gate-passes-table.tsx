// apps/web/src/components/gate-pass/gate-passes-table.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import {
  GATE_PASS_STATUSES,
  containerSpecLabel,
  isPastExpiry,
  type GatePassRow,
  type GatePassStatus,
} from '../../services/mappers/gate-pass-row.mapper';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';

export const GATE_PASSES_TABLE: TableConfig = {
  view: 'gate-pass',
  statuses: GATE_PASS_STATUSES,
  defaultStatus: 'ACTIVE',
  filterKeys: ['code', 'containerNumber', 'vehiclePlate', 'receiverName'],
  sortKeys: ['issuedAt', 'expiresAt', 'usedAt', 'code'],
  defaultSort: { sortBy: 'issuedAt', sortOrder: 'desc' },
};

export const GATE_PASS_STATUS_LABELS: Record<GatePassStatus, string> = {
  ACTIVE: 'Còn hiệu lực',
  USED: 'Đã dùng',
  EXPIRED: 'Hết hạn',
  CANCELLED: 'Đã huỷ',
};

export const GATE_PASS_STATUS_OPTIONS: readonly StatusTabOption[] = [
  ...GATE_PASS_STATUSES.map((status) => ({ value: status, label: GATE_PASS_STATUS_LABELS[status] })),
  { value: '', label: 'Tất cả' },
];

/** What staff should read: an ACTIVE pass past its expiry can no longer be used. */
export function gatePassStatusLabel(row: Pick<GatePassRow, 'status' | 'expiresAt'>, now = Date.now()): string {
  return GATE_PASS_STATUS_LABELS[isPastExpiry(row, now) ? 'EXPIRED' : row.status];
}

const UPPERCASE_FILTERS: ReadonlySet<string> = new Set(['code', 'containerNumber', 'vehiclePlate']);

/** Codes, container numbers and plates are stored upper-case; match what the user means. */
export function normalizeGatePassFilter(key: string, value: string): string {
  return UPPERCASE_FILTERS.has(key) ? value.toUpperCase() : value;
}

const dateCsv = (value: string): string => (value ? formatVietnamDateTime(value) : '');

export function gatePassColumns(now: number = Date.now()): Column<GatePassRow>[] {
  return [
    {
      key: 'code',
      header: 'Mã phiếu',
      filter: { kind: 'text', placeholder: 'Mã phiếu' },
      sortKey: 'code',
      className: 'font-mono',
      render: (row) => row.code || '—',
      csv: (row) => row.code,
    },
    {
      key: 'containerNumber',
      header: 'Container',
      filter: { kind: 'text', placeholder: 'Số container' },
      render: (row) => {
        const spec = containerSpecLabel(row.containerSize, row.containerType);
        return (
          <>
            <span className="font-mono">{row.containerNumber || '—'}</span>
            {spec && <span className="block text-slate-500">{spec}</span>}
          </>
        );
      },
      csv: (row) => {
        const spec = containerSpecLabel(row.containerSize, row.containerType);
        if (!row.containerNumber && !spec) return '';
        return spec ? `${row.containerNumber} (${spec})` : row.containerNumber;
      },
    },
    {
      key: 'vehiclePlate',
      header: 'Biển số',
      filter: { kind: 'text', placeholder: 'Biển số' },
      render: (row) => (row.vehiclePlate ? <span className="font-semibold">{row.vehiclePlate}</span> : '—'),
      csv: (row) => row.vehiclePlate,
    },
    {
      key: 'receiverName',
      header: 'Người nhận',
      filter: { kind: 'text', placeholder: 'Người nhận' },
      render: (row) => row.receiverName || '—',
      csv: (row) => row.receiverName,
    },
    {
      key: 'issuedBy',
      header: 'Người cấp',
      render: (row) => row.issuedByName || '—',
      csv: (row) => row.issuedByName,
    },
    {
      key: 'issuedAt',
      header: 'Cấp lúc',
      sortKey: 'issuedAt',
      render: (row) => <span className="whitespace-nowrap">{formatVietnamDateTime(row.issuedAt)}</span>,
      csv: (row) => dateCsv(row.issuedAt),
    },
    {
      key: 'expiresAt',
      header: 'Hết hạn',
      sortKey: 'expiresAt',
      render: (row) =>
        isPastExpiry(row, now) ? (
          <span className="whitespace-nowrap font-semibold text-rose-700">
            {formatVietnamDateTime(row.expiresAt)}
            <span className="block">Quá hạn</span>
          </span>
        ) : (
          <span className="whitespace-nowrap">{formatVietnamDateTime(row.expiresAt)}</span>
        ),
      csv: (row) => dateCsv(row.expiresAt),
    },
    {
      key: 'usedAt',
      header: 'Dùng lúc',
      sortKey: 'usedAt',
      render: (row) => <span className="whitespace-nowrap">{formatVietnamDateTime(row.usedAt)}</span>,
      csv: (row) => dateCsv(row.usedAt),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => gatePassStatusLabel(row, now),
      csv: (row) => gatePassStatusLabel(row, now),
    },
  ];
}
