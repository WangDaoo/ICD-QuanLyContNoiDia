// apps/web/src/components/trouble-gate/trouble-gate-table.tsx
import React from 'react';
import { Flag } from 'lucide-react';
import { formatVietnamDateTime } from '../../lib/time';
import type { HoldType, TroubleGateRow } from '../../services/mappers/trouble-gate-row.mapper';
import { CHECKPOINT_LABELS, CHECKPOINT_STAGE_LABELS, checkpointLabel } from '../../services/workflow';
import type { Column } from '../data-table/DenseTable';
import type { RowTone } from '../data-table/row-tone';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';

export const TROUBLE_GATE_TABLE: TableConfig = {
  view: 'trouble-gate',
  statuses: ['STUCK', 'READY', 'PRIORITY'],
  defaultStatus: 'STUCK',
  filterKeys: ['containerNumber', 'plate', 'checkpointCode'],
  sortKeys: ['troubleGateAt', 'priorityFlag'],
  defaultSort: { sortBy: 'troubleGateAt', sortOrder: 'desc' },
};

export const TROUBLE_GATE_STATUS_OPTIONS: readonly StatusTabOption[] = [
  { value: 'STUCK', label: 'Đang vướng' },
  { value: 'READY', label: 'Chờ giải phóng' },
  { value: 'PRIORITY', label: 'Ưu tiên' },
  { value: '', label: 'Tất cả' },
];

export const HOLD_LABEL: Record<HoldType, string> = {
  CUSTOMS: 'Hải quan',
  SHIPPING_LINE: 'Hãng tàu',
  DAMAGE: 'Hư hỏng',
  SECURITY: 'An ninh',
  DOCUMENT: 'Chứng từ',
  OTHER: 'Khác',
};

const HOLD_COLOR: Record<HoldType, string> = {
  CUSTOMS: 'bg-amber-100 text-amber-800 border-amber-200',
  SHIPPING_LINE: 'bg-blue-100 text-blue-800 border-blue-200',
  DAMAGE: 'bg-orange-100 text-orange-800 border-orange-200',
  SECURITY: 'bg-red-100 text-red-800 border-red-200',
  DOCUMENT: 'bg-purple-100 text-purple-800 border-purple-200',
  OTHER: 'bg-slate-100 text-slate-700 border-slate-200',
};

const CHECKPOINT_FILTER_OPTIONS = Object.entries(CHECKPOINT_LABELS).map(([value, label]) => ({ value, label }));

const MINUTE_MS = 60_000;

/** "2 giờ 15 phút" since `fromIso`; '—' when the time is missing or invalid. */
export function formatWaitDuration(fromIso: string, nowMs: number): string {
  const start = Date.parse(fromIso);
  if (Number.isNaN(start)) return '—';
  const minutes = Math.max(0, Math.floor((nowMs - start) / MINUTE_MS));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${minutes % 60} phút`;
  return `${minutes} phút`;
}

function truckText(row: TroubleGateRow): string {
  return [row.truckVisitCodes.join(', '), row.plates.join(', ')].filter(Boolean).join(' · ');
}

function holdText(row: TroubleGateRow): string {
  return row.holds.map((hold) => HOLD_LABEL[hold]).join(', ');
}

const DASH = <span className="text-slate-400">—</span>;

export function troubleGateColumns(nowMs: number): readonly Column<TroubleGateRow>[] {
  return [
    {
      key: 'containerNumber',
      header: 'Container',
      render: (row) => (
        <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800">
          {row.priorityFlag && <Flag className="h-3 w-3 text-amber-500" aria-label="Ưu tiên" />}
          {row.containerNumber}
        </span>
      ),
      csv: (row) => row.containerNumber,
      // The only column that shows the priority flag, so it carries that sort (spec §7.2).
      sortKey: 'priorityFlag',
      filter: { kind: 'text', placeholder: 'Số container' },
    },
    {
      key: 'plate',
      header: 'Chuyến xe/Biển số',
      render: (row) =>
        row.plates.length === 0 && row.truckVisitCodes.length === 0 ? (
          DASH
        ) : (
          <div className="leading-tight">
            <div className="font-mono">{row.plates.join(', ') || '—'}</div>
            {row.truckVisitCodes.length > 0 && (
              <div className="text-[11px] text-slate-500">{row.truckVisitCodes.join(', ')}</div>
            )}
          </div>
        ),
      csv: truckText,
      filter: { kind: 'text', placeholder: 'Biển số' },
    },
    {
      key: 'transporter',
      header: 'Hãng VC',
      render: (row) => row.transporterNames.join(', ') || DASH,
      csv: (row) => row.transporterNames.join(', '),
    },
    {
      key: 'checkpointCode',
      header: 'Lỗi kiểm tra',
      render: (row) =>
        row.openCases.length === 0 ? (
          DASH
        ) : (
          <ul className="space-y-0.5">
            {row.openCases.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-1">
                <span className="font-semibold text-slate-800">{checkpointLabel(item.checkpointCode)}</span>
                <span className="rounded bg-slate-100 px-1 text-[10px] font-semibold text-slate-600">
                  {CHECKPOINT_STAGE_LABELS[item.stage]}
                </span>
                {!item.overridable && (
                  <span className="rounded bg-red-100 px-1 text-[10px] font-bold text-red-700">Cần xử lý gốc</span>
                )}
              </li>
            ))}
          </ul>
        ),
      csv: (row) => row.openCases.map((item) => checkpointLabel(item.checkpointCode)).join('; '),
      filter: { kind: 'select', options: CHECKPOINT_FILTER_OPTIONS },
    },
    {
      key: 'holds',
      header: 'Hold đang có',
      render: (row) =>
        row.holds.length === 0 ? (
          DASH
        ) : (
          <div className="flex flex-wrap gap-1">
            {row.holds.map((hold) => (
              <span key={hold} className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${HOLD_COLOR[hold]}`}>
                {HOLD_LABEL[hold]}
              </span>
            ))}
          </div>
        ),
      csv: holdText,
    },
    {
      key: 'troubleGateAt',
      header: 'Vào sự cố lúc',
      render: (row) => formatVietnamDateTime(row.troubleGateAt),
      csv: (row) => (row.troubleGateAt ? formatVietnamDateTime(row.troubleGateAt) : ''),
      sortKey: 'troubleGateAt',
    },
    {
      key: 'wait',
      header: 'Thời gian chờ',
      render: (row) => formatWaitDuration(row.troubleGateAt, nowMs),
      csv: (row) => formatWaitDuration(row.troubleGateAt, nowMs),
    },
  ];
}

export function troubleGateRowTone(row: TroubleGateRow): RowTone {
  return row.openCases.length > 0 ? 'alert' : 'neutral';
}

/** Container numbers and plates are stored upper-case. */
export function normalizeTroubleGateFilter(key: string, value: string): string {
  return key === 'containerNumber' || key === 'plate' ? value.toUpperCase() : value;
}
