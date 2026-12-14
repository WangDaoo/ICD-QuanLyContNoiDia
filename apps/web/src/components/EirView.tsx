// apps/web/src/components/EirView.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Download, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { eirService, fetchEirPage, type EirDetail } from '../services/api/eir.service';
import type { EirRow } from '../services/mappers/eir-row.mapper';
import { hasWebPermission } from '../services/permissions';
import {
  CSV_TRUNCATED_NOTICE,
  csvColumnsOf,
  csvFileName,
  downloadCsv,
  exportAllPages,
  toCsv,
} from './data-table/csv';
import { DenseTable, type RowActionItem } from './data-table/DenseTable';
import { StatusTabs } from './data-table/StatusTabs';
import { TableNotice, type TableNoticeProps } from './data-table/TableNotice';
import { TablePager } from './data-table/TablePager';
import { toApiParams, toTableError } from './data-table/table-query';
import { useTableQuery } from './data-table/useTableQuery';
import { CreateSurveyEirDrawer } from './eir/CreateSurveyEirDrawer';
import { EirDetailDrawer } from './eir/EirDetailDrawer';
import { eirCode } from './eir/eir-labels';
import { EirPrintLayout } from './eir/EirPrintLayout';
import { EIR_COLUMNS, EIR_STATUS_OPTIONS, EIR_TABLE, eirRowTone, normalizeEirFilter } from './eir/eir-table';

type Drawer = { kind: 'detail'; eirId: string; initialDetail?: EirDetail } | { kind: 'create' };
type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

const DATE_INPUT = 'rounded border border-slate-300 px-2 py-1 text-sm';

export function EirView() {
  const { currentUser } = useApp();
  const table = useTableQuery(EIR_TABLE, fetchEirPage);
  const { patchState, reload } = table;
  const filters = table.state.filters;
  // The survey form looks the visit up through `GET /containers` (container.read).
  const canCreate = hasWebPermission(currentUser, 'eir.create') && hasWebPermission(currentUser, 'container.read');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const [printingId, setPrintingId] = useState<string | null>(null);
  // A new object per click, so printing the same record twice prints twice.
  const [printJob, setPrintJob] = useState<{ detail: EirDetail } | null>(null);
  const closeNotice = useCallback(() => setNotice(null), []);

  // Print once the layout below has rendered.
  useEffect(() => {
    if (printJob) window.print();
  }, [printJob]);

  const print = (detail: EirDetail) => setPrintJob({ detail });

  const printRow = async (row: EirRow) => {
    if (printingId) return;
    setPrintingId(row.id);
    try {
      print(await eirService.getEir(row.id));
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setPrintingId(null);
    }
  };

  const showContainerHistory = (containerNumber: string) => {
    setDrawer(null);
    patchState({ status: '', filters: { containerNumber } });
  };

  const onCreated = (detail: EirDetail) => {
    setNotice({
      tone: 'success',
      message: `Đã lập biên bản giám định ${eirCode(detail.id)} cho container ${detail.containerNumber ?? '—'}.`,
    });
    setDrawer({ kind: 'detail', eirId: detail.id, initialDetail: detail });
    reload();
  };

  const rowActions = (row: EirRow): RowActionItem[] => [
    { key: 'view', label: 'Xem', onSelect: () => setDrawer({ kind: 'detail', eirId: row.id }) },
    {
      key: 'print',
      label: printingId === row.id ? 'Đang chuẩn bị…' : 'In',
      onSelect: () => void printRow(row),
      disabled: printingId !== null,
    },
  ];

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows, truncated } = await exportAllPages(fetchEirPage, toApiParams(EIR_TABLE, table.state));
      downloadCsv(csvFileName(EIR_TABLE.view), toCsv(csvColumnsOf(EIR_COLUMNS), rows));
      if (truncated) setNotice({ tone: 'info', message: CSV_TRUNCATED_NOTICE });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
            <ClipboardCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
            Biên bản EIR
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-sm text-slate-600">
              Từ ngày
              <input
                type="date"
                className={DATE_INPUT}
                value={filters.fromDate ?? ''}
                max={filters.toDate || undefined}
                onChange={(event) => table.setFilter('fromDate', event.target.value)}
              />
            </label>
            <label className="flex items-center gap-1 text-sm text-slate-600">
              Đến ngày
              <input
                type="date"
                className={DATE_INPUT}
                value={filters.toDate ?? ''}
                min={filters.fromDate || undefined}
                onChange={(event) => table.setFilter('toDate', event.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={() => void exportCsv()}
              disabled={exporting}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? 'Đang xuất…' : 'Xuất CSV'}
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => setDrawer({ kind: 'create' })}
                className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Lập biên bản giám định
              </button>
            )}
          </div>
        </div>

        {notice && (
          <TableNotice tone={notice.tone} message={notice.message} action={notice.action} onClose={closeNotice} />
        )}

        <StatusTabs
          label="Loại biên bản"
          options={EIR_STATUS_OPTIONS}
          value={table.state.status}
          counts={table.meta?.statusCounts}
          onChange={table.setStatus}
        />

        <DenseTable
          caption="Danh sách biên bản EIR"
          columns={EIR_COLUMNS}
          rows={table.rows}
          rowKey={(row) => row.id}
          rowTone={eirRowTone}
          rowActions={rowActions}
          sortBy={table.state.sortBy}
          sortOrder={table.state.sortOrder}
          onSort={table.setSort}
          filters={filters}
          onFilterChange={(key, value) => table.setFilter(key, normalizeEirFilter(key, value))}
          onClearFilters={() => patchState({ filters: {} })}
          loading={table.loading}
          error={table.error}
          onRetry={reload}
          emptyText="Không có biên bản nào khớp bộ lọc."
        />

        {table.meta && (
          <TablePager
            page={table.state.page}
            pageSize={table.state.pageSize}
            total={table.meta.total}
            onPageChange={table.setPage}
            onPageSizeChange={table.setPageSize}
          />
        )}

        {drawer?.kind === 'detail' && (
          <EirDetailDrawer
            key={drawer.eirId}
            eirId={drawer.eirId}
            initialDetail={drawer.initialDetail}
            onClose={() => setDrawer(null)}
            onPrint={print}
            onShowContainerHistory={showContainerHistory}
          />
        )}
        {drawer?.kind === 'create' && <CreateSurveyEirDrawer onClose={() => setDrawer(null)} onCreated={onCreated} />}
      </div>

      {printJob && (
        <div className="hidden print:block">
          <EirPrintLayout detail={printJob.detail} />
        </div>
      )}
    </>
  );
}
