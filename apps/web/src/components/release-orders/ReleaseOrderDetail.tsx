// apps/web/src/components/release-orders/ReleaseOrderDetail.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import type { ReleaseOrderItemRow, ReleaseOrderItemStatus, ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { RELEASE_ORDER_STATUS_LABELS, releaseOrderOverdue } from './release-orders-table';

export const RELEASE_ORDER_ITEM_STATUS_LABELS: Record<ReleaseOrderItemStatus, string> = {
  PENDING: 'Chờ',
  MATCHED: 'Đã khớp',
  CANCELLED: 'Đã huỷ',
};

export function ReleaseOrderDetail({ row, now }: { row: ReleaseOrderRow; now?: number }) {
  const overdue = releaseOrderOverdue(row, now);

  return (
    <div className="space-y-4 text-sm">
      <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
        <dt className="text-slate-500">Số tham chiếu</dt>
        <dd className="font-mono font-semibold text-slate-800">{row.reference}</dd>

        <dt className="text-slate-500">Chủ hàng</dt>
        <dd className="font-medium text-slate-800">{row.consigneeName || '—'}</dd>

        <dt className="text-slate-500">Trạng thái</dt>
        <dd className="font-medium text-slate-800">
          {RELEASE_ORDER_STATUS_LABELS[row.status]}
          {overdue && (
            <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
              Quá hạn
            </span>
          )}
        </dd>

        <dt className="text-slate-500">Hiệu lực đến</dt>
        <dd className="font-medium text-slate-800">{formatVietnamDateTime(row.validUntil)}</dd>

        <dt className="text-slate-500">Người duyệt</dt>
        <dd className="font-medium text-slate-800">{row.authorizedByName || '—'}</dd>

        <dt className="text-slate-500">Duyệt lúc</dt>
        <dd className="font-medium text-slate-800">{formatVietnamDateTime(row.authorizedAt)}</dd>

        <dt className="text-slate-500">Ngày tạo</dt>
        <dd className="font-medium text-slate-800">{formatVietnamDateTime(row.createdAt)}</dd>

        <dt className="text-slate-500">Ghi chú</dt>
        <dd className="font-medium text-slate-800">{row.notes || '—'}</dd>
      </dl>

      {row.items.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-slate-700">Dòng hàng</h4>
          <table className="min-w-full divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-500">Container</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-500">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {row.items.map((item: ReleaseOrderItemRow) => (
                <tr key={item.id}>
                  <td className="px-3 py-1.5 font-mono">{item.containerNumber || '—'}</td>
                  <td className="px-3 py-1.5">
                    {RELEASE_ORDER_ITEM_STATUS_LABELS[item.status] ?? item.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-slate-500">
            Đã khớp {row.matchedCount}/{row.itemCount}
          </p>
        </div>
      )}
    </div>
  );
}
