/**
 * ContainerInspector — Right-edge slide-in inspector panel (ContPark-style).
 *
 * Tabs: Thông tin | Sự kiện | Giữ hàng | Hóa đơn | Vị trí | Hư hỏng
 *
 * Dismiss: press Escape or click the ✕ button.
 * The list shifts `mr-96` on md+ viewports when this panel is open.
 *
 * "Hư hỏng" tab: imports ContainerDiagram when available; falls back to
 * a plain list when Stream A has not yet delivered the diagram component.
 *
 * "Hư hỏng" query strategy (B-1): first resolves the most-recent gate-in
 * EIR for this visit via GET /eir, then fetches damages by eirRecordId so
 * only the initial reception condition is shown. Falls back to
 * containerVisitId if no matching EIR is found.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, AlertTriangle, MapPin, Receipt, Clock, Shield, Wrench } from 'lucide-react';
import { WorkflowStageChip } from './WorkflowStageChip';
import { CheckpointChecklist } from './CheckpointChecklist';
import { useApp } from '../context/AppContext';
import { apiClient } from '../services/api/client';
import type { ContainerVisit, Invoice, OperationalHold, DamageFace } from '../types';
import { hasWebPermission } from '../services/permissions';

// ── Import ContainerDiagram from Stream A ──
// Stream A delivers `apps/web/src/components/yard/ContainerDiagram.tsx`.
import { ContainerDiagram as ContainerDiagramComponent } from './yard/ContainerDiagram';
import type { FaceDamageSummary } from './yard/ContainerDiagram';
import { containerEventLabel } from './containers/container-event-labels';
import { inspectorListState } from './containers/inspector-list-state';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ContainerDamageEntry {
  id: string;
  face: DamageFace;
  damageType?: string | null;
  repairMethod?: string | null;
  cedexComponent?: string | null;
  cedexDamageCode?: string | null;
  cedexRepairCode?: string | null;
  position?: string | null;
  severity?: number | null;
  notes?: string | null;
  recordedAt: string;
}

interface ContainerEventEntry {
  id: string;
  eventType: string;
  actorName?: string;
  referenceType?: string;
  notes?: string;
  createdAt: string;
}

/** Minimal EIR item shape returned by GET /eir */
interface EirListItem {
  id: string;
  eirType: string;
  containerVisitId: string;
}

type InspectorTab = 'INFO' | 'EVENTS' | 'HOLDS' | 'BILLING' | 'YARD' | 'DAMAGES' | 'WORKFLOW';

