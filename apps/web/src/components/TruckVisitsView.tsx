// apps/web/src/components/TruckVisitsView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavigationContext } from '../navigation';
import type { NavTabId } from '../navigation-modules';
import { gateInService } from '../services/api/gate-in.service';
import { fetchTruckVisitPage } from '../services/api/truck-visits.service';
import type { TruckVisitRow } from '../services/mappers/truck-visit-row.mapper';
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
import { toApiParams, toTableError } from './data-table/table-query';
import { useTableQuery } from './data-table/useTableQuery';
import { GateInDrawer } from './truck-visits/GateInDrawer';
import { GATE_IN_ALIAS_NOT_FOUND, gateInAliasTarget, type GateInAliasTarget } from './truck-visits/gate-in-alias';
import {
  TRUCK_VISIT_ACTION_LABELS,
  truckVisitActions,
  type TruckVisitActionKind,
} from './truck-visits/truck-visit-actions';
import { TruckVisitCreateForm } from './truck-visits/TruckVisitCreateForm';
import { tabToFollow } from './truck-visits/follow-tab';
import { TruckVisitDetail } from './truck-visits/TruckVisitDetail';
import {
  GATE_IN_ALIAS_TABLE,
  TRUCK_VISITS_TABLE,
  TRUCK_VISIT_STATUS_OPTIONS,
  normalizeTruckVisitFilter,
  truckVisitColumns,
} from './truck-visits/truck-visits-table';

type Drawer =
  | { kind: 'create'; containerNumber: string }
  | { kind: 'detail'; row: TruckVisitRow }
  | { kind: 'gate-in'; row: TruckVisitRow };

interface PendingConfirm {
  kind: 'arrive' | 'cancel';
  row: TruckVisitRow;
}

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

interface Destination {
  tab: NavTabId;
  contextId?: string;
  context?: NavigationContext;
}

export interface TruckVisitsViewProps {
  /** `gate-in` is the hidden alias tab: `/app/gate-in?visitId=` (spec §2.2). */
  view?: 'truck-visits' | 'gate-in';
  onNavigate: (tab: NavTabId, contextId?: string, context?: NavigationContext) => void;
  /** `/app/truck-visits?visitId=` — a container visit to prefill the create form with. */
  targetVisitId?: string;
  /** `/app/gate-in?visitId=` — a container visit whose truck opens in the gate-in drawer. */
  gateInVisitId?: string;
}

