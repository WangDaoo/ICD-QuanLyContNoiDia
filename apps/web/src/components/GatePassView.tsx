// apps/web/src/components/GatePassView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, QrCode, RefreshCw, Scan } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavigationContext } from '../navigation';
import type { NavTabId } from '../navigation-modules';
import { fetchGatePassPage } from '../services/api/gate-pass-list.service';
import { gatePassRowFromPass, isPastExpiry, type GatePassRow } from '../services/mappers/gate-pass-row.mapper';
import { canAccessWebTab, hasWebPermission } from '../services/permissions';
import type { CheckpointFailure } from '../services/workflow';
import { CheckpointFailureBanner } from './CheckpointFailureBanner';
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
import { toApiParams, toTableError } from './data-table/table-query';
import { useTableQuery } from './data-table/useTableQuery';
import { GatePassDetail } from './gate-pass/GatePassDetail';
import { GatePassIssueDrawer } from './gate-pass/GatePassIssueDrawer';
import {
  CANCEL_REASON_MAX_LENGTH,
  GATE_PASS_ACTION_LABELS,
  canViewGatePassQr,
  cancelReasonError,
  gatePassActions,
  type GatePassActionKind,
} from './gate-pass/gate-pass-actions';
import {
  exitOutcome,
  filtersAfterExit,
  writeNotice,
} from './gate-pass/gate-pass-write-outcome';
import {
  GATE_PASSES_TABLE,
  GATE_PASS_STATUS_OPTIONS,
  gatePassColumns,
  normalizeGatePassFilter,
} from './gate-pass/gate-passes-table';

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

/** A scan the server accepted in this session; gate-out is offered for `passId` only. */
interface VerifiedScan {
  token: string;
  visitId: string;
  passId: string;
  passCode: string;
  canGateOut: boolean;
}

interface ExitRequest {
  token: string;
  visitId: string;
  passCode: string;
  containerNumber: string;
  vehiclePlate: string;
}

interface BlockedExit extends ExitRequest {
  failure: CheckpointFailure;
}

export interface GatePassViewProps {
  onNavigate: (tab: NavTabId, contextId?: string, context?: NavigationContext) => void;
  targetVisitId?: string;
  targetGatePassId?: string;
  targetAction?: 'create';
}

/** Re-evaluates "Quá hạn" and the gate-out button while the page stays open. */
const NOW_TICK_MS = 30_000;

/** id for the scan hint paragraph; accessible name comes from the visible `<label>`. */
const SCAN_HINT_ID = 'gate-pass-scan-hint';

const BUTTON =
  'inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60';
const PRIMARY =
  'inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60';

/** Safety-net message for unexpected throws (command() should not throw). */
function unknownOutcome(error: unknown): string {
  return `${error instanceof Error ? error.message : 'Mất kết nối.'} Chưa xác định kết quả lưu. Kiểm tra dữ liệu trước khi gửi lại.`;
}

export function GatePassView(props: GatePassViewProps) {
  const { currentUser } = useApp();
  if (!canAccessWebTab(currentUser, 'gate-pass')) {
    return (
      <div className="flex items-center justify-center h-32 text-slate-500 text-sm">
        Không có quyền truy cập.
      </div>
    );
  }
  return <GatePassTable {...props} />;
}

