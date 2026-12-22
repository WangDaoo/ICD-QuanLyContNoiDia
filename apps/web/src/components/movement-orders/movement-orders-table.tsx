// apps/web/src/components/movement-orders/movement-orders-table.tsx
import React from 'react';
import { isOverdue } from '../../lib/order-deadline';
import { formatVietnamDateTime } from '../../lib/time';
import {
  MOVEMENT_ORDER_STATUSES,
  type MovementOrderRow,
} from '../../services/mappers/movement-order-row.mapper';
import type { MovementOrderStatus } from '../../types';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import { MOVEMENT_ORDER_ACTIVE_STATUSES } from './movement-order-actions';

export { MOVEMENT_ORDER_ACTIVE_STATUSES } from './movement-order-actions';

export const MOVEMENT_ORDERS_TABLE: TableConfig = {
  view: 'movement-orders',
  statuses: MOVEMENT_ORDER_STATUSES,
  defaultStatus: 'DRAFT',
  filterKeys: ['containerNumber', 'manifestNo', 'hblNumber', 'consigneeName'],
  sortKeys: ['createdAt', 'expiresAt', 'authorizedAt'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export const MOVEMENT_ORDER_STATUS_LABELS: Record<MovementOrderStatus, string> = {
  DRAFT: 'Nháp',
  AUTHORIZED: 'Đã duyệt',
  EXPIRED: 'Hết hạn',
  CANCELLED: 'Đã huỷ',
};

export function movementOrderSummary(order: { orderCode: string; status: MovementOrderStatus }): string {
  return `${order.orderCode} · ${MOVEMENT_ORDER_STATUS_LABELS[order.status]}`;
}

export const MOVEMENT_ORDER_STATUS_OPTIONS: readonly StatusTabOption[] = [
  ...MOVEMENT_ORDER_STATUSES.map((status) => ({
    value: status,
    label: MOVEMENT_ORDER_STATUS_LABELS[status],
  })),
  { value: '', label: 'Tất cả' },
];

const UPPERCASE_FILTERS: ReadonlySet<string> = new Set(['containerNumber']);

/** Container number được lưu in hoa; in hoa trước khi gửi lên API (spec §4.2). */
export function normalizeMovementOrderFilter(key: string, value: string): string {
  return UPPERCASE_FILTERS.has(key) ? value.toUpperCase() : value;
}

export function movementOrderOverdue(
  row: Pick<MovementOrderRow, 'status' | 'expiresAt'>,
  now?: number,
): boolean {
  return isOverdue(row.status, row.expiresAt, MOVEMENT_ORDER_ACTIVE_STATUSES, now);
}

export function movementOrderRowTone(row: MovementOrderRow, now?: number): RowTone {
  return movementOrderOverdue(row, now) ? 'alert' : rowToneFor(row.status);
}

const dateCsv = (value: string | null): string => (value ? formatVietnamDateTime(value) : '');

export function movementOrderColumns(now?: number): Column<MovementOrderRow>[] {
  return [
    {
      key: 'code',
      header: 'Mã lệnh',
      render: (row) => <span className="font-mono font-semibold">{row.code}</span>,
      csv: (row) => row.code,
    },
    {
      key: 'containerNumber',
      header: 'Container',
      filter: { kind: 'text', placeholder: 'Số container' },
      className: 'font-mono',
      render: (row) => row.containerNumber,
      csv: (row) => row.containerNumber,
    },
    {
      key: 'manifestNo',
      header: 'Manifest',
      filter: { kind: 'text', placeholder: 'Số manifest' },
      render: (row) => row.manifestNo || '—',
      csv: (row) => row.manifestNo,
    },
    {
      key: 'hblNumber',
      header: 'HBL',
      filter: { kind: 'text', placeholder: 'Số HBL' },
      render: (row) => row.hblNumber || '—',
      csv: (row) => row.hblNumber,
    },
    {
      key: 'consigneeName',
      header: 'Chủ hàng',
      filter: { kind: 'text', placeholder: 'Chủ hàng' },
      render: (row) => row.consigneeName || '—',
      csv: (row) => row.consigneeName,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => MOVEMENT_ORDER_STATUS_LABELS[row.status],
      csv: (row) => MOVEMENT_ORDER_STATUS_LABELS[row.status],
    },
    {
      key: 'createdAt',
      header: 'Tạo lúc',
      sortKey: 'createdAt',
      render: (row) => formatVietnamDateTime(row.createdAt),
      csv: (row) => dateCsv(row.createdAt),
    },
    {
      key: 'expiresAt',
      header: 'Hết hạn',
      sortKey: 'expiresAt',
      render: (row) => {
        const overdue = movementOrderOverdue(row, now);
        return (
          <>
            {formatVietnamDateTime(row.expiresAt)}
            {overdue && (
              <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
                Quá hạn
              </span>
            )}
          </>
        );
      },
      csv: (row) => {
        if (!row.expiresAt) return '';
        const overdue = movementOrderOverdue(row, now);
        return overdue
          ? `${formatVietnamDateTime(row.expiresAt)} (Quá hạn)`
          : formatVietnamDateTime(row.expiresAt);
      },
    },
    {
      key: 'authorizedAt',
      header: 'Duyệt bởi',
      sortKey: 'authorizedAt',
      render: (row) => (
        <>
          <span>{row.authorizedByName || '—'}</span>
          {row.authorizedAt && (
            <span className="block text-slate-500">{formatVietnamDateTime(row.authorizedAt)}</span>
          )}
        </>
      ),
      csv: (row) =>
        [
          row.authorizedByName,
          row.authorizedAt ? formatVietnamDateTime(row.authorizedAt) : '',
        ]
          .filter(Boolean)
          .join(' - '),
    },
  ];
}