interface ContainerInspectorProps {
  visit: ContainerVisit;
  onClose: () => void;
  /** Optional callback — called when user clicks "Xem EIR" in the Hư hỏng tab */
  onViewEir?: (containerNumber: string) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function fmtVnd(amount?: number | null) {
  if (amount == null) return '—';
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

function stateBadge(state: ContainerVisit['state']) {
  const cfg: Record<string, { label: string; cls: string }> = {
    PENDING:         { label: 'Chờ tiếp nhận', cls: 'bg-slate-100 text-slate-700' },
    AUTHORIZED:      { label: 'Đã duyệt',       cls: 'bg-blue-100 text-blue-800' },
    IN_YARD:         { label: 'Đang ở bãi',      cls: 'bg-emerald-100 text-emerald-800' },
    IN_STRIPPING:    { label: 'Đang rút hàng',   cls: 'bg-purple-100 text-purple-800' },
    STRIPPED:        { label: 'Đã rút hàng',     cls: 'bg-purple-50 text-purple-700' },
    UNDER_INSPECTION:{ label: 'Đang kiểm định',  cls: 'bg-amber-100 text-amber-800' },
    GATE_PASS_ISSUED:{ label: 'Đã cấp phiếu',    cls: 'bg-indigo-100 text-indigo-800' },
    EXITED:          { label: 'Đã ra cổng',      cls: 'bg-slate-200 text-slate-700' },
    CANCELLED:       { label: 'Đã hủy',          cls: 'bg-slate-100 text-slate-500' },
  };
  const c = cfg[state] ?? { label: state, cls: 'bg-slate-100 text-slate-600' };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.cls}`}>
      {c.label}
    </span>
  );
}

function faceName(face: DamageFace): string {
  const m: Record<DamageFace, string> = {
    ROOF: 'Nóc', FLOOR: 'Sàn', LEFT_SIDE: 'Thành trái',
    RIGHT_SIDE: 'Thành phải', FRONT_DOOR: 'Cửa trước', REAR: 'Cửa sau',
  };
  return m[face] ?? face;
}

// ── Main Component ────────────────────────────────────────────────────────────

export const ContainerInspector: React.FC<ContainerInspectorProps> = ({
  visit,
  onClose,
  onViewEir,
}) => {
  const [tab, setTab] = useState<InspectorTab>('INFO');
  const { currentUser, holds, invoices, yardSlots, payments } = useApp();

  // Events
  const [events, setEvents] = useState<ContainerEventEntry[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);

  // Damages
  const [damages, setDamages] = useState<ContainerDamageEntry[]>([]);
  const [damagesLoading, setDamagesLoading] = useState(false);
  const [damagesError, setDamagesError] = useState<string | null>(null);

  // Proforma (BILLING tab — B-3)
  const [proforma, setProforma] = useState<{ amount: number; currency: string } | null>(null);
  const [proformaLoading, setProformaLoading] = useState(false);

  const visitHolds = holds.filter((h) => h.containerVisitId === visit.id);
  const visitInvoices = invoices.filter((i) => i.containerVisitId === visit.id);
  const activeHolds = visitHolds.filter((h) => h.status === 'ACTIVE');
  const eventsState = inspectorListState({ loading: eventsLoading, error: eventsError, count: events.length });

  const panelRef = useRef<HTMLDivElement>(null);

  // Escape key to close
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  // ── Load events when that tab is opened ─────────────────────────────────────
  // Uses AbortController so stale responses from a previous visit are dropped.
  // Depends on `currentUser` to avoid stale `hasWebPermission` closure.
  const loadEvents = useCallback(async (signal: AbortSignal) => {
    if (!hasWebPermission(currentUser, 'container.read')) return;
    setEventsLoading(true);
    setEventsError(null);
    try {
      const res = await apiClient.get<{ data: ContainerEventEntry[] }>(
        `/containers/${visit.id}/events`,
        { signal },
      );
      if (!signal.aborted) {
        setEvents(((res as { data: ContainerEventEntry[] }).data) ?? []);
      }
    } catch {
      if (!signal.aborted) setEventsError('Không tải được lịch sử sự kiện.');
    } finally {
      if (!signal.aborted) setEventsLoading(false);
    }
  }, [visit.id, currentUser]);

  // ── Load damages when that tab is opened (B-1 EIR strategy) ─────────────────
  // Step 1: resolve the most-recent gate-in EIR for this specific visit by
  //   querying GET /eir?containerNumber=<n>&eirType=GATE_IN and filtering
  //   client-side for the matching containerVisitId.
  // Step 2: query damages by eirRecordId (preferred) or fall back to
  //   containerVisitId when no EIR is found yet.
  const loadDamages = useCallback(async (signal: AbortSignal) => {
    if (!hasWebPermission(currentUser, 'eir.read')) {
      setDamagesError('Bạn không có quyền xem hư hỏng.');
      return;
    }
    setDamagesLoading(true);
    setDamagesError(null);
    try {
      // Step 1: Resolve gate-in EIR for this visit
      let eirRecordId: string | undefined;
      try {
        type EirResponse = { data: EirListItem[]; meta: unknown };
        const eirRes = await apiClient.get<EirResponse>('/eir', {
          params: {
            containerNumber: visit.containerNumber,
            eirType: 'GATE_IN',
            pageSize: 10,
          },
          signal,
        });
        const eirItems = (eirRes as EirResponse).data ?? [];
        // Filter to only the EIR that belongs to this specific visit
        const visitEir = eirItems.find((e) => e.containerVisitId === visit.id);
        if (visitEir) eirRecordId = visitEir.id;
      } catch {
        // EIR lookup failed — fall back to containerVisitId query below
      }

      if (signal.aborted) return;

      // Step 2: Fetch damages using eirRecordId (preferred) or containerVisitId (fallback)
      const damageParams = eirRecordId
        ? { eirRecordId }
        : { containerVisitId: visit.id };

      const res = await apiClient.get<{ data: ContainerDamageEntry[] }>(
        '/container-damages',
        { params: damageParams, signal },
      );
      if (!signal.aborted) {
        setDamages(((res as { data: ContainerDamageEntry[] }).data) ?? []);
      }
    } catch {
      if (!signal.aborted) {
        setDamagesError('Không tải được danh sách hư hỏng.');
      }
    } finally {
      if (!signal.aborted) setDamagesLoading(false);
    }
  }, [visit.id, visit.containerNumber, currentUser]);

  // ── Effect: load EVENTS or DAMAGES when tab changes ──────────────────────────
  useEffect(() => {
    const controller = new AbortController();
    if (tab === 'EVENTS') void loadEvents(controller.signal);
    if (tab === 'DAMAGES') void loadDamages(controller.signal);
    return () => controller.abort();
  }, [tab, loadEvents, loadDamages]);

  // ── Effect: load proforma when BILLING tab opens (B-3) ──────────────────────
  useEffect(() => {
    if (tab !== 'BILLING' || !hasWebPermission(currentUser, 'billing.read')) return;
    const controller = new AbortController();
    setProformaLoading(true);
    apiClient
      .get<{ data: { amount: number; currency: string } }>('/billing/proforma', {
        params: { containerVisitId: visit.id },
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) {
          setProforma((res as { data: { amount: number; currency: string } }).data ?? null);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setProforma(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setProformaLoading(false);
      });
    return () => controller.abort();
  }, [tab, visit.id, currentUser]);

  const dwellDays = visit.gateInAt
    ? Math.floor((Date.now() - new Date(visit.gateInAt).getTime()) / 86_400_000)
    : null;

  const totalOutstanding = visitInvoices
    .filter((i) => i.status !== 'PAID')
    .reduce((sum, i) => sum + (i.totalAmountVnd - i.paidAmountVnd), 0);

  // Derive last payment date from payments linked to this visit's invoices
  const visitInvoiceIds = new Set(visitInvoices.map((i) => i.id));
  const lastPaymentDate = payments
    .filter((p) => visitInvoiceIds.has(p.invoiceId))
    .map((p) => new Date(p.paidAt).getTime())
    .reduce<number | null>((max, t) => (max === null || t > max ? t : max), null);

  const yardSlot = yardSlots?.find((s) => s.occupiedByContainerNumber === visit.containerNumber);

  // ── Tab labels ───────────────────────────────────────────────────────────────
  const tabCfg: { id: InspectorTab; label: string }[] = [
    { id: 'INFO',    label: 'Thông tin' },
    { id: 'EVENTS',  label: 'Sự kiện' },
    { id: 'HOLDS',   label: `Giữ hàng${activeHolds.length ? ` (${activeHolds.length})` : ''}` },
    { id: 'BILLING', label: 'Hóa đơn' },
    { id: 'YARD',    label: 'Vị trí' },
    { id: 'DAMAGES', label: 'Hư hỏng' },
    { id: 'WORKFLOW', label: 'Chốt chặn' },
  ];

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={`Inspector: ${visit.containerNumber}`}
      className="fixed right-0 top-14 bottom-0 w-96 bg-white border-l border-slate-200 shadow-xl z-30 flex flex-col text-xs"
    >
      {/* Header */}
      <div className="flex items-start justify-between px-4 pt-4 pb-3 border-b border-slate-200 shrink-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-bold text-base text-slate-900">
              {visit.containerNumber}
            </span>
            {stateBadge(visit.state)}
            <WorkflowStageChip stage={visit.workflowStage} hasOpenTroubleCase={visit.hasOpenTroubleCase} size="md" />
            <span className="px-2 py-0.5 bg-slate-100 rounded text-[10px] font-semibold text-slate-700">
              {visit.containerType}
            </span>
          </div>
          <p className="text-slate-500 mt-0.5 truncate">
            {visit.consigneeName} · {visit.shippingLine}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng inspector"
          className="w-7 h-7 shrink-0 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto shrink-0 [&>button]:shrink-0">
        {tabCfg.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-2 text-[11px] font-semibold border-b-2 whitespace-nowrap transition ${
              tab === id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">

        {/* ── INFO ──────────────────────────────────────────────────────────── */}
        {tab === 'INFO' && (
          <div className="space-y-3">
            <Row label="Số container" value={visit.containerNumber} mono />
            <Row label="Loại" value={visit.containerType} />
            <Row label="Chủ hàng" value={visit.consigneeName} />
            <Row label="Hãng tàu" value={visit.shippingLine} />
            <Row label="Manifest" value={visit.manifestNo} />
            <Row label="MBL" value={visit.mblNumber} />
            <Row label="HBL" value={visit.hblNumber} />
            <Row label="Vào cổng" value={fmtDate(visit.gateInAt)} />
            <Row label="Ra cổng" value={fmtDate(visit.gateOutAt)} />
            {dwellDays != null && (
              <Row
                label="Số ngày lưu kho"
                value={
                  <span className={visit.freeDays != null && dwellDays > visit.freeDays ? 'text-rose-600 font-bold' : ''}>
                    {dwellDays} ngày
                    {visit.freeDays != null && dwellDays > visit.freeDays && ' (quá hạn miễn phí)'}
                  </span>
                }
              />
            )}
            {visit.notes && <Row label="Ghi chú" value={visit.notes} />}
          </div>
        )}

        {/* ── EVENTS ────────────────────────────────────────────────────────── */}
        {tab === 'EVENTS' && (
          <div>
            {eventsState === 'loading' && <LoadingState label="Đang tải sự kiện..." />}
            {eventsState === 'error' && (
              <div className="text-rose-600 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> {eventsError}
              </div>
            )}
            {eventsState === 'empty' && (
              <EmptyState label="Chưa có sự kiện nào." />
            )}
            {eventsState === 'list' && (
              <ol className="relative border-l border-slate-200 space-y-4 pl-4">
                {events.map((ev) => (
                  <li key={ev.id} className="relative">
                    <span className="absolute -left-[21px] w-3 h-3 bg-blue-500 rounded-full border-2 border-white top-0.5" />
                    <p className="font-semibold text-slate-800">{containerEventLabel(ev.eventType)}</p>
                    {ev.actorName && (
                      <p className="text-slate-500">Bởi: {ev.actorName}</p>
                    )}
                    {ev.notes && <p className="text-slate-600 mt-0.5">{ev.notes}</p>}
                    <p className="text-slate-400 mt-0.5">{fmtDate(ev.createdAt)}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {/* ── HOLDS ─────────────────────────────────────────────────────────── */}
        {tab === 'HOLDS' && (
          <div className="space-y-2">
            {visitHolds.length === 0 && <EmptyState label="Không có lệnh giữ nào." />}
            {visitHolds.map((h) => (
              <HoldCard key={h.id} hold={h} />
            ))}
          </div>
        )}

        {/* ── BILLING ───────────────────────────────────────────────────────── */}
        {tab === 'BILLING' && (
          <div className="space-y-3">
            {!hasWebPermission(currentUser, 'billing.read') && (
              <ForbiddenState label="Bạn không có quyền xem thông tin hóa đơn." />
            )}
            {hasWebPermission(currentUser, 'billing.read') && (
              <>
                <SummaryCard
                  icon={<Receipt className="w-4 h-4 text-rose-500" />}
                  label="Tổng công nợ chưa thanh toán"
                  value={fmtVnd(totalOutstanding)}
                  highlight={totalOutstanding > 0}
                />
                <SummaryCard
                  icon={<Clock className="w-4 h-4 text-amber-500" />}
                  label="Số ngày lưu kho"
                  value={dwellDays != null ? `${dwellDays} ngày` : '—'}
                />
                {/* Proforma estimated storage charge (B-3) */}
                {proformaLoading && <LoadingState label="Đang tính phí dự kiến..." />}
                {!proformaLoading && proforma && (
                  <SummaryCard
                    icon={<Receipt className="w-4 h-4 text-blue-500" />}
                    label="Dự tính phí lưu kho (Proforma)"
                    value={fmtVnd(proforma.amount)}
                  />
                )}
                {/* Last payment date derived from payments */}
                <SummaryCard
                  icon={<Clock className="w-4 h-4 text-emerald-500" />}
                  label="Ngày thanh toán gần nhất"
                  value={lastPaymentDate ? fmtDate(new Date(lastPaymentDate).toISOString()) : '—'}
                />
                {visitInvoices.length === 0 && <EmptyState label="Chưa có hóa đơn nào." />}
                {visitInvoices.map((inv) => (
                  <div key={inv.id} className="p-3 border border-slate-200 rounded-lg space-y-1 bg-white">
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono">{inv.invoiceNo}</span>
                      <InvoiceStatusBadge status={inv.status} />
                    </div>
                    <Row label="Tổng tiền" value={fmtVnd(inv.totalAmountVnd)} />
                    <Row label="Đã thanh toán" value={fmtVnd(inv.paidAmountVnd)} />
                    <Row label="Phát hành" value={fmtDate(inv.issuedAt)} />
                    <Row label="Hạn thanh toán" value={fmtDate(inv.dueAt)} />
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* ── YARD ──────────────────────────────────────────────────────────── */}
        {tab === 'YARD' && (
          <div className="space-y-3">
            {!hasWebPermission(currentUser, 'yard.read') && (
              <ForbiddenState label="Bạn không có quyền xem thông tin vị trí bãi." />
            )}
            {hasWebPermission(currentUser, 'yard.read') && (
              <>
                <SummaryCard
                  icon={<MapPin className="w-4 h-4 text-blue-500" />}
                  label="Vị trí hiện tại"
                  value={visit.currentLocation ?? 'Chưa xếp vị trí'}
                />
                {yardSlot && (
                  <>
                    <Row label="Khối" value={yardSlot.blockCode} />
                    <Row label="Hàng" value={String(yardSlot.rowNo)} />
                    <Row label="Bay" value={String(yardSlot.bayNo)} />
                    <Row label="Tầng" value={String(yardSlot.tierNo)} />
                    <Row label="Mã ô bãi" value={yardSlot.slotCode} mono />
                    {yardSlot.reeferPower && (
                      <div className="px-2 py-1 bg-blue-50 text-blue-700 rounded text-[10px] font-bold">
                        Ô có nguồn reefer
                      </div>
                    )}
                  </>
                )}
                {!yardSlot && (
                  <EmptyState label="Chưa gán vị trí bãi." />
                )}
              </>
            )}
          </div>
        )}

        {tab === 'WORKFLOW' && (
          <CheckpointChecklist visitId={visit.id} canRecheck={hasWebPermission(currentUser, 'container.update')} />
        )}

        {/* ── DAMAGES ───────────────────────────────────────────────────────── */}
        {tab === 'DAMAGES' && (
          <div className="space-y-3">
            {damagesLoading && <LoadingState label="Đang tải hư hỏng..." />}
            {damagesError && (
              <div className="text-rose-600 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> {damagesError}
              </div>
            )}
            {!damagesLoading && !damagesError && (
              <>
                {/* ContainerDiagram from Stream A — shows 6-face SVG with damage overlays */}
                <ContainerDiagramComponent
                  damages={damages.reduce<FaceDamageSummary[]>((acc, d) => {
                    const existing = acc.find((s) => s.face === d.face);
                    const sev = d.severity ?? 0;
                    if (existing) {
                      existing.count += 1;
                      if (sev > existing.maxSeverity) existing.maxSeverity = sev;
                    } else {
                      acc.push({ face: d.face, count: 1, maxSeverity: sev });
                    }
                    return acc;
                  }, [])}
                />
                {damages.length === 0 && <EmptyState label="Không ghi nhận hư hỏng nào." />}
                {damages.length > 0 && (
                  <div className="space-y-2 mt-3">
                    {damages.map((d) => (
                      <DamageCard key={d.id} damage={d} />
                    ))}
                  </div>
                )}
                {/* B-1: "Xem EIR" navigation link */}
                <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-slate-400 text-[10px]">
                  <Wrench className="w-3 h-3 shrink-0" />
                  <span>Hư hỏng ghi nhận khi nhận container tại cổng (EIR).</span>
                  {onViewEir && (
                    <button
                      type="button"
                      onClick={() => onViewEir(visit.containerNumber)}
                      className="ml-auto text-blue-600 hover:underline font-semibold whitespace-nowrap"
                    >
                      Xem EIR
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ── Sub-components ─────────────────────────────────────────────────────────────

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex justify-between gap-2 py-1 border-b border-slate-50">
      <span className="text-slate-500 shrink-0">{label}</span>
      <span className={`text-slate-900 text-right ${mono ? 'font-mono' : ''}`}>{value ?? '—'}</span>
    </div>
  );
}

function LoadingState({ label }: { label: string }) {
  return <p className="text-slate-400 text-center py-6">{label}</p>;
}

function EmptyState({ label }: { label: string }) {
  return <p className="text-slate-400 text-center py-4 italic">{label}</p>;
}

function ForbiddenState({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-amber-600 py-4">
      <Shield className="w-4 h-4" />
      <span>{label}</span>
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
  highlight = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 p-3 rounded-lg border ${highlight ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-slate-50'}`}>
      {icon}
      <div>
        <p className="text-[10px] text-slate-500">{label}</p>
        <p className={`font-bold text-sm mt-0.5 ${highlight ? 'text-rose-700' : 'text-slate-900'}`}>{value}</p>
      </div>
    </div>
  );
}

