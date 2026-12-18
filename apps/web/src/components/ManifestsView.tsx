// apps/web/src/components/ManifestsView.tsx
import React, { useCallback, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { hasWebPermission } from '../services/permissions';
import { fetchManifestPage } from '../services/api/manifests.service';
import { MANIFEST_STATUS_OPTIONS, MANIFESTS_TABLE, manifestColumns, manifestRowTone, normalizeManifestFilter } from './manifests/manifests-table';
import { manifestActions, MANIFEST_ACTION_LABELS } from './manifests/manifest-actions';
import { ManifestDetail } from './manifests/ManifestDetail';
import { ManifestCreateForm } from './manifests/ManifestCreateForm';
import { DenseTable } from './data-table/DenseTable';
import { StatusTabs } from './data-table/StatusTabs';
import { TablePager } from './data-table/TablePager';
import { TableNotice } from './data-table/TableNotice';
import { RowDrawer } from './data-table/RowDrawer';
import { ConfirmDialog } from './data-table/ConfirmDialog';
import { useTableQuery } from './data-table/useTableQuery';
import {
  CSV_TRUNCATED_NOTICE,
  csvColumnsOf,
  csvFileName,
  downloadCsv,
  exportAllPages,
  toCsv,
} from './data-table/csv';
import { toApiParams, toTableError } from './data-table/table-query';
import type { ManifestRow } from '../services/mappers/manifest-row.mapper';
import type { RowActionItem } from './data-table/DenseTable';

type DialogState =
  | null
  | { kind: 'submit'; row: ManifestRow }
  | { kind: 'cancel'; row: ManifestRow };

type DrawerState =
  | null
  | { kind: 'detail'; row: ManifestRow }
  | { kind: 'create' };

export const ManifestsView: React.FC = () => {
  const {
    currentUser,
    shippingLines,
    consignees,
    clearingAgents,
    addManifest,
    addMasterBl,
    addHouseBl,
    submitManifest,
    cancelManifest,
  } = useApp();

  const can = (p: string) => hasWebPermission(currentUser, p);

  const { state, rows, meta, loading, error, setStatus, setFilter, patchState, setSort, setPage, setPageSize, reload } =
    useTableQuery(MANIFESTS_TABLE, fetchManifestPage);

  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleFilter = useCallback((key: string, value: string) => {
    setFilter(key, normalizeManifestFilter(value));
  }, [setFilter]);

  const columns = useMemo(() => manifestColumns(shippingLines), [shippingLines]);

  const rowActions = useCallback((row: ManifestRow): RowActionItem[] => {
    return manifestActions(row, currentUser).map((kind) => ({
      key: kind,
      label: MANIFEST_ACTION_LABELS[kind],
      tone: kind === 'cancel' ? 'danger' : 'default',
      onSelect: () => {
        if (kind === 'submit') setDialog({ kind: 'submit', row });
        else if (kind === 'cancel') setDialog({ kind: 'cancel', row });
        else if (kind === 'view') setDrawer({ kind: 'detail', row });
      },
    }));
  }, [currentUser]);

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows: allRows, truncated } = await exportAllPages(fetchManifestPage, toApiParams(MANIFESTS_TABLE, state));
      downloadCsv(csvFileName(MANIFESTS_TABLE.view), toCsv(csvColumnsOf(columns), allRows));
      if (truncated) setNotice({ tone: 'info', message: CSV_TRUNCATED_NOTICE });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setExporting(false);
    }
  };

  const statusOptions = MANIFEST_STATUS_OPTIONS;

  const closeDialog = () => setDialog(null);
  const closeDrawer = () => setDrawer(null);

  const showSuccess = (message: string) => { setNotice({ tone: 'success', message }); reload(); };
  const showError = (message: string) => { setNotice({ tone: 'error', message }); reload(); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={exporting}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {exporting ? 'Đang xuất…' : 'Xuất CSV'}
          </button>
          {can('manifest.create') && (
            <button
              type="button"
              onClick={() => setDrawer({ kind: 'create' })}
              className="rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 transition"
            >
              + Tạo manifest
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice
          tone={notice.tone}
          message={notice.message}
          onClose={() => setNotice(null)}
        />
      )}

      <StatusTabs
        label="Trạng thái manifest"
        options={statusOptions}
        value={state.status}
        counts={meta?.statusCounts ?? {}}
        onChange={setStatus}
      />

      <DenseTable
        caption="Danh sách manifest"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        emptyText="Không có manifest nào khớp bộ lọc."
        sortBy={state.sortBy}
        sortOrder={state.sortOrder}
        onSort={setSort}
        filters={state.filters}
        onFilterChange={handleFilter}
        onClearFilters={() => patchState({ filters: {} })}
        rowTone={manifestRowTone}
        rowActions={rowActions}
        onRetry={reload}
      />

      {meta && (
        <TablePager
          total={meta.total}
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      )}

      {drawer?.kind === 'detail' && (
        <RowDrawer title={`Manifest ${drawer.row.manifestNo}`} onClose={closeDrawer}>
          <ManifestDetail
            manifest={drawer.row}
            user={currentUser}
            shippingLines={shippingLines}
            consignees={consignees}
            clearingAgents={clearingAgents}
            addMasterBl={(mId, mblNo, sl) =>
              addMasterBl(mId, mblNo, sl).then((r) => ({
                success: r.success,
                data: r.data,
                error: r.success ? undefined : r.message,
              }))
            }
            addHouseBl={(mId, mblId, payload) =>
              addHouseBl(mId, mblId, {
                hblNumber: payload.hblNumber,
                consigneeName: payload.consigneeId,
                clearingAgentName: payload.clearingAgentId,
                cargoDescription: payload.cargoDescription,
                grossWeightKg: payload.grossWeightKg,
                packageCount: payload.packageCount,
              }).then((r) => ({
                success: r.success,
                data: r.data,
                error: r.success ? undefined : r.message,
              }))
            }
            onReload={reload}
            onClose={closeDrawer}
          />
        </RowDrawer>
      )}

      {drawer?.kind === 'create' && (
        <RowDrawer title="Tạo Manifest mới" onClose={closeDrawer}>
          <ManifestCreateForm
            shippingLines={shippingLines}
            addManifest={addManifest}
            onSuccess={() => { closeDrawer(); showSuccess('Đã tạo manifest thành công.'); }}
            onCancel={closeDrawer}
          />
        </RowDrawer>
      )}

      {dialog?.kind === 'submit' && (
        <ConfirmDialog
          title="Nộp manifest"
          message={`Nộp manifest ${dialog.row.manifestNo}? Sau khi nộp sẽ không sửa được nữa.`}
          confirmLabel="Nộp"
          pending={submitting}
          onConfirm={async () => {
            setSubmitting(true);
            try {
              const result = await submitManifest(dialog.row.id);
              closeDialog();
              if (result.success) showSuccess(`Đã nộp manifest ${dialog.row.manifestNo}.`);
              else showError(result.message || 'Lỗi khi nộp manifest.');
            } finally {
              setSubmitting(false);
            }
          }}
          onCancel={closeDialog}
        />
      )}

      {dialog?.kind === 'cancel' && (
        <ConfirmDialog
          title="Huỷ manifest"
          message={`Huỷ manifest ${dialog.row.manifestNo}? Thao tác này không thể hoàn tác.`}
          confirmLabel="Xác nhận huỷ"
          tone="danger"
          pending={submitting}
          onConfirm={async () => {
            setSubmitting(true);
            try {
              const result = await cancelManifest(dialog.row.id, '');
              closeDialog();
              if (result.success) showSuccess(`Đã huỷ manifest ${dialog.row.manifestNo}.`);
              else showError(result.message || 'Lỗi khi huỷ manifest.');
            } finally {
              setSubmitting(false);
            }
          }}
          onCancel={closeDialog}
        />
      )}
    </div>
  );
};