export function TruckVisitsView({
  view = 'truck-visits',
  onNavigate,
  targetVisitId,
  gateInVisitId,
}: TruckVisitsViewProps) {
  const { currentUser, transporters, containerVisits, arriveTruckVisit, cancelTruckVisit } = useApp();
  const config = view === 'gate-in' ? GATE_IN_ALIAS_TABLE : TRUCK_VISITS_TABLE;
  const table = useTableQuery(config, fetchTruckVisitPage);
  const { patchState, reload } = table;
  const columns = useMemo(() => truckVisitColumns(transporters), [transporters]);
  const canCreate = hasWebPermission(currentUser, 'truck_visit.create');
  const canOpenYard = canAccessWebTab(currentUser, 'yard');
  const canOpenEir = canAccessWebTab(currentUser, 'eir');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [afterClose, setAfterClose] = useState<Destination | null>(null);
  const [exporting, setExporting] = useState(false);
  const [alias, setAlias] = useState<GateInAliasTarget | null>(null);
  const openedAlias = useRef(new Set<string>());
  const consumedTarget = useRef<string | null>(null);
  const closeNotice = useCallback(() => setNotice(null), []);

  // Leave the page only once the drawer has unmounted (a dirty ModalOverlay would prompt).
  useEffect(() => {
    if (drawer || !afterClose) return;
    const next = afterClose;
    setAfterClose(null);
    onNavigate(next.tab, next.contextId, next.context);
  }, [drawer, afterClose, onNavigate]);

  const navigateAfterClose = (next: Destination) => {
    setDrawer(null);
    setAfterClose(next);
  };

  // `/app/truck-visits?visitId=<containerVisitId>` opens the create form prefilled (old behaviour).
  useEffect(() => {
    if (view === 'gate-in' || !targetVisitId) {
      consumedTarget.current = null;
      return;
    }
    if (!canCreate || consumedTarget.current === targetVisitId) return;
    const visit = containerVisits.find((item) => item.id === targetVisitId);
    if (!visit) return;
    consumedTarget.current = targetVisitId;
    setDrawer({ kind: 'create', containerNumber: visit.containerNumber });
  }, [view, targetVisitId, containerVisits, canCreate]);

  // `/app/gate-in?visitId=<containerVisitId>`: filter by the container, then open its truck.
  useEffect(() => {
    if (view !== 'gate-in' || !gateInVisitId) return;
    let cancelled = false;
    gateInService
      .getContext(gateInVisitId)
      .then((context) => {
        if (cancelled) return;
        const target = gateInAliasTarget(gateInVisitId, context);
        if (!target) {
          setNotice({ tone: 'info', message: GATE_IN_ALIAS_NOT_FOUND });
          return;
        }
        patchState({ status: target.status, filters: { containerNumber: target.containerNumber } });
        if (!target.hasTruck) setNotice({ tone: 'info', message: GATE_IN_ALIAS_NOT_FOUND });
        else if (!openedAlias.current.has(gateInVisitId)) setAlias(target);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setNotice({ tone: 'error', message: toTableError(reason).message });
      });
    return () => {
      cancelled = true;
    };
  }, [view, gateInVisitId, patchState]);

  const containerFilter = table.state.filters.containerNumber;
  useEffect(() => {
    if (!alias) return;
    if (containerFilter !== alias.containerNumber) {
      setAlias(null); // the user changed the filter before the truck showed up
      return;
    }
    if (drawer) return;
    const row = table.rows.find(
      (item) =>
        item.containers.some((container) => container.containerVisitId === alias.visitId) &&
        truckVisitActions(item, currentUser).includes('gate-in'),
    );
    if (!row) return;
    openedAlias.current.add(alias.visitId);
    setAlias(null);
    setDrawer({ kind: 'gate-in', row });
  }, [alias, containerFilter, table.rows, drawer, currentUser]);

  const actionFor = (
    kind: TruckVisitActionKind,
    row: TruckVisitRow,
  ): Pick<RowActionItem, 'onSelect' | 'tone'> => {
    if (kind === 'arrive') return { onSelect: () => setConfirm({ kind: 'arrive', row }) };
    if (kind === 'cancel') return { tone: 'danger', onSelect: () => setConfirm({ kind: 'cancel', row }) };
    if (kind === 'gate-in') return { onSelect: () => setDrawer({ kind: 'gate-in', row }) };
    if (kind === 'gate-out')
      return {
        onSelect: () =>
          onNavigate('gate-pass', undefined, { containerNumber: row.containers[0]?.containerNumber ?? '' }),
      };
    return { onSelect: () => setDrawer({ kind: 'detail', row }) };
  };

  const rowActions = (row: TruckVisitRow): RowActionItem[] =>
    truckVisitActions(row, currentUser).map((kind) => ({
      key: kind,
      label: TRUCK_VISIT_ACTION_LABELS[kind],
      ...actionFor(kind, row),
    }));

  /** Reloads, switching to the tab that now holds the trip so its next action stays in reach. */
  const showTripIn = (status: string) => {
    const tab = tabToFollow(table.state.status, status);
    if (tab) table.setStatus(tab);
    else reload();
  };

  const runConfirm = async (value: string) => {
    if (!confirm || confirmPending) return;
    const { kind, row } = confirm;
    setConfirmPending(true);
    let arrived = false;
    try {
      const result =
        kind === 'arrive'
          ? await arriveTruckVisit(row.id, value || undefined)
          : await cancelTruckVisit(row.id, value);
      arrived = kind === 'arrive' && result.success;
      setNotice(
        result.success
          ? {
              tone: 'success',
              message:
                kind === 'arrive' ? `Chuyến ${row.visitCode} đã đến cổng.` : `Đã huỷ chuyến ${row.visitCode}.`,
            }
          : { tone: 'error', message: result.message },
      );
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setConfirmPending(false);
      setConfirm(null);
      // An arrived truck's next step (Gate-in) lives on the ARRIVED tab.
      if (arrived) showTripIn('ARRIVED');
      else reload();
    }
  };

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows, truncated } = await exportAllPages(fetchTruckVisitPage, toApiParams(config, table.state));
      downloadCsv(csvFileName(config.view), toCsv(csvColumnsOf(columns), rows));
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
          <Truck className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Chuyến xe ra/vào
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
              onClick={() => setDrawer({ kind: 'create', containerNumber: '' })}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo chuyến xe
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice tone={notice.tone} message={notice.message} action={notice.action} onClose={closeNotice} />
      )}

      <StatusTabs
        label="Trạng thái chuyến xe"
        options={TRUCK_VISIT_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách chuyến xe"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => rowToneFor(row.status)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(key, value) => table.setFilter(key, normalizeTruckVisitFilter(key, value))}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có chuyến xe nào khớp bộ lọc."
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
        <TruckVisitCreateForm
          key={drawer.containerNumber}
          initialContainerNumber={drawer.containerNumber}
          onClose={() => setDrawer(null)}
          onCreated={(message) => {
            setDrawer(null);
            setNotice({ tone: 'success', message });
            // A new trip is always SCHEDULED: show that tab so the user sees what they just created.
            showTripIn('SCHEDULED');
          }}
        />
      )}

      {drawer?.kind === 'detail' && (
        <TruckVisitDetail
          row={drawer.row}
          onClose={() => setDrawer(null)}
          onOpenEir={
            canOpenEir
              ? (containerNumber) => navigateAfterClose({ tab: 'eir', contextId: containerNumber })
              : undefined
          }
        />
      )}

      {drawer?.kind === 'gate-in' && (
        <GateInDrawer
          truckVisit={drawer.row}
          onClose={() => setDrawer(null)}
          onReceived={(containerNumber, containerVisitId) => {
            setNotice({
              tone: 'success',
              message: `Đã gate-in ${containerNumber}.`,
              action: canOpenYard
                ? {
                    label: 'Xếp vị trí bãi',
                    onClick: () => navigateAfterClose({ tab: 'yard', contextId: containerVisitId }),
                  }
                : undefined,
            });
            reload();
          }}
          onOpenYard={
            canOpenYard
              ? (containerVisitId) => navigateAfterClose({ tab: 'yard', contextId: containerVisitId })
              : undefined
          }
        />
      )}

      {confirm?.kind === 'arrive' && (
        <ConfirmDialog
          title={`Xác nhận xe ${confirm.row.visitCode} đã đến?`}
          message={`Biển số ${confirm.row.vehiclePlate}. Ghi làn cổng nếu đã biết.`}
          confirmLabel="Đã đến"
          input={{ label: 'Làn cổng', maxLength: 50, initialValue: confirm.row.gateLane }}
          pending={confirmPending}
          onConfirm={(value) => void runConfirm(value)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm?.kind === 'cancel' && (
        <ConfirmDialog
          title={`Huỷ chuyến ${confirm.row.visitCode}?`}
          message="Chuyến đã huỷ không thể khôi phục."
          confirmLabel="Huỷ chuyến"
          tone="danger"
          input={{ label: 'Lý do huỷ', required: true, multiline: true, maxLength: 500 }}
          pending={confirmPending}
          onConfirm={(value) => void runConfirm(value)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
