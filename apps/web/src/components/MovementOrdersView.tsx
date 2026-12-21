// apps/web/src/components/MovementOrdersView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Route } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavTabId } from '../navigation-modules';
import { fetchMovementOrderPage } from '../services/api/movement-orders.service';
import type { MovementOrderRow } from '../services/mappers/movement-order-row.mapper';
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
import { futureDateTimeError } from '../lib/order-deadline';
import { vietnamDateTimeInput, vietnamDateTimeToIso } from '../lib/time';
import {
  MOVEMENT_ORDER_ACTION_LABELS,
  movementOrderActions,
  type MovementOrderActionKind,
} from './movement-orders/movement-order-actions';
import { MovementOrderCreateForm } from './movement-orders/MovementOrderCreateForm';
import { MovementOrderDetail } from './movement-orders/MovementOrderDetail';
import {
  MOVEMENT_ORDERS_TABLE,
  MOVEMENT_ORDER_STATUS_OPTIONS,
  movementOrderColumns,
  movementOrderRowTone,
  normalizeMovementOrderFilter,
} from './movement-orders/movement-orders-table';

type Drawer = { kind: 'create' } | { kind: 'view'; row: MovementOrderRow };

interface PendingConfirm {
  kind: 'authorize' | 'cancel';
  row: MovementOrderRow;
}

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

export interface MovementOrdersViewProps {
  onNavigate?: (tab: NavTabId, contextId?: string) => void;
  targetVisitId?: string;
}

export function MovementOrdersView({ onNavigate, targetVisitId }: MovementOrdersViewProps) {
  const { currentUser, containerVisits, authorizeMovementOrder, cancelMovementOrder } = useApp();
  const table = useTableQuery(MOVEMENT_ORDERS_TABLE, fetchMovementOrderPage);
  const { patchState, reload } = table;
  const columns = useMemo(() => movementOrderColumns(), []);
  const canCreate = hasWebPermission(currentUser, 'movement_order.create');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const consumedTarget = useRef<string | undefined>(undefined);
  const closeNotice = useCallback(() => setNotice(null), []);

  // spec §2.2: targetVisitId → tìm containerNumber trong AppContext → patchState một lần
  useEffect(() => {
    if (!targetVisitId || consumedTarget.current === targetVisitId) return;
    const visit = containerVisits.find((v) => v.id === targetVisitId);
    if (!visit) return; // AppContext chưa tải xong, chưa đánh dấu để thử lại
    consumedTarget.current = targetVisitId;
    patchState({ status: '', filters: { containerNumber: visit.containerNumber } });
  }, [targetVisitId, containerVisits, patchState]);

  const actionFor = (
    kind: MovementOrderActionKind,
    row: MovementOrderRow,
  ): Pick<RowActionItem, 'onSelect' | 'tone'> => {
    if (kind === 'authorize') return { onSelect: () => setConfirm({ kind: 'authorize', row }) };
    if (kind === 'cancel') return { tone: 'danger', onSelect: () => setConfirm({ kind: 'cancel', row }) };
    if (kind === 'truck-visit')
      return { onSelect: () => onNavigate?.('truck-visits', row.containerVisitId) };
    return { onSelect: () => setDrawer({ kind: 'view', row }) };
  };

  const rowActions = (row: MovementOrderRow): RowActionItem[] =>
    movementOrderActions(row, currentUser).map((kind) => ({
      key: kind,
      label: MOVEMENT_ORDER_ACTION_LABELS[kind],
      ...actionFor(kind, row),
    }));

  const runConfirm = async (value: string) => {
    if (!confirm || confirmPending) return;
    const { kind, row } = confirm;
    setConfirmPending(true);
    try {
      const result =
        kind === 'authorize'
          ? await authorizeMovementOrder(row.id, vietnamDateTimeToIso(value) ?? undefined)
          : await cancelMovementOrder(row.id, value);
      setNotice(
        result.success
          ? {
              tone: 'success',
              message:
                kind === 'authorize'
                  ? `Đã duyệt lệnh ${row.code}.`
                  : `Đã huỷ lệnh ${row.code}.`,
            }
          : { tone: 'error', message: result.message },
      );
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
        fetchMovementOrderPage,
        toApiParams(MOVEMENT_ORDERS_TABLE, table.state),
      );
      downloadCsv(csvFileName('movement-orders'), toCsv(csvColumnsOf(columns), rows));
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
          <Route className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lệnh di chuyển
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
          {canCreate && (
            <button
              type="button"
              onClick={() => setDrawer({ kind: 'create' })}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo lệnh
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
        label="Trạng thái lệnh di chuyển"
        options={MOVEMENT_ORDER_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách lệnh di chuyển"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => movementOrderRowTone(row)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(k, v) => table.setFilter(k, normalizeMovementOrderFilter(k, v))}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có lệnh di chuyển nào khớp bộ lọc."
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
        <RowDrawer title="Tạo lệnh di chuyển" onClose={() => setDrawer(null)}>
          <MovementOrderCreateForm
            onCreated={(containerNumber) => {
              setDrawer(null);
              setNotice({
                tone: 'success',
                message: `Đã tạo lệnh cho container ${containerNumber}.`,
              });
              table.reload();
            }}
            onCancel={() => setDrawer(null)}
          />
        </RowDrawer>
      )}

      {drawer?.kind === 'view' && (
        <RowDrawer title={`Lệnh ${drawer.row.code}`} onClose={() => setDrawer(null)}>
          <MovementOrderDetail row={drawer.row} />
        </RowDrawer>
      )}

      {confirm?.kind === 'authorize' && (
        <ConfirmDialog
          title={`Duyệt lệnh ${confirm.row.code}?`}
          message={`Container ${confirm.row.containerNumber}. Sau khi duyệt có thể tạo chuyến xe.`}
          confirmLabel="Duyệt"
          input={{
            label: 'Hạn lệnh',
            type: 'datetime-local',
            required: true,
            initialValue: vietnamDateTimeInput(Date.now() + 24 * 60 * 60 * 1000),
            validate: (v) => futureDateTimeError(v),
          }}
          pending={confirmPending}
          onConfirm={(value) => void runConfirm(value)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm?.kind === 'cancel' && (
        <ConfirmDialog
          title={`Huỷ lệnh ${confirm.row.code}?`}
          message={
            confirm.row.status === 'AUTHORIZED'
              ? 'Lệnh đã duyệt sẽ bị thu hồi; container trở về trạng thái chờ để tạo lệnh mới. Lệnh đã huỷ không thể khôi phục.'
              : 'Lệnh đã huỷ không thể khôi phục.'
          }
          confirmLabel="Huỷ lệnh"
          tone="danger"
          input={{ label: 'Lý do huỷ', required: true, multiline: true, maxLength: 255 }}
          pending={confirmPending}
          onConfirm={(value) => void runConfirm(value)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