function GatePassTable({ onNavigate, targetVisitId, targetGatePassId, targetAction }: GatePassViewProps) {
  const { currentUser, scanGatePass, scanAndGateOut, cancelGatePass } = useApp();
  const table = useTableQuery(GATE_PASSES_TABLE, fetchGatePassPage);
  const { patchState, reload } = table;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), NOW_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  const columns = useMemo(() => gatePassColumns(now), [now]);

  const canCreate = hasWebPermission(currentUser, 'gate_pass.create');
  const canUse = hasWebPermission(currentUser, 'gate_pass.use');
  const canOpenTroubleGate = canAccessWebTab(currentUser, 'trouble-gate');

  const [scanInput, setScanInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const scanVersion = useRef(0);
  const [verifiedScan, setVerifiedScan] = useState<VerifiedScan | null>(null);
  const [blocked, setBlocked] = useState<BlockedExit | null>(null);

  const [detail, setDetail] = useState<GatePassRow | null>(null);
  const [issuing, setIssuing] = useState(false);
  /** Set only when the drawer is opened by the deep link (create action, or a visit with no pass). */
  const [issuingVisitId, setIssuingVisitId] = useState<string | undefined>(undefined);
  const [gateOutRow, setGateOutRow] = useState<GatePassRow | null>(null);
  const [retryOpen, setRetryOpen] = useState(false);
  const [cancelRow, setCancelRow] = useState<GatePassRow | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const closeNotice = useCallback(() => setNotice(null), []);

  const scannedPassId = verifiedScan?.canGateOut ? verifiedScan.passId : null;

  // Deep-link: open the detail drawer for a specific pass.
  const handledPassTarget = useRef<string | null>(null);
  useEffect(() => {
    if (!targetGatePassId) { handledPassTarget.current = null; return; }
    if (handledPassTarget.current === targetGatePassId) return;
    const row = table.rows.find((item) => item.id === targetGatePassId);
    if (row) {
      handledPassTarget.current = targetGatePassId;
      setDetail(row);
      return;
    }
    if (!table.loading && !table.error) {
      handledPassTarget.current = targetGatePassId;
      setNotice({
        tone: 'info',
        message: 'Không thấy phiếu cần mở trong bảng hiện tại; hãy xoá bộ lọc hoặc tìm theo mã phiếu.',
      });
    }
  }, [targetGatePassId, table.rows, table.loading, table.error]);

  // Deep-link: open the issue drawer when navigated from another tab.
  // A visit without a pass (e.g. a work-queue GATE_OUT task) also means "issue one",
  // the same rule `App.handleNavigate` applies when it sets `action=create`.
  const handledCreateTarget = useRef<string | null>(null);
  useEffect(() => {
    const wantsCreate = targetAction === 'create' || (Boolean(targetVisitId) && !targetGatePassId);
    const key = wantsCreate ? `create:${targetVisitId ?? ''}` : null;
    if (!key) { handledCreateTarget.current = null; return; }
    if (!canCreate || handledCreateTarget.current === key) return;
    handledCreateTarget.current = key;
    setIssuingVisitId(targetVisitId);
    setIssuing(true);
  }, [targetAction, targetVisitId, targetGatePassId, canCreate]);

  const scan = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = scanInput.trim();
    if (!token || !canUse || scanning || inFlight.current) return;
    const version = ++scanVersion.current;
    setScanning(true);
    setVerifiedScan(null);
    setBlocked(null);
    try {
      const result = await scanGatePass(token);
      if (version !== scanVersion.current) return;
      if (!result.success || !result.gatePass || !result.visitId) {
        setNotice({ tone: 'error', message: result.message });
        return;
      }
      const pass = result.gatePass;
      setVerifiedScan({ token, visitId: result.visitId, passId: pass.id, passCode: pass.code, canGateOut: result.canGateOut === true });
      setNotice({ tone: result.canGateOut ? 'success' : 'info', message: result.message });
      patchState({ status: pass.status === 'ACTIVE' ? 'ACTIVE' : '', filters: { code: pass.code } });
      setDetail(gatePassRowFromPass(pass));
    } catch (error) {
      if (version === scanVersion.current) setNotice({ tone: 'error', message: toTableError(error).message });
    } finally {
      setScanning(false);
    }
  };

  const runExit = async (pendingKey: string, exit: ExitRequest) => {
    if (!canUse || inFlight.current) return;
    inFlight.current = true;
    setPendingId(pendingKey);
    try {
      const result = await scanAndGateOut(exit.token, exit.visitId);
      const outcome = exitOutcome(result);
      setBlocked(outcome.blocked ? { ...exit, failure: outcome.blocked } : null);
      if (outcome.clearScan) {
        setScanInput('');
        setDetail(null);
        patchState((current) => ({ filters: filtersAfterExit(current.filters, exit.passCode) }));
      }
      if (outcome.notice) setNotice(outcome.notice);
    } catch (error) {
      setNotice({ tone: 'error', message: unknownOutcome(error) });
    } finally {
      inFlight.current = false;
      setPendingId(null);
      setGateOutRow(null);
      setRetryOpen(false);
      // Fix I-2: clear verifiedScan after every gate-out attempt, success or not.
      setVerifiedScan(null);
      // Also after an error: the pass may have changed on another machine (spec §8).
      reload();
    }
  };

  const gateOut = (row: GatePassRow) => {
    const scanForRow = verifiedScan;
    if (!scanForRow?.canGateOut || scanForRow.passId !== row.id) return;
    void runExit(row.id, {
      token: scanForRow.token,
      visitId: scanForRow.visitId,
      passCode: scanForRow.passCode,
      containerNumber: row.containerNumber,
      vehiclePlate: row.vehiclePlate,
    });
  };

  const retryExit = () => {
    if (!blocked) return;
    void runExit(blocked.visitId, {
      token: blocked.token,
      visitId: blocked.visitId,
      passCode: blocked.passCode,
      containerNumber: blocked.containerNumber,
      vehiclePlate: blocked.vehiclePlate,
    });
  };

  const cancelPass = async (row: GatePassRow, reason: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPendingId(row.id);
    try {
      const result = await cancelGatePass(row.id, reason.trim());
      const note = writeNotice(result, `Đã huỷ phiếu ${row.code}.`);
      setNotice(note);
      if (result.success) setDetail((current) => (current?.id === row.id ? null : current));
    } catch (error) {
      setNotice({ tone: 'error', message: unknownOutcome(error) });
    } finally {
      inFlight.current = false;
      setPendingId(null);
      setCancelRow(null);
      reload();
    }
  };

  const actionFor = (kind: GatePassActionKind, row: GatePassRow): Pick<RowActionItem, 'onSelect' | 'tone'> => {
    switch (kind) {
      case 'view-qr':
      case 'view':
        return { onSelect: () => setDetail(row) };
      case 'gate-out':
        return { onSelect: () => setGateOutRow(row) };
      case 'cancel':
        return {
          tone: 'danger',
          onSelect: () => setCancelRow(row),
        };
      case 'handover':
        return { onSelect: () => onNavigate('handovers', undefined, { visitId: row.containerVisitId }) };
    }
  };

  const rowActions = (row: GatePassRow): RowActionItem[] =>
    gatePassActions(row, currentUser, scannedPassId, now).map((kind) => ({
      key: kind,
      label: GATE_PASS_ACTION_LABELS[kind],
      disabled: pendingId !== null || table.loading,
      ...actionFor(kind, row),
    }));

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows, truncated } = await exportAllPages(fetchGatePassPage, toApiParams(GATE_PASSES_TABLE, table.state));
      downloadCsv(csvFileName(GATE_PASSES_TABLE.view), toCsv(csvColumnsOf(columns), rows));
      if (truncated) setNotice({ tone: 'info', message: CSV_TRUNCATED_NOTICE });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setExporting(false);
    }
  };

  // The loaded row is fresher than the copy taken when the drawer opened.
  const detailRow = detail ? (table.rows.find((row) => row.id === detail.id) ?? detail) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
          <QrCode className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Xuất cổng
        </h2>
        <div className="flex flex-wrap items-center gap-2">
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
          <button type="button" onClick={() => void exportCsv()} disabled={exporting} className={BUTTON}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Đang xuất…' : 'Xuất CSV'}
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => { setIssuingVisitId(undefined); setIssuing(true); }}
              className={PRIMARY}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Cấp phiếu
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={(event) => void scan(event)}
        className="flex flex-wrap items-end gap-2 rounded border border-slate-200 bg-slate-50 p-3"
      >
        <div className="min-w-[16rem] flex-1">
          <label htmlFor="gate-pass-scan-input" className="block text-sm font-semibold text-slate-700">
            Tra cứu phiếu ra cổng
          </label>
          <p id={SCAN_HINT_ID} className="text-xs text-slate-500">
            {canUse
              ? 'Quét hoặc dán đầy đủ QR đã ký từ phiếu tài xế để xác thực.'
              : 'Tài khoản chưa có quyền quét phiếu ra cổng.'}
          </p>
          <input
            id="gate-pass-scan-input"
            type="text"
            value={scanInput}
            disabled={!canUse}
            autoComplete="off"
            placeholder="Dán đầy đủ QR Token đã ký…"
            aria-describedby={SCAN_HINT_ID}
            onChange={(event) => {
              setScanInput(event.target.value);
              // A new token invalidates the previous scan and any answer still on its way.
              scanVersion.current += 1;
              setVerifiedScan(null);
              setBlocked(null);
            }}
            className={`mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm${!canUse ? ' bg-slate-100' : ''}`}
          />
        </div>
        <button type="submit" disabled={!canUse || !scanInput.trim() || scanning} className={PRIMARY}>
          <Scan className="h-4 w-4" aria-hidden="true" />
          {scanning ? 'Đang xác thực QR…' : 'Quét mã'}
        </button>
      </form>

      {blocked && (
        <CheckpointFailureBanner
          failure={blocked.failure}
          visitId={blocked.visitId}
          showTroubleGateLink={canOpenTroubleGate}
          onRetry={canUse ? () => setRetryOpen(true) : undefined}
          retrying={pendingId !== null}
        />
      )}

      {notice && (
        <TableNotice tone={notice.tone} message={notice.message} action={notice.action} onClose={closeNotice} />
      )}

      <StatusTabs
        label="Trạng thái phiếu ra cổng"
        options={GATE_PASS_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách phiếu ra cổng"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => (isPastExpiry(row, now) ? 'alert' : rowToneFor(row.status))}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(key, value) => table.setFilter(key, normalizeGatePassFilter(key, value))}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có phiếu ra cổng nào khớp bộ lọc."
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

      {detailRow && (
        <GatePassDetail
          key={detailRow.id}
          row={detailRow}
          now={now}
          canViewQr={canViewGatePassQr(detailRow, currentUser, now)}
          onClose={() => setDetail(null)}
          needsScan={canUse && verifiedScan?.passId !== detailRow.id}
          onGateOut={
            gatePassActions(detailRow, currentUser, scannedPassId, now).includes('gate-out')
              ? () => setGateOutRow(detailRow)
              : undefined
          }
          onStale={() => {
            const passId = detailRow.id;
            setNotice({ tone: 'info', message: 'Phiếu đã thay đổi trên máy chủ, đã tải lại bảng.' });
            setDetail(null);
            setVerifiedScan((prev) => (prev?.passId === passId ? null : prev));
            reload();
          }}
        />
      )}

      {issuing && (
        <GatePassIssueDrawer
          initialVisitId={issuingVisitId}
          initialContainerNumber={table.state.filters.containerNumber ?? ''}
          onClose={() => { setIssuing(false); setIssuingVisitId(undefined); reload(); }}
          onIssued={(row, message) => {
            setIssuing(false);
            setIssuingVisitId(undefined);
            setNotice({ tone: 'success', message });
            // Open the new pass so its QR can be printed for the driver.
            if (row) setDetail(row);
            reload();
          }}
        />
      )}

      {gateOutRow && (
        <ConfirmDialog
          title="Xác nhận xe ra cổng?"
          message={`Xác nhận xuất cổng ${gateOutRow.containerNumber || '—'}, xe ${gateOutRow.vehiclePlate || '—'}, người nhận ${gateOutRow.receiverName || '—'} theo phiếu ${gateOutRow.code}?`}
          confirmLabel="Xác nhận ra cổng"
          pending={pendingId === gateOutRow.id}
          onConfirm={() => gateOut(gateOutRow)}
          onCancel={() => {
            if (pendingId === null) setGateOutRow(null);
          }}
        />
      )}

      {retryOpen && blocked && (
        <ConfirmDialog
          title="Gửi lại lệnh xuất cổng?"
          message={`Gửi lại lệnh xuất cổng cho container ${blocked.containerNumber || '—'}, xe ${blocked.vehiclePlate || '—'}?`}
          confirmLabel="Gửi lại"
          pending={pendingId !== null}
          onConfirm={retryExit}
          onCancel={() => {
            if (pendingId === null) setRetryOpen(false);
          }}
        />
      )}

      {cancelRow && (
        <ConfirmDialog
          title={`Huỷ phiếu ${cancelRow.code}?`}
          message="Phiếu đã huỷ không dùng được để ra cổng."
          confirmLabel="Huỷ phiếu"
          tone="danger"
          input={{
            label: 'Lý do huỷ',
            required: true,
            multiline: true,
            maxLength: CANCEL_REASON_MAX_LENGTH,
            validate: cancelReasonError,
          }}
          pending={pendingId === cancelRow.id}
          onConfirm={(reason) => void cancelPass(cancelRow, reason)}
          onCancel={() => {
            if (pendingId === null) setCancelRow(null);
          }}
        />
      )}
    </div>
  );
}
