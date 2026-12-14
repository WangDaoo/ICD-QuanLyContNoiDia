// apps/web/src/components/GateSchedulingView.tsx
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { CalendarClock, Download, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavigationContext } from '../navigation';
import type { NavTabId } from '../navigation-modules';
import { executeOperation } from '../services/api/operation';
import { fetchTruckAppointmentPage, truckAppointmentsService } from '../services/api/truck-appointments.service';
import type { TruckAppointmentRow } from '../services/mappers/truck-appointment-row.mapper';
import { canAccessWebTab, hasWebPermission } from '../services/permissions';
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
import { rowToneFor } from './data-table/row-tone';
import { StatusTabs } from './data-table/StatusTabs';
import { TableNotice, type TableNoticeProps } from './data-table/TableNotice';
import { TablePager } from './data-table/TablePager';
import { ALL_STATUS, toApiParams, toTableError, type TableApiParams } from './data-table/table-query';
import { useTableQuery } from './data-table/useTableQuery';
import {
  APPOINTMENT_ACTION_LABELS,
  appointmentActions,
  type AppointmentActionKind,
  type AppointmentWriteKind,
} from './gate-scheduling/appointment-actions';
import { AppointmentCreateForm } from './gate-scheduling/AppointmentCreateForm';
import {
  APPOINTMENTS_TABLE,
  APPOINTMENT_STATUS_OPTIONS,
  appointmentColumns,
  appointmentSlotLabel,
  normalizeAppointmentFilter,
  toAppointmentApiParams,
} from './gate-scheduling/appointments-table';

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

export interface GateSchedulingViewProps {
  onNavigate: (tab: NavTabId, contextId?: string, context?: NavigationContext) => void;
}

/** The date inputs hold Vietnam days; the API wants instants (see `toAppointmentApiParams`). */
const fetchAppointmentTablePage = (params: TableApiParams) =>
  fetchTruckAppointmentPage(toAppointmentApiParams(params));

const ROW_WRITES: Record<AppointmentWriteKind, (id: string) => Promise<unknown>> = {
  confirm: (id) => truckAppointmentsService.confirm(id),
  'check-in': (id) => truckAppointmentsService.checkIn(id),
  cancel: (id) => truckAppointmentsService.cancel(id),
};

/** Build a user-facing success message, optionally including the vehicle plate. */
function rowWriteMessage(kind: AppointmentWriteKind, plate: string): string {
  const suffix = plate ? ` xe ${plate}` : '';
  if (kind === 'confirm') return `Đã xác nhận lịch hẹn${suffix}.`;
  if (kind === 'check-in') return `Lịch hẹn đã vào cổng${suffix}.`;
  return `Đã huỷ lịch hẹn${suffix}.`;
}

const UNKNOWN_OUTCOME_MESSAGE =
  'Chưa rõ kết quả trên máy chủ, đã tải lại bảng; kiểm tra trạng thái trước khi thử lại.';

const DATE_INPUT =
  'rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 focus:border-blue-500 focus:outline-none';

export function GateSchedulingView(props: GateSchedulingViewProps) {
  const { currentUser } = useApp();
  if (!canAccessWebTab(currentUser, 'gate-scheduling')) {
    return (
      <div className="flex items-center justify-center h-32 text-slate-500 text-sm">
        Không có quyền truy cập.
      </div>
    );
  }
  return <GateSchedulingTable {...props} />;
}

