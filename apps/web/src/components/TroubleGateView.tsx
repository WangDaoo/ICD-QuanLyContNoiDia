// apps/web/src/components/TroubleGateView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { containersService } from '../services/api/containers.service';
import { fetchTroubleGatePage, troubleGateService } from '../services/api/trouble-gate.service';
import type { TroubleGateRow } from '../services/mappers/trouble-gate-row.mapper';
import { canOverrideTroubleCase, hasWebPermission } from '../services/permissions';
import { apiErrorCode, checkpointLabel, workflowErrorMessage, type TroubleCaseDto } from '../services/workflow';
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
import { StatusTabs } from './data-table/StatusTabs';
import { TableNotice, type TableNoticeProps } from './data-table/TableNotice';
import { TablePager } from './data-table/TablePager';
import { toApiParams, toTableError } from './data-table/table-query';
import { useTableQuery } from './data-table/useTableQuery';
import { OverrideTroubleCaseDialog } from './OverrideTroubleCaseDialog';
import {
  OVERRIDE_FORBIDDEN_MESSAGE,
  troubleGateActions,
  type TroubleGateAction,
} from './trouble-gate/trouble-gate-actions';
import {
  TROUBLE_GATE_STATUS_OPTIONS,
  TROUBLE_GATE_TABLE,
  normalizeTroubleGateFilter,
  troubleGateColumns,
  troubleGateRowTone,
} from './trouble-gate/trouble-gate-table';

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

interface OverrideTarget {
  troubleCase: TroubleCaseDto;
  containerNumber: string;
}

/** The wait-time column is refreshed once a minute. */
const WAIT_TICK_MS = 60_000;
const LINK_GONE = 'Container được mở từ liên kết không còn trong Cổng sự cố (có thể đã được xử lý).';
/** The case was closed elsewhere: say so and reload (spec §8). */
const CASE_GONE_CODES = ['TROUBLE_CASE_CLOSED', 'TROUBLE_CASE_NOT_FOUND'];

function caseGone(error: unknown): boolean {
  return CASE_GONE_CODES.includes(apiErrorCode(error) ?? '');
}

export interface TroubleGateViewProps {
  /** `?visitId=` from a work-queue link: filters the table to that container once. */
  targetVisitId?: string;
}

