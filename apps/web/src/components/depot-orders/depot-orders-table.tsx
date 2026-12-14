// apps/web/src/components/depot-orders/depot-orders-table.tsx
import React from 'react';
import { isOverdue } from '../../lib/order-deadline';
import { formatVietnamDateTime } from '../../lib/time';
import {
  DEPOT_ORDER_STATUSES,
  type DepotOrderRow,
  type DepotOrderStatus,
  type WorkInstructionType,
} from '../../services/mappers/depot-order-row.mapper';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import { DEPOT_ORDER_ACTIVE_STATUSES } from './depot-order-actions';

export { DEPOT_ORDER_ACTIVE_STATUSES } from './depot-order-actions';

export const DEPOT_ORDERS_TABLE: TableConfig = {
  view: 'depot-orders',
  statuses: DEPOT_ORDER_STATUSES,
  defaultStatus: 'ACTIVE',
  filterKeys: ['referenceNumber', 'shippingLineId', 'orderType'],
  sortKeys: ['createdAt', 'dueDate', 'referenceNumber'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export const DEPOT_ORDER_STATUS_LABELS: Record<DepotOrderStatus, string> = {
  DRAFT: 'Nháp',
  ACTIVE: 'Đang thực hiện',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã huỷ',
};

export const DEPOT_ORDER_STATUS_OPTIONS: readonly StatusTabOption[] = [
  { value: 'DRAFT', label: 'Nháp' },
  { value: 'ACTIVE', label: 'Đang thực hiện' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã huỷ' },
  { value: '', label: 'Tất cả' },
];

export const WORK_INSTRUCTION_LABELS: Record<WorkInstructionType, string> = {
  MOVE: 'Di chuyển',
  INSPECT: 'Giám định/Kiểm tra',
  STRIP_STUFF: 'Rút/Đóng hàng',
  REPAIR: 'Sửa chữa',
  WASH: 'Vệ sinh',
  SURVEY: 'Khảo sát',
};

export function depotOrderRowTone(
  row: Pick<DepotOrderRow, 'status' | 'dueDate'>,
  now?: number,
): RowTone {
  if (isOverdue(row.status, row.dueDate, DEPOT_ORDER_ACTIVE_STATUSES, now)) return 'alert';
  return rowToneFor(row.status);
}

const dateCsv = (value: string | null): string => (value ? formatVietnamDateTime(value) : '');

export function depotOrderColumns(
  shippingLines: Array<{ id: string; name: string }> = [],
  now?: number,
): Column<DepotOrderRow>[] {
  return [
    {
      key: 'referenceNumber',
      header: 'Số tham chiếu',
      filter: { kind: 'text', placeholder: 'Số tham chiếu' },
      sortKey: 'referenceNumber',
      render: (row) => (
        <span className="font-mono font-semibold">
          {row.referenceNumber ?? row.code}
        </span>
      ),
      csv: (row) => row.referenceNumber ?? row.code,
    },
    {
      key: 'shippingLineId',
      header: 'Hãng tàu',
      filter: shippingLines.length > 0
        ? { kind: 'select', options: shippingLines.map((s) => ({ value: s.id, label: s.name })) }
        : undefined,
      render: (row) => row.shippingLineName || '—',
      csv: (row) => row.shippingLineName,
    },
    {
      key: 'orderType',
      header: 'Loại',
      filter: {
        kind: 'select',
        options: (Object.entries(WORK_INSTRUCTION_LABELS) as [WorkInstructionType, string][]).map(
          ([value, label]) => ({ value, label }),
        ),
      },
      render: (row) => WORK_INSTRUCTION_LABELS[row.orderType] ?? row.orderType,
      csv: (row) => WORK_INSTRUCTION_LABELS[row.orderType] ?? row.orderType,
    },
    {
      key: 'progress',
      header: 'Tiến độ',
      render: (row) => `${row.visitCount}/${row.quantity}`,
      csv: (row) => `${row.visitCount}/${row.quantity}`,
    },
    {
      key: 'dueDate',
      header: 'Hạn',
      sortKey: 'dueDate',
      render: (row) => {
        const overdue = isOverdue(row.status, row.dueDate, DEPOT_ORDER_ACTIVE_STATUSES, now);
        return (
          <>
            {formatVietnamDateTime(row.dueDate)}
            {overdue && (
              <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
                Quá hạn
              </span>
            )}
          </>
        );
      },
      csv: (row) => {
        const overdue = isOverdue(row.status, row.dueDate, DEPOT_ORDER_ACTIVE_STATUSES, now);
        if (!row.dueDate) return '';
        return overdue
          ? `${formatVietnamDateTime(row.dueDate)} (Quá hạn)`
          : dateCsv(row.dueDate);
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => DEPOT_ORDER_STATUS_LABELS[row.status],
      csv: (row) => DEPOT_ORDER_STATUS_LABELS[row.status],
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