function GateSchedulingTable({ onNavigate }: GateSchedulingViewProps) {
  const { currentUser, transporters } = useApp();
  const table = useTableQuery(APPOINTMENTS_TABLE, fetchAppointmentTablePage);
  const { patchState, reload } = table;
  const columns = useMemo(() => appointmentColumns(transporters), [transporters]);
  const canManage = hasWebPermission(currentUser, 'truck_appointment.manage');

  const [creating, setCreating] = useState(false);
  const [cancelRow, setCancelRow] = useState<TruckAppointmentRow | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const closeNotice = useCallback(() => setNotice(null), []);

  const runWrite = async (kind: AppointmentWriteKind, row: TruckAppointmentRow) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPendingId(row.id);
    try {
      const result = await executeOperation(() => ROW_WRITES[kind](row.id), async () => undefined);
      let next: Notice;
      if (result.outcome === 'unknown') {
        next = { tone: 'info', message: UNKNOWN_OUTCOME_MESSAGE };
      } else if (result.success) {
        next = { tone: 'success', message: rowWriteMessage(kind, row.plateNumber) };
      } else {
        next = { tone: 'error', message: result.message };
      }
      setNotice(next);
    } finally {
      inFlight.current = false;
      setPendingId(null);
      setCancelRow(null);
      // Also after an error: the row may have changed on another machine (spec §8).
      reload();
    }
  };

  const actionFor = (
    kind: AppointmentActionKind,
    row: TruckAppointmentRow,
  ): Pick<RowActionItem, 'onSelect' | 'tone'> => {
    if (kind === 'cancel') return { tone: 'danger', onSelect: () => setCancelRow(row) };
    if (kind === 'open-visit') {
      return {
        onSelect: () =>
          onNavigate('truck-visits', undefined, { visitCode: row.truckVisitCode, status: ALL_STATUS }),
      };
    }
    const writeKind = kind;
    return { onSelect: () => void runWrite(writeKind, row) };
  };

  const rowActions = (row: TruckAppointmentRow): RowActionItem[] =>
    appointmentActions(row, currentUser).map((kind) => ({
      key: kind,
      label: APPOINTMENT_ACTION_LABELS[kind],
      // Fix: keep buttons disabled until the in-flight write AND any subsequent reload complete.
      disabled: pendingId !== null || table.loading,
      ...actionFor(kind, row),
    }));

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows, truncated } = await exportAllPages(
        fetchAppointmentTablePage,
        toApiParams(APPOINTMENTS_TABLE, table.state),
      );
      downloadCsv(csvFileName(APPOINTMENTS_TABLE.view), toCsv(csvColumnsOf(columns), rows));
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
          <CalendarClock className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lịch hẹn cổng
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="gate-scheduling-date-from" className="text-sm text-slate-600">
            Từ ngày
          </label>
          <input
            id="gate-scheduling-date-from"
            type="date"
            value={table.state.filters.dateFrom ?? ''}
            max={table.state.filters.dateTo || undefined}
            onChange={(event) => table.setFilter('dateFrom', event.target.value)}
            className={DATE_INPUT}
          />
          <label htmlFor="gate-scheduling-date-to" className="text-sm text-slate-600">
            Đến ngày
          </label>
          <input
            id="gate-scheduling-date-to"
            type="date"
            value={table.state.filters.dateTo ?? ''}
            min={table.state.filters.dateFrom || undefined}
            onChange={(event) => table.setFilter('dateTo', event.target.value)}
            className={DATE_INPUT}
          />
          <button
            type="button"
            aria-label="Tải lại"
            title="Tải lại"
            onClick={reload}
            disabled={table.loading}
            className="inline-flex items-center justify-center rounded border border-slate-300 bg-white p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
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
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Đặt lịch
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice tone={notice.tone} message={notice.message} action={notice.action} onClose={closeNotice} />
      )}

      <StatusTabs
        label="Trạng thái lịch hẹn"
        options={APPOINTMENT_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách lịch hẹn"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => rowToneFor(row.status)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(key, value) => table.setFilter(key, normalizeAppointmentFilter(key, value))}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có lịch hẹn nào khớp bộ lọc."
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

      {creating && (
        <AppointmentCreateForm
          onClose={() => {
            setCreating(false);
            reload();
          }}
          onCreated={(message) => {
            setCreating(false);
            setNotice({ tone: 'success', message });
            reload();
          }}
        />
      )}

      {cancelRow && (
        <ConfirmDialog
          title={`Huỷ lịch hẹn lúc ${appointmentSlotLabel(cancelRow.slotStart, cancelRow.slotEnd)}?`}
          message={`Biển số ${cancelRow.plateNumber || '—'}, container ${cancelRow.containerNumber || '—'}. Lịch hẹn đã huỷ không thể khôi phục.`}
          confirmLabel="Huỷ lịch hẹn"
          tone="danger"
          pending={pendingId === cancelRow.id}
          onConfirm={() => void runWrite('cancel', cancelRow)}
          onCancel={() => {
            if (pendingId === null) setCancelRow(null);
          }}
        />
      )}
    </div>
  );
}