export function TroubleGateView({ targetVisitId }: TroubleGateViewProps) {
  const { currentUser } = useApp();
  const table = useTableQuery(TROUBLE_GATE_TABLE, fetchTroubleGatePage);
  const { patchState, reload } = table;
  const canUpdate = hasWebPermission(currentUser, 'container.update');
  const canOverride = canOverrideTroubleCase(currentUser);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const columns = useMemo(() => troubleGateColumns(nowMs), [nowMs]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  /** `${row.id}:${action.key}` of the action in flight; one at a time. */
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<TroubleGateRow | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<OverrideTarget | null>(null);
  const [overrideError, setOverrideError] = useState('');
  const [linkedNumber, setLinkedNumber] = useState<string | null>(null);
  const consumedTarget = useRef<string | null>(null);
  const closeNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), WAIT_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Deep link: mark it consumed only when the lookup lands, so a StrictMode re-run still applies it.
  useEffect(() => {
    if (!targetVisitId || consumedTarget.current === targetVisitId) return;
    let cancelled = false;
    containersService.findById(targetVisitId).then(
      (visit) => {
        if (cancelled) return;
        consumedTarget.current = targetVisitId;
        setLinkedNumber(visit.containerNumber);
        patchState({ status: '', filters: { containerNumber: visit.containerNumber } });
      },
      () => {
        if (cancelled) return;
        consumedTarget.current = targetVisitId;
        setNotice({ tone: 'info', message: LINK_GONE });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [targetVisitId, patchState]);

  const runAction = async (row: TroubleGateRow, action: TroubleGateAction) => {
    if (busyKey) return;
    if (action.kind === 'resolve') {
      setResolveTarget(row);
      return;
    }
    if (action.kind === 'override') {
      setOverrideError('');
      setOverrideTarget({ troubleCase: action.troubleCase, containerNumber: row.containerNumber });
      return;
    }
    setBusyKey(`${row.id}:${action.key}`);
    setNotice(null);
    try {
      if (action.kind === 'priority') {
        await troubleGateService.setPriorityFlag(row.id, action.next);
        setNotice({
          tone: 'success',
          message: action.next
            ? `Đã đặt ưu tiên cho container ${row.containerNumber}.`
            : `Đã bỏ ưu tiên cho container ${row.containerNumber}.`,
        });
      } else {
        const result = await troubleGateService.recheckCase(action.troubleCase.id);
        if (result.status === 'RESOLVED') setNotice({ tone: 'success', message: 'Chốt chặn đã đạt, sự cố được đóng.' });
        else if (result.status === 'OVERRIDDEN') setNotice({ tone: 'info', message: 'Sự cố đã được duyệt vượt trước đó.' });
        else setNotice({ tone: 'error', message: `Chốt chặn vẫn chưa đạt: ${checkpointLabel(result.checkpointCode)}.` });
      }
      reload();
    } catch (error) {
      const fallback =
        action.kind === 'priority'
          ? action.next
            ? 'Không thể đặt ưu tiên.'
            : 'Không thể bỏ ưu tiên.'
          : 'Không kiểm tra lại được chốt chặn.';
      if (action.kind === 'recheck' && caseGone(error)) reload();
      setNotice({ tone: 'error', message: workflowErrorMessage(error, fallback) });
    } finally {
      setBusyKey(null);
    }
  };

  const confirmResolve = async () => {
    if (!resolveTarget || busyKey) return;
    const row = resolveTarget;
    setBusyKey(`${row.id}:resolve`);
    setNotice(null);
    try {
      await troubleGateService.clearTroubleGate(row.id);
      setResolveTarget(null);
      setNotice({ tone: 'success', message: 'Đã giải quyết sự cố cổng.' });
      reload();
    } catch (error) {
      setResolveTarget(null);
      // A case was opened again elsewhere: the row is no longer resolvable.
      if (apiErrorCode(error) === 'TROUBLE_CASE_OPEN') reload();
      setNotice({ tone: 'error', message: workflowErrorMessage(error, 'Không thể giải quyết sự cố.') });
    } finally {
      setBusyKey(null);
    }
  };

  const confirmOverride = async (reason: string) => {
    if (!overrideTarget || busyKey) return;
    const target = overrideTarget;
    setBusyKey(`override:${target.troubleCase.id}`);
    setOverrideError('');
    setNotice(null);
    try {
      await troubleGateService.overrideCase(target.troubleCase.id, reason);
      setOverrideTarget(null);
      setNotice({
        tone: 'success',
        message: `Đã duyệt vượt chốt "${checkpointLabel(target.troubleCase.checkpointCode)}" cho container ${target.containerNumber}. Xe có thể thao tác lại tại cổng.`,
      });
      reload();
    } catch (error) {
      const message = workflowErrorMessage(error, 'Không thể duyệt vượt chốt chặn.', OVERRIDE_FORBIDDEN_MESSAGE);
      if (caseGone(error)) {
        setOverrideTarget(null);
        setNotice({ tone: 'error', message });
        reload();
      } else {
        setOverrideError(message);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const rowActions = (row: TroubleGateRow): RowActionItem[] =>
    troubleGateActions(row, { canUpdate, canOverride }).map((action) => ({
      key: action.key,
      label: busyKey === `${row.id}:${action.key}` ? 'Đang xử lý…' : action.label,
      onSelect: () => void runAction(row, action),
      disabled: busyKey !== null,
    }));

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows, truncated } = await exportAllPages(fetchTroubleGatePage, toApiParams(TROUBLE_GATE_TABLE, table.state));
      downloadCsv(csvFileName(TROUBLE_GATE_TABLE.view), toCsv(csvColumnsOf(columns), rows));
      if (truncated) setNotice({ tone: 'info', message: CSV_TRUNCATED_NOTICE });
    } catch (error) {
      setNotice({ tone: 'error', message: toTableError(error).message });
    } finally {
      setExporting(false);
    }
  };

  const emptyText =
    linkedNumber && table.state.filters.containerNumber === linkedNumber
      ? LINK_GONE
      : 'Không có container nào khớp bộ lọc.';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
            <AlertTriangle className="h-5 w-5 text-amber-500" aria-hidden="true" />
            Cổng sự cố
          </h2>
          <p className="text-xs text-slate-500">Container bị giữ tại cổng do sự cố hoặc chốt chặn cần xử lý.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={reload}
            disabled={table.loading}
            aria-label="Tải lại danh sách cổng sự cố"
            className="rounded border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${table.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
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
        </div>
      </div>

      {notice && (
        <TableNotice tone={notice.tone} message={notice.message} action={notice.action} onClose={closeNotice} />
      )}

      <StatusTabs
        label="Trạng thái sự cố"
        options={TROUBLE_GATE_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách container ở Cổng sự cố"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={troubleGateRowTone}
        rowActions={canUpdate || canOverride ? rowActions : undefined}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(key, value) => table.setFilter(key, normalizeTroubleGateFilter(key, value))}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText={emptyText}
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

      {resolveTarget && (
        <ConfirmDialog
          title="Giải quyết sự cố cổng"
          message={`Xác nhận giải quyết sự cố cho container ${resolveTarget.containerNumber}? Thao tác này không thể hoàn tác.`}
          confirmLabel="Xác nhận Giải quyết"
          pending={busyKey === `${resolveTarget.id}:resolve`}
          onConfirm={() => void confirmResolve()}
          onCancel={() => setResolveTarget(null)}
        />
      )}

      {overrideTarget && (
        <OverrideTroubleCaseDialog
          key={overrideTarget.troubleCase.id}
          troubleCase={overrideTarget.troubleCase}
          containerNumber={overrideTarget.containerNumber}
          pending={busyKey === `override:${overrideTarget.troubleCase.id}`}
          error={overrideError}
          onCancel={() => {
            setOverrideTarget(null);
            setOverrideError('');
          }}
          onConfirm={(reason) => void confirmOverride(reason)}
        />
      )}
    </div>
  );
}
