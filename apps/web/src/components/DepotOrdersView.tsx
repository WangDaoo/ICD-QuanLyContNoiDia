// apps/web/src/components/DepotOrdersView.tsx
import React, { useCallback, useMemo, useState } from 'react';
import { Building2, Download, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { depotOrdersService, fetchDepotOrderById, fetchDepotOrderPage } from '../services/api/depot-orders.service';
import type { DepotOrderRow } from '../services/mappers/depot-order-row.mapper';
import { hasWebPermission } from '../services/permissions';
import { ConfirmDialog } from './data-table/ConfirmDialog';
import {
  CSV_TRUNCATED_NOTICE,
  csvColumnsOf,
  csvFileName,
  downloadCsv,
  exportAllPages,
  toCsv,
} from './data-table/csv';
import { DenseTable, type RowActionItem } from './data-table/DenseTable';
import { RowDrawer } from './data-table/RowDrawer';
import { StatusTabs } from './data-table/StatusTabs';
import { TableNotice, type TableNoticeProps } from './data-table/TableNotice';
import { TablePager } from './data-table/TablePager';
import { toApiParams, toTableError } from './data-table/table-query';
import { useTableQuery } from './data-table/useTableQuery';
import {
  DEPOT_ORDER_ACTION_LABELS,
  depotOrderActions,
  type DepotOrderActionKind,
} from './depot-orders/depot-order-actions';
import { DepotOrderCreateForm } from './depot-orders/DepotOrderCreateForm';
import { DepotOrderDetail } from './depot-orders/DepotOrderDetail';
import {
  DEPOT_ORDERS_TABLE,
  DEPOT_ORDER_STATUS_OPTIONS,
  depotOrderColumns,
  depotOrderRowTone,
} from './depot-orders/depot-orders-table';

type Drawer =
  | { kind: 'create' }
  | { kind: 'view'; record: Record<string, unknown> };

interface PendingConfirm {
  kind: 'activate' | 'cancel';
  row: DepotOrderRow;
}

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

export function DepotOrdersView() {
  const { currentUser, shippingLines } = useApp();
  const table = useTableQuery(DEPOT_ORDERS_TABLE, fetchDepotOrderPage);
  const { patchState, reload } = table;
  const columns = useMemo(() => depotOrderColumns(shippingLines), [shippingLines]);
  const canManage = hasWebPermission(currentUser, 'depot_order.manage');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const closeNotice = useCallback(() => setNotice(null), []);

  const handleView = async (row: DepotOrderRow) => {
    try {
      const record = await fetchDepotOrderById(row.id);
      setDrawer({ kind: 'view', record });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    }
  };

  const actionFor = (
    kind: DepotOrderActionKind,
    row: DepotOrderRow,
  ): Pick<RowActionItem, 'onSelect' | 'tone'> => {
    if (kind === 'activate') return { onSelect: () => setConfirm({ kind: 'activate', row }) };
    if (kind === 'cancel') return { tone: 'danger', onSelect: () => setConfirm({ kind: 'cancel', row }) };
    return { onSelect: () => void handleView(row) };
  };

  const rowActions = (row: DepotOrderRow): RowActionItem[] =>
    depotOrderActions(row, currentUser).map((kind) => ({
      key: kind,
      label: DEPOT_ORDER_ACTION_LABELS[kind],
      ...actionFor(kind, row),
    }));

  const runConfirm = async (_value: string) => {
    if (!confirm || confirmPending) return;
    const { kind, row } = confirm;
    setConfirmPending(true);
    try {
      if (kind === 'activate') {
        await depotOrdersService.activate(row.id);
      } else {
        await depotOrdersService.cancel(row.id);
      }
      setNotice({
        tone: 'success',
        message: kind === 'activate'
          ? `Đã kích hoạt lệnh ${row.code}.`
          : `Đã huỷ lệnh ${row.code}.`,
      });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setConfirmPending(false);
      setConfirm(null);
      reload();
    }
  };

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows, truncated } = await exportAllPages(
        fetchDepotOrderPage,
        toApiParams(DEPOT_ORDERS_TABLE, table.state),
      );
      downloadCsv(csvFileName('depot-orders'), toCsv(csvColumnsOf(columns), rows));
      if (truncated) setNotice({ tone: 'info', message: CSV_TRUNCATED_NOTICE });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
          <Building2 className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lệnh kho depot
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={exporting}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Đang xuất…' : 'Xuất CSV'}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setDrawer({ kind: 'create' })}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              + Tạo lệnh depot
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice
          tone={notice.tone}
          message={notice.message}
          action={notice.action}
          onClose={closeNotice}
        />
      )}

      <StatusTabs
        label="Trạng thái lệnh kho depot"
        options={DEPOT_ORDER_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách lệnh kho depot"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => depotOrderRowTone(row)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(k, v) => table.setFilter(k, v)}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có lệnh kho depot nào khớp bộ lọc."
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

      {drawer?.kind === 'create' && (
        <RowDrawer title="Tạo lệnh depot" onClose={() => setDrawer(null)}>
          <DepotOrderCreateForm
            onCreated={() => {
              setDrawer(null);
              setNotice({ tone: 'success', message: 'Đã tạo lệnh kho depot.' });
              reload();
            }}
            onCancel={() => setDrawer(null)}
          />
        </RowDrawer>
      )}

      {drawer?.kind === 'view' && (
        <RowDrawer title="Chi tiết lệnh kho depot" onClose={() => setDrawer(null)}>
          <DepotOrderDetail record={drawer.record} />
        </RowDrawer>
      )}

      {confirm?.kind === 'activate' && (
        <ConfirmDialog
          key={confirm.row.id + '-activate'}
          title={`Kích hoạt lệnh ${confirm.row.code}?`}
          message={`Lệnh ${confirm.row.referenceNumber ?? confirm.row.code} sẽ chuyển sang trạng thái Đang thực hiện.`}
          confirmLabel="Kích hoạt"
          pending={confirmPending}
          onConfirm={(v) => void runConfirm(v)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm?.kind === 'cancel' && (
        <ConfirmDialog
          key={confirm.row.id + '-cancel'}
          title={`Huỷ lệnh ${confirm.row.code}?`}
          message={`Lệnh ${confirm.row.referenceNumber ?? confirm.row.code} sẽ bị huỷ và không thể khôi phục.`}
          confirmLabel="Huỷ lệnh"
          tone="danger"
          pending={confirmPending}
          onConfirm={(v) => void runConfirm(v)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
