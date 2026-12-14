// apps/web/src/components/release-orders/release-orders-table.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import { isOverdue } from '../../lib/order-deadline';
import {
  RELEASE_ORDER_STATUSES,
  type ReleaseOrderRow,
} from '../../services/mappers/release-order-row.mapper';
import type { ReleaseOrderStatus } from '../../types';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import { containerNumbersLabel } from '../truck-visits/container-numbers';
import { RELEASE_ORDER_ACTIVE_STATUSES } from './release-order-actions';

export const RELEASE_ORDERS_TABLE: TableConfig = {
  view: 'release-orders',
  statuses: RELEASE_ORDER_STATUSES,
  defaultStatus: 'PENDING',
  filterKeys: ['referenceNumber', 'consigneeId', 'containerNumber'],
  sortKeys: ['referenceNumber', 'validUntil', 'authorizedAt', 'createdAt'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export const RELEASE_ORDER_STATUS_LABELS: Record<ReleaseOrderStatus, string> = {
  PENDING: 'Chờ duyệt',
  AUTHORIZED: 'Đã duyệt',
  FULFILLED: 'Hoàn thành',
  CANCELLED: 'Đã huỷ',
};

export const RELEASE_ORDER_STATUS_OPTIONS: readonly StatusTabOption[] = [
  ...RELEASE_ORDER_STATUSES.map((status) => ({
    value: status,
    label: RELEASE_ORDER_STATUS_LABELS[status],
  })),
  { value: '', label: 'Tất cả' },
];

const UPPERCASE_FILTERS_RO: ReadonlySet<string> = new Set(['containerNumber']);

/** containerNumber được chuẩn hoá uppercase để khớp với cách lưu trong DB. */
export function normalizeReleaseOrderFilter(key: string, value: string): string {
  return UPPERCASE_FILTERS_RO.has(key) ? value.toUpperCase() : value;
}

export function releaseOrderOverdue(
  row: Pick<ReleaseOrderRow, 'status' | 'validUntil'>,
  now?: number,
): boolean {
  return isOverdue(row.status, row.validUntil, RELEASE_ORDER_ACTIVE_STATUSES, now);
}

export function releaseOrderRowTone(row: ReleaseOrderRow, now?: number): RowTone {
  if (releaseOrderOverdue(row, now)) return 'alert';
  return rowToneFor(row.status);
}

const dateCsv = (value: string | null): string => (value ? formatVietnamDateTime(value) : '');

export function releaseOrderColumns(
  consignees: readonly { id: string; name: string }[],
  options: { showConsignee: boolean },
  now?: number,
): Column<ReleaseOrderRow>[] {
  const consigneeOptions = consignees.map((c) => ({ value: c.id, label: c.name }));

  const consigneeColumn: Column<ReleaseOrderRow> = {
    key: 'consigneeId',
    header: 'Chủ hàng',
    filter: { kind: 'select', options: consigneeOptions },
    render: (row) => row.consigneeName || '—',
    csv: (row) => row.consigneeName,
  };

  return [
    {
      key: 'referenceNumber',
      header: 'Số tham chiếu',
      filter: { kind: 'text', placeholder: 'Số tham chiếu' },
      sortKey: 'referenceNumber',
      render: (row) => <span className="font-mono font-semibold">{row.reference}</span>,
      csv: (row) => row.reference,
    },
    ...(options.showConsignee ? [consigneeColumn] : []),
    {
      key: 'containerNumber',
      header: 'Container',
      filter: { kind: 'text', placeholder: 'Số container' },
      render: (row) => (
        <span title={row.containerNumbers.join(', ')}>
          {containerNumbersLabel(row.containerNumbers)}
        </span>
      ),
      csv: (row) => row.containerNumbers.join(' '),
    },
    {
      key: 'matched',
      header: 'Đã khớp',
      render: (row) => `${row.matchedCount}/${row.itemCount}`,
      csv: (row) => `${row.matchedCount}/${row.itemCount}`,
    },
    {
      key: 'validUntil',
      header: 'Hiệu lực đến',
      sortKey: 'validUntil',
      render: (row) => (
        <>
          {row.validUntil ? formatVietnamDateTime(row.validUntil) : '—'}
          {releaseOrderOverdue(row, now) && (
            <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
              Quá hạn
            </span>
          )}
        </>
      ),
      csv: (row) => {
        const date = dateCsv(row.validUntil);
        return releaseOrderOverdue(row, now) ? `${date} (Quá hạn)` : date;
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => RELEASE_ORDER_STATUS_LABELS[row.status],
      csv: (row) => RELEASE_ORDER_STATUS_LABELS[row.status],
    },
    {
      key: 'authorizedAt',
      header: 'Duyệt bởi',
      sortKey: 'authorizedAt',
      render: (row) => (
        <>
          <span>{row.authorizedByName || '—'}</span>
          {row.authorizedAt && (
            <span className="block text-slate-500">
              {formatVietnamDateTime(row.authorizedAt)}
            </span>
          )}
        </>
      ),
      csv: (row) =>
        [row.authorizedByName, dateCsv(row.authorizedAt)].filter(Boolean).join(' - '),
    },
    {
      key: 'createdAt',
      header: 'Ngày tạo',
      sortKey: 'createdAt',
      render: (row) => formatVietnamDateTime(row.createdAt),
      csv: (row) => dateCsv(row.createdAt),
    },
  ];
}
