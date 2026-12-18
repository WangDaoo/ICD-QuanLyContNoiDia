// apps/web/src/components/movement-orders/MovementOrderDetail.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';
import { MOVEMENT_ORDER_STATUS_LABELS, movementOrderOverdue } from './movement-orders-table';

export function MovementOrderDetail({ row, now }: { row: MovementOrderRow; now?: number }) {
  const overdue = movementOrderOverdue(row, now);
  const fields: readonly { label: string; value: React.ReactNode }[] = [
    { label: 'Mã lệnh', value: <span className="font-mono font-bold">{row.code}</span> },
    {
      label: 'Trạng thái',
      value: (
        <>
          {MOVEMENT_ORDER_STATUS_LABELS[row.status]}
          {overdue && (
            <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
              Quá hạn
            </span>
          )}
        </>
      ),
    },
    { label: 'Container', value: <span className="font-mono">{row.containerNumber || '—'}</span> },
    { label: 'Manifest', value: row.manifestNo || '—' },
    { label: 'MBL', value: row.mblNumber || '—' },
    { label: 'HBL', value: row.hblNumber || '—' },
    { label: 'Chủ hàng', value: row.consigneeName || '—' },
    { label: 'Người tạo', value: row.createdByName || '—' },
    { label: 'Tạo lúc', value: formatVietnamDateTime(row.createdAt) },
    { label: 'Người duyệt', value: row.authorizedByName || '—' },
    { label: 'Duyệt lúc', value: formatVietnamDateTime(row.authorizedAt) },
    { label: 'Hạn lệnh', value: formatVietnamDateTime(row.expiresAt) },
    ...(row.status === 'CANCELLED' ? [{ label: 'Lý do huỷ', value: row.cancelReason || '—' }] : []),
  ];
  return (
    <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
      {fields.map(({ label, value }) => (
        <React.Fragment key={label}>
          <dt className="text-slate-500">{label}</dt>
          <dd className="font-medium text-slate-800">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
