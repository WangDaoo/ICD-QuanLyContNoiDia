// apps/web/src/components/truck-visits/TruckVisitDetail.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';
import { RowDrawer } from '../data-table/RowDrawer';
import { TRUCK_VISIT_STATUS_LABELS, TRUCK_VISIT_TYPE_LABELS } from './truck-visits-table';

export interface TruckVisitDetailProps {
  row: TruckVisitRow;
  onClose: () => void;
  /** Omit when the user cannot open the EIR tab. The parent closes the drawer before navigating. */
  onOpenEir?: (containerNumber: string) => void;
}

export function TruckVisitDetail({ row, onClose, onOpenEir }: TruckVisitDetailProps) {
  const fields: readonly (readonly [string, string])[] = [
    ['Loại', TRUCK_VISIT_TYPE_LABELS[row.visitType]],
    ['Trạng thái', TRUCK_VISIT_STATUS_LABELS[row.status]],
    ['Biển số', row.vehiclePlate || '—'],
    ['Rơ-moóc', row.trailerPlate || '—'],
    ['Tài xế', row.driverName || '—'],
    ['SĐT', row.driverPhone || '—'],
    ['Hãng VC', row.transporterName || '—'],
    ['Làn', row.gateLane || '—'],
    ['Giờ hẹn', formatVietnamDateTime(row.appointmentAt)],
    ['Giờ đến', formatVietnamDateTime(row.arrivedAt)],
    ['Hoàn tất', formatVietnamDateTime(row.completedAt)],
  ];
  return (
    <RowDrawer title={`Chuyến ${row.visitCode}`} onClose={onClose}>
      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-sm">
        {fields.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-medium text-slate-800">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      <h4 className="mt-4 text-sm font-semibold text-slate-700">Container</h4>
      {row.containers.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">Chưa gắn container.</p>
      ) : (
        <ul className="mt-1 divide-y divide-slate-100 text-sm">
          {row.containers.map((container) => (
            <li key={container.containerVisitId} className="flex items-center justify-between py-1.5">
              <span className="font-mono">{container.containerNumber}</span>
              {onOpenEir && (
                <button
                  type="button"
                  aria-label={`Mở EIR ${container.containerNumber}`}
                  onClick={() => onOpenEir(container.containerNumber)}
                  className="rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  EIR
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </RowDrawer>
  );
}
