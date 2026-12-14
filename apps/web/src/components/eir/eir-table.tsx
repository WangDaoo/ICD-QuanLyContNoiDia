// apps/web/src/components/eir/eir-table.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import {
  EIR_CONDITION_CODES,
  EIR_TYPES,
  normalizeContainerNumber,
  type EirRow,
} from '../../services/mappers/eir-row.mapper';
import type { Column } from '../data-table/DenseTable';
import type { RowTone } from '../data-table/row-tone';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { CONDITION_LABELS, ConditionChip, EIR_TYPE_LABELS, SEAL_STATUS_LABELS, eirCode } from './eir-labels';

export const EIR_TABLE: TableConfig = {
  view: 'eir',
  statuses: EIR_TYPES,
  defaultStatus: '',
  filterKeys: ['containerNumber', 'conditionCode', 'fromDate', 'toDate'],
  sortKeys: ['createdAt', 'conditionCode'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
  statusParam: 'eirType',
};

export const EIR_STATUS_OPTIONS: readonly StatusTabOption[] = [
  { value: '', label: 'Tất cả' },
  ...EIR_TYPES.map((type) => ({ value: type, label: EIR_TYPE_LABELS[type] })),
];

const CONDITION_FILTER_OPTIONS = EIR_CONDITION_CODES.map((code) => ({ value: code, label: CONDITION_LABELS[code] }));

function sealText(row: EirRow): string {
  const status = SEAL_STATUS_LABELS[row.sealStatus];
  return row.sealNumber ? `${row.sealNumber} · ${status}` : status;
}

export const EIR_COLUMNS: readonly Column<EirRow>[] = [
  {
    key: 'code',
    header: 'Mã EIR',
    render: (row) => <span className="font-mono font-semibold text-slate-800">{eirCode(row.id)}</span>,
    csv: (row) => eirCode(row.id),
  },
  {
    key: 'eirType',
    header: 'Loại',
    render: (row) => EIR_TYPE_LABELS[row.eirType],
    csv: (row) => EIR_TYPE_LABELS[row.eirType],
  },
  {
    key: 'containerNumber',
    header: 'Container',
    render: (row) => <span className="font-mono">{row.containerNumber ?? '—'}</span>,
    csv: (row) => row.containerNumber ?? '',
    filter: { kind: 'text', placeholder: 'Số container' },
  },
  {
    key: 'conditionCode',
    header: 'Tình trạng',
    render: (row) => <ConditionChip code={row.conditionCode} />,
    csv: (row) => CONDITION_LABELS[row.conditionCode],
    sortKey: 'conditionCode',
    filter: { kind: 'select', options: CONDITION_FILTER_OPTIONS },
  },
  { key: 'seal', header: 'Seal', render: sealText, csv: sealText },
  {
    key: 'damageCount',
    header: 'Số hư hỏng',
    render: (row) => row.damageCount,
    csv: (row) => String(row.damageCount),
    className: 'text-right',
  },
  {
    key: 'createdByName',
    header: 'Người lập',
    render: (row) => row.createdByName ?? '—',
    csv: (row) => row.createdByName ?? '',
  },
  {
    key: 'createdAt',
    header: 'Thời gian',
    render: (row) => formatVietnamDateTime(row.createdAt),
    csv: (row) => (row.createdAt ? formatVietnamDateTime(row.createdAt) : ''),
    sortKey: 'createdAt',
  },
];

export function eirRowTone(row: EirRow): RowTone {
  return row.conditionCode === 'SOUND' ? 'neutral' : 'alert';
}

/** Container numbers are stored upper-case; the API accepts only `[A-Z0-9]`, ≤ 11. */
export function normalizeEirFilter(key: string, value: string): string {
  return key === 'containerNumber' ? normalizeContainerNumber(value) : value;
}
