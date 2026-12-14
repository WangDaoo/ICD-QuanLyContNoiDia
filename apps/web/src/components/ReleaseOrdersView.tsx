// apps/web/src/components/ReleaseOrdersView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, PackageCheck, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { hasWebPermission } from '../services/permissions';
import {
  fetchReleaseOrderPage,
  fetchReleaseOrderRow,
  releaseOrdersService,
} from '../services/api/release-orders.service';
import type { ReleaseOrderRow } from '../services/mappers/release-order-row.mapper';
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
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { ReleaseOrderCreateForm } from './release-orders/ReleaseOrderCreateForm';
import { ReleaseOrderDetail } from './release-orders/ReleaseOrderDetail';
import {
  RELEASE_ORDER_ACTION_LABELS,
  releaseOrderActions,
} from './release-orders/release-order-actions';
import {
  RELEASE_ORDERS_TABLE,
  RELEASE_ORDER_STATUS_OPTIONS,
  normalizeReleaseOrderFilter,
  releaseOrderColumns,
  releaseOrderRowTone,
} from './release-orders/release-orders-table';

export const RELEASE_ORDER_NOT_FOUND = 'Không tìm thấy lệnh xuất hàng.';

type Drawer = { kind: 'view'; row: ReleaseOrderRow } | { kind: 'create' };

interface PendingConfirm {
  kind: 'authorize' | 'cancel';
  row: ReleaseOrderRow;
}

type Notice = Pick<TableNoticeProps, 'tone' | 'message'>;

interface ReleaseOrdersViewProps {
  targetReleaseOrderId?: string;
}

export function ReleaseOrdersView({ targetReleaseOrderId }: ReleaseOrdersViewProps) {
  const { currentUser, consignees } = useApp();
  const table = useTableQuery(RELEASE_ORDERS_TABLE, fetchReleaseOrderPage);
  const { reload } = table;
  const showConsignee = !currentUser.consigneeId && consignees.length > 0;
  const columns = useMemo(
    () => releaseOrderColumns(consignees, { showConsignee }),
    [consignees, showConsignee],
  );

  const canCreate = hasWebPermission(currentUser, 'release_order.create');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const consumedTarget = useRef<string | undefined>(undefined);
  const closeNotice = useCallback(() => setNotice(null), []);

  // §2.3: open view drawer for a specific release order navigated from work-queue
  useEffect(() => {
    if (!targetReleaseOrderId || consumedTarget.current === targetReleaseOrderId) return;
    consumedTarget.current = targetReleaseOrderId;
    let cancelled = false;
    fetchReleaseOrderRow(targetReleaseOrderId)
      .then((row) => {
        if (!cancelled) setDrawer({ kind: 'view', row });
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          const err = reason as { status?: number };
          setNotice({
            tone: 'error',
            message: err.status === 404 ? RELEASE_ORDER_NOT_FOUND : toTableError(reason).message,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [targetReleaseOrderId]);

  const rowActions = (row: ReleaseOrderRow): RowActionItem[] =>
    releaseOrderActions(row, currentUser).map((kind) => ({
      key: kind,
      label: RELEASE_ORDER_ACTION_LABELS[kind],
      tone: kind === 'cancel' ? ('danger' as const) : undefined,
      onSelect: () => {
        if (kind === 'authorize') setConfirm({ kind: 'authorize', row });
        else if (kind === 'cancel') setConfirm({ kind: 'cancel', row });
        else setDrawer({ kind: 'view', row });
      },
    }));

  const runConfirm = async () => {
    if (!confirm || confirmPending) return;
    const { kind, row } = confirm;
    setConfirmPending(true);
    try {
      if (kind === 'authorize') {
        await releaseOrdersService.authorize(row.id);
        setNotice({ tone: 'success', message: `Đã duyệt lệnh xuất ${row.reference}.` });
      } else {
        await releaseOrdersService.cancel(row.id);
        setNotice({ tone: 'success', message: `Đã huỷ lệnh xuất ${row.reference}.` });
      }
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
        fetchReleaseOrderPage,
        toApiParams(RELEASE_ORDERS_TABLE, table.state),
      );
      downloadCsv(csvFileName('release-orders'), toCsv(csvColumnsOf(columns), rows));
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
          <PackageCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lệnh xuất hàng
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
              Tạo lệnh xuất
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice tone={notice.tone} message={notice.message} onClose={closeNotice} />
      )}

      <ReadOnlyNotice writePermissions={['release_order.create', 'release_order.authorize']} />

      <StatusTabs
        label="Trạng thái lệnh xuất hàng"
        options={RELEASE_ORDER_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách lệnh xuất hàng"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => releaseOrderRowTone(row)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(key, value) =>
          table.setFilter(key, normalizeReleaseOrderFilter(key, value))
        }
        onClearFilters={() => table.patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có lệnh xuất hàng nào khớp bộ lọc."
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

      {drawer?.kind === 'view' && (
        <RowDrawer
          title={`Lệnh xuất ${drawer.row.reference}`}
          onClose={() => setDrawer(null)}
        >
          <ReleaseOrderDetail row={drawer.row} />
        </RowDrawer>
      )}

      {drawer?.kind === 'create' && (
        <ReleaseOrderCreateForm
          onCreated={({ reference }) => {
            setDrawer(null);
            setNotice({ tone: 'success', message: `Đã tạo lệnh xuất ${reference}.` });
            reload();
          }}
          onCancel={() => setDrawer(null)}
        />
      )}

      {confirm?.kind === 'authorize' && (
        <ConfirmDialog
          title={`Duyệt lệnh xuất ${confirm.row.reference}?`}
          message={`${confirm.row.itemCount} container, chủ hàng ${confirm.row.consigneeName || '—'}.`}
          confirmLabel="Duyệt"
          pending={confirmPending}
          onConfirm={() => void runConfirm()}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm?.kind === 'cancel' && (
        <ConfirmDialog
          title={`Huỷ lệnh xuất ${confirm.row.reference}?`}
          message="Lệnh đã huỷ không thể khôi phục."
          confirmLabel="Huỷ lệnh"
          tone="danger"
          pending={confirmPending}
          onConfirm={() => void runConfirm()}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
