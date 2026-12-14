import React, { useEffect, useRef, useState } from 'react';
import { apiClient, tokenStorage } from '../services/api/client';
import { unwrapData } from '../services/mappers/api-response.mapper';
import {
  cellText,
  fieldLabel,
  reportRequest,
  reports,
  reportTables,
  toCsv,
  type DateRange,
  type ReportKind,
  type ReportRow,
  type ReportTable,
} from '../services/reports';
import { useApp } from '../context/AppContext';
import { canAccessWebTab } from '../services/permissions';
import type { NavTabId } from '../navigation-modules';

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const control = 'min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const localDate = (value: unknown) => {
  const text = cellText(value);
  return /^\d{4}-\d{2}-\d{2}T/.test(text)
    ? new Date(text).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
    : text;
};

export function ReportsView({
  active,
  onNavigate,
}: {
  active: boolean;
  onNavigate: (tab: NavTabId, id?: string) => void;
}) {
  const { currentUser } = useApp();
  const [kind, setKind] = useState<ReportKind>('gate');
  const [range, setRange] = useState<DateRange>(() => ({
    fromDate: today().slice(0, 7) + '-01',
    toDate: today(),
  }));
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; tables: ReportTable[] }>();
  const [failure, setFailure] = useState('');
  const [index, setIndex] = useState(0);
  const [group, setGroup] = useState<{ label: string; field: string; value: string }>();
  const [detail, setDetail] = useState<ReportRow>();
  const [exporting, setExporting] = useState(false);
  const exportBusy = useRef(false);
  const snapshot = kind === 'yard' || kind === 'debt';
  const invalid =
    !snapshot &&
    (!range.toDate ||
      (kind !== 'eod' && (!range.fromDate || range.fromDate > range.toDate)) ||
      range.toDate > today());
  const key = JSON.stringify([kind, range, currentUser.id]);
  const tables = result?.key === key ? result.tables : undefined;
  const baseTable = tables?.[index] ?? tables?.[0];
  const table =
    baseTable && group
      ? {
          ...baseTable,
          rows: baseTable.rows.filter((row) => {
            if (group.field === 'allocatedAt')
              return (
                new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
                  new Date(String(row.allocatedAt)),
                ) === group.value
              );
            if (group.field === 'consignee')
              return (
                typeof row.consignee === 'object' &&
                row.consignee !== null &&
                'id' in row.consignee &&
                row.consignee.id === group.value
              );
            return row[group.field] === group.value;
          }),
        }
      : baseTable;
  function drillGroup(row: ReportRow) {
    const target =
      typeof row.blockCode === 'string' && typeof row.count === 'number'
        ? { index: 0, field: 'blockCode', value: row.blockCode, label: row.blockCode }
        : typeof row.bucket === 'string'
          ? { index: 1, field: 'allocatedAt', value: row.bucket, label: row.bucket }
          : typeof row.consigneeId === 'string'
            ? {
                index: 0,
                field: 'consignee',
                value: row.consigneeId,
                label: cellText(row.consigneeName),
              }
            : typeof row.status === 'string' && typeof row.count === 'number'
              ? { index: 0, field: 'status', value: row.status, label: row.status }
              : undefined;
    if (!target) return;
    setIndex(target.index);
    setDetail(undefined);
    setGroup(target);
  }
  useEffect(() => {
    setDetail(undefined);
    setIndex(0);
    setGroup(undefined);
    setFailure('');
    setResult(undefined);
    if (!active || invalid) return;
    const abort = new AbortController();
    let timer: number;
    async function load() {
      const { path, params } = reportRequest(kind, range);
      try {
        const response = await apiClient.get(path, { params, signal: abort.signal });
        if (!abort.signal.aborted) {
          setResult({ key, tables: reportTables(kind, unwrapData(response)) });
          setDetail(undefined);
          setFailure('');
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          setResult(undefined);
          setFailure(error instanceof Error ? error.message : 'Không tải được báo cáo.');
        }
      } finally {
        if (!abort.signal.aborted) timer = window.setTimeout(poll, 300_000);
      }
    }
    function poll() {
      if (document.visibilityState === 'visible' && navigator.onLine) void load();
      else timer = window.setTimeout(poll, 300_000);
    }
    void load();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [active, invalid, key, retry]);
  const excel = async () => {
    if (exportBusy.current) return;
    const version = tokenStorage.getSessionVersion();
    exportBusy.current = true;
    setExporting(true);
    try {
      const blob = await apiClient.get<Blob>('/reports/export.xlsx', {
        params: { ...range, yardEodDate: range.toDate },
        responseType: 'blob',
      });
      if (version === tokenStorage.getSessionVersion())
        download(blob, 'ICD-' + range.fromDate + '-' + range.toDate + '.xlsx');
    } catch {
      setFailure('Không xuất được Excel. Kiểm tra kết nối và thử lại.');
    } finally {
      exportBusy.current = false;
      setExporting(false);
    }
  };
  const openEntity = (row: ReportRow) => {
    const tab =
      kind === 'handover'
        ? 'handovers'
        : kind === 'debt' || kind === 'revenue'
          ? 'billing'
          : 'containers';
    const id = kind === 'handover' ? row.id : row.containerVisitId;
    return typeof id === 'string' && canAccessWebTab(currentUser, tab) ? (
      <button className="underline text-blue-700" onClick={() => onNavigate(tab, id)}>
        Mở hồ sơ nghiệp vụ
      </button>
    ) : null;
  };
  return (
    <section className="space-y-4">
      <h2 className="text-page font-semibold">Báo cáo vận hành</h2>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="grid gap-1 text-sm">
          Báo cáo
          <select
            className={control}
            aria-label="Báo cáo"
            value={kind}
            onChange={(e) => setKind(e.target.value as ReportKind)}
          >
            {Object.entries(reports).map(([id, [label]]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!snapshot && kind !== 'eod' && (
          <label className="grid gap-1 text-sm">
            Từ ngày
            <input
              type="date"
              className={control}
              value={range.fromDate}
              max={range.toDate}
              onChange={(e) => setRange({ ...range, fromDate: e.target.value })}
            />
          </label>
        )}
        {!snapshot && (
          <label className="grid gap-1 text-sm">
            {kind === 'eod' ? 'Ngày chốt tồn' : 'Đến ngày'}
            <input
              type="date"
              max={today()}
              className={control}
              value={range.toDate}
              onChange={(e) => setRange({ ...range, toDate: e.target.value })}
            />
          </label>
        )}
        {snapshot && <p className="text-sm">Số liệu tại thời điểm truy vấn.</p>}
        <button className={control} disabled={invalid} onClick={() => setRetry((n) => n + 1)}>
          Tải lại
        </button>
      </div>
      {invalid && <p role="alert">Chọn khoảng ngày hợp lệ đến hôm nay.</p>}
      {failure && (
        <p role="alert" className="text-rose-800">
          {failure}
        </p>
      )}
      {!invalid && !table && !failure && <p role="status">Đang tải báo cáo…</p>}
      {table && (
        <div className="space-y-3 rounded-xl border bg-white p-4">
          <div className="flex flex-wrap items-center gap-3">
            {tables && tables.length > 1 && (
              <label className="text-sm">
                Chi tiết{' '}
                <select
                  className={control}
                  value={index}
                  onChange={(e) => {
                    setIndex(Number(e.target.value));
                    setDetail(undefined);
                    setGroup(undefined);
                  }}
                >
                  {tables.map((t, i) => (
                    <option key={t.name} value={i}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              className={control}
              onClick={() =>
                download(
                  new Blob(['\uFEFF', toCsv(table)], { type: 'text/csv;charset=utf-8' }),
                  'ICD-' + kind + '.csv',
                )
              }
            >
              Xuất bảng CSV
            </button>
            <button
              className={control}
              disabled={
                exporting ||
                !range.fromDate ||
                !range.toDate ||
                range.fromDate > range.toDate ||
                range.toDate > today()
              }
              onClick={() => void excel()}
            >
              {exporting ? 'Đang xuất…' : 'Xuất Excel tổng hợp'}
            </button>
          </div>
          {group && (
            <p>
              {group.label} ·{' '}
              <button
                className="underline"
                onClick={() => {
                  setGroup(undefined);
                  setDetail(undefined);
                }}
              >
                Xóa bộ lọc
              </button>
            </p>
          )}
          <h3 className="font-semibold">
            {table.name} ({table.rows.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {table.columns.map((c) => (
                    <th key={c} className="p-2">
                      {fieldLabel(c)}
                    </th>
                  ))}
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, i) => (
                  <tr key={i} className="border-t">
                    {table.columns.map((c) => (
                      <td key={c} className="p-2">
                        {localDate(row[c]) || '—'}
                      </td>
                    ))}
                    <td>
                      <button className="text-blue-700 underline" onClick={() => setDetail(row)}>
                        Xem chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.rows.length === 0 && <p>Không có dữ liệu cho lựa chọn này.</p>}
          {detail && (
            <section
              aria-label="Chi tiết dòng"
              className="rounded-lg border bg-slate-50 p-4 space-y-2"
            >
              <h4 className="font-semibold">Chi tiết dòng</h4>
              <dl className="grid gap-1">
                {table.columns.map((c) => (
                  <div key={c}>
                    <dt className="inline font-medium">{fieldLabel(c)} </dt>
                    <dd className="inline">{localDate(detail[c]) || '—'}</dd>
                  </div>
                ))}
              </dl>
              {openEntity(detail)}
              {(typeof detail.count === 'number' ||
                typeof detail.bucket === 'string' ||
                typeof detail.consigneeId === 'string') && (
                <button className="text-blue-700 underline" onClick={() => drillGroup(detail)}>
                  Xem các bản ghi trong nhóm
                </button>
              )}
              {kind === 'gate' && typeof detail.date === 'string' && (
                <button
                  className="underline"
                  onClick={() => {
                    setRange({ fromDate: String(detail.date), toDate: String(detail.date) });
                    setDetail(undefined);
                  }}
                >
                  Lọc hoạt động trong ngày
                </button>
              )}
              <button className="ml-3 underline" onClick={() => setDetail(undefined)}>
                Đóng chi tiết
              </button>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