function HoldCard({ hold }: { hold: OperationalHold }) {
  const isActive = hold.status === 'ACTIVE';
  return (
    <div className={`p-3 rounded-lg border ${isActive ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex justify-between font-semibold">
        <span>{hold.holdType}</span>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
          {isActive ? 'ACTIVE' : 'RELEASED'}
        </span>
      </div>
      <p className="text-slate-600 mt-1">{hold.reason}</p>
      <p className="text-slate-400 mt-0.5">Đặt bởi: {hold.placedBy} · {fmtDate(hold.placedAt)}</p>
      {hold.releasedAt && (
        <p className="text-emerald-600 mt-0.5">Dỡ bởi: {hold.releasedBy} · {fmtDate(hold.releasedAt)}</p>
      )}
    </div>
  );
}

function InvoiceStatusBadge({ status }: { status: Invoice['status'] }) {
  const cfg: Record<string, string> = {
    UNPAID: 'bg-rose-100 text-rose-800',
    PARTIALLY_PAID: 'bg-amber-100 text-amber-800',
    PAID: 'bg-emerald-100 text-emerald-700',
    VOID: 'bg-slate-200 text-slate-500',
  };
  const labels: Record<string, string> = {
    UNPAID: 'Chưa TT', PARTIALLY_PAID: 'TT một phần', PAID: 'Đã TT', VOID: 'Đã hủy',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cfg[status] ?? 'bg-slate-100 text-slate-600'}`}>
      {labels[status] ?? status}
    </span>
  );
}

function DamageCard({ damage }: { damage: ContainerDamageEntry }) {
  return (
    <div className="p-3 border border-slate-200 rounded-lg bg-white space-y-1">
      <div className="flex justify-between">
        <span className="font-semibold text-slate-800">{faceName(damage.face)}</span>
        {damage.severity != null && (
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
            damage.severity >= 4 ? 'bg-rose-100 text-rose-700' :
            damage.severity >= 2 ? 'bg-amber-100 text-amber-700' :
            'bg-slate-100 text-slate-600'
          }`}>
            Mức {damage.severity}/5
          </span>
        )}
      </div>
      {damage.damageType && <p className="text-slate-600">Loại: {damage.damageType}</p>}
      {damage.cedexComponent && (
        <p className="font-mono text-[10px] text-slate-500">
          CEDEX: {damage.cedexComponent}/{damage.cedexDamageCode}/{damage.cedexRepairCode}
        </p>
      )}
      {damage.position && <p className="text-slate-500">Vị trí: {damage.position}</p>}
      {damage.notes && <p className="text-slate-600">{damage.notes}</p>}
      <p className="text-slate-400">{fmtDate(damage.recordedAt)}</p>
    </div>
  );
}
