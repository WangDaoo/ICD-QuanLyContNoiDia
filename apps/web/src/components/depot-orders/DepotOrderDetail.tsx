// apps/web/src/components/depot-orders/DepotOrderDetail.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import { asNumber, asOptionalString, asRecord, asRecords, asString } from '../../services/mappers/api-response.mapper';
import { WORK_INSTRUCTION_LABELS } from './depot-orders-table';

export function DepotOrderDetail({ record }: { record: Record<string, unknown> }) {
  const shippingLine = asRecord(record.shippingLine);
  const shippingLineName = asString(shippingLine.name) || '—';
  const orderTypeRaw = asString(record.orderType);
  // Ngoặc bắt buộc: trộn `??` với `||` không có ngoặc là lỗi cú pháp (TS5076).
  const orderTypeLabel =
    ((WORK_INSTRUCTION_LABELS as Record<string, string>)[orderTypeRaw] ?? orderTypeRaw) || '—';
  const quantity = asNumber(record.quantity, 0);
  const referenceNumber = asOptionalString(record.referenceNumber) ?? null;
  const dueDate = asOptionalString(record.dueDate) ?? null;
  const notes = asOptionalString(record.notes) ?? null;
  const createdAt = asString(record.createdAt);
  const visits = asRecords(record.visits);

  const fields: readonly { label: string; value: React.ReactNode }[] = [
    { label: 'Số tham chiếu', value: <span className="font-mono font-semibold">{referenceNumber ?? '—'}</span> },
    { label: 'Hãng tàu', value: shippingLineName },
    { label: 'Loại lệnh', value: orderTypeLabel },
    { label: 'Số lượng', value: quantity },
    { label: 'Hạn hoàn thành', value: formatVietnamDateTime(dueDate) },
    { label: 'Ghi chú', value: notes ?? '—' },
    { label: 'Ngày tạo', value: formatVietnamDateTime(createdAt) },
  ];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
        {fields.map(({ label, value }) => (
          <React.Fragment key={label}>
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-medium text-slate-800">{value}</dd>
          </React.Fragment>
        ))}
      </dl>

      <div>
        {/* Một chuỗi duy nhất: ghép `{n} chữ` sẽ bị renderToStaticMarkup chèn `<!-- -->` giữa các text node. */}
        <h4 className="mb-2 text-sm font-semibold text-slate-700">
          {`Container trong lệnh (${visits.length})`}
        </h4>
        {visits.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có container nào được gắn vào lệnh này.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded border border-slate-200 text-sm">
            {visits.map((visit) => {
              const container = asRecord(visit.container);
              const containerNumber = asString(container.containerNumber) || '—';
              const state = asString(visit.state);
              return (
                <li key={asString(visit.id)} className="flex items-center justify-between px-3 py-2">
                  <span className="font-mono font-semibold">{containerNumber}</span>
                  <span className="text-xs text-slate-500">{state}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
