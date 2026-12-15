// apps/web/src/components/manifests/manifests-table.tsx
import React from 'react';
import type { Column } from '../data-table/DenseTable';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import type { ShippingLine } from '../../types';

export const MANIFESTS_TABLE: TableConfig = {
  view: 'manifests',
  statuses: ['DRAFT', 'SUBMITTED', 'CANCELLED', ''],
  defaultStatus: 'DRAFT',
  filterKeys: ['manifestNo', 'vessel', 'shippingLineId'],
  sortKeys: ['manifestNo', 'eta', 'createdAt'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export interface ManifestStatusOption {
  value: string;
  label: string;
}

export const MANIFEST_STATUS_OPTIONS: ManifestStatusOption[] = [
  { value: 'DRAFT', label: 'Nháp' },
  { value: 'SUBMITTED', label: 'Đã nộp' },
  { value: 'CANCELLED', label: 'Đã huỷ' },
  { value: '', label: 'Tất cả' },
];

/** Trim bộ lọc manifest (không in hoa — manifestNo có thể chứa ký tự thường). */
export function normalizeManifestFilter(value: string): string {
  return value.trim();
}

export function manifestColumns(shippingLines: Pick<ShippingLine, 'id' | 'name' | 'active'>[]): Column<ManifestRow>[] {
  const slOptions = shippingLines.map((sl) => ({ value: sl.id, label: sl.name }));
  return [
    {
      key: 'manifestNo',
      header: 'Số manifest',
      sortKey: 'manifestNo',
      filter: { kind: 'text', placeholder: 'Tìm số manifest...' },
      csv: (row) => row.manifestNo,
      render: (row) => (
        <span className="font-mono font-semibold text-sky-700">{row.manifestNo}</span>
      ),
    },
    {
      key: 'vessel',
      header: 'Tàu / Chuyến',
      filter: { kind: 'text', placeholder: 'Tìm tàu hoặc chuyến...' },
      csv: (row) => `${row.vesselName} / ${row.voyageNo}`,
      render: (row) => (
        <div>
          <div className="font-medium">{row.vesselName}</div>
          <div className="text-xs text-slate-500">{row.voyageNo}</div>
        </div>
      ),
    },
    {
      key: 'shippingLineId',
      header: 'Hãng tàu',
      filter: slOptions.length > 0
        ? { kind: 'select', options: [{ value: '', label: 'Tất cả' }, ...slOptions] }
        : undefined,
      csv: (row) => row.shippingLineName,
      render: (row) => <span>{row.shippingLineName}</span>,
    },
    {
      key: 'eta',
      header: 'ETA',
      sortKey: 'eta',
      csv: (row) => (row.eta ? new Date(row.eta).toLocaleDateString('vi-VN') : ''),
      render: (row) => (
        <span className="text-xs">
          {row.eta ? new Date(row.eta).toLocaleDateString('vi-VN') : '—'}
        </span>
      ),
    },
    {
      key: 'ports',
      header: 'Cảng xếp → dỡ',
      csv: (row) => `${row.portOfLoading} → ${row.portOfDischarge}`,
      render: (row) => (
        <div className="text-xs">
          <span>{row.portOfLoading}</span>
          <span className="text-slate-400 mx-1">→</span>
          <span>{row.portOfDischarge}</span>
        </div>
      ),
    },
    {
      key: 'masterBlCount',
      header: 'Số MBL',
      csv: (row) => String(row.masterBlCount),
      render: (row) => (
        <span className="font-semibold tabular-nums">{row.masterBlCount}</span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      csv: (row) => ({ DRAFT: 'Nháp', SUBMITTED: 'Đã nộp', CANCELLED: 'Đã huỷ' })[row.status] ?? row.status,
      render: (row) => {
        const tone = rowToneFor(row.status);
        const label: Record<string, string> = {
          DRAFT: 'Nháp',
          SUBMITTED: 'Đã nộp',
          CANCELLED: 'Đã huỷ',
        };
        const cls: Record<string, string> = {
          neutral: 'bg-slate-100 text-slate-700',
          done: 'bg-emerald-100 text-emerald-800',
          muted: 'bg-slate-100 text-slate-500',
        };
        return (
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${cls[tone] ?? cls.neutral}`}>
            {label[row.status] ?? row.status}
          </span>
        );
      },
    },
    {
      key: 'createdByName',
      header: 'Người tạo',
      csv: (row) => row.createdByName,
      render: (row) => <span className="text-xs">{row.createdByName}</span>,
    },
    {
      key: 'createdAt',
      header: 'Ngày tạo',
      sortKey: 'createdAt',
      csv: (row) => (row.createdAt ? new Date(row.createdAt).toLocaleDateString('vi-VN') : ''),
      render: (row) => (
        <span className="text-xs">
          {row.createdAt ? new Date(row.createdAt).toLocaleDateString('vi-VN') : '—'}
        </span>
      ),
    },
  ];
}

export function manifestRowTone(row: ManifestRow): RowTone {
  return rowToneFor(row.status);
}
