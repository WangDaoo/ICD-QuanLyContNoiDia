import { useViewQueryState } from '../context/useViewQueryState';
import { ModalOverlay } from './ModalOverlay';
import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { TransportHandover, HandoverStatus, PartnerApiClient } from '../types';
import type { HandoverPartnerOption } from '../context/AppContext';
import {
  Plus,
  Search,
  CheckCircle2,
  Building2,
  Warehouse,
  FileCheck,
  ExternalLink,
} from 'lucide-react';
import type { NavigationContext } from '../navigation';
import type { NavTabId } from '../navigation-modules';

import { useCommandAction, CommandNotice } from './useCommandAction';
import { useFormValidation, FormErrors } from './useFormValidation';
import { CollectionState, ConfirmedResourceValue, DetailAvailability } from './CollectionState';
import { API_BASE_URL } from '../services/api/client';
import { handoverExceptionActions } from './handover-exception-actions';
import {
  HANDOVER_STATUS_LABELS,
  handoverConfirmationLabel,
  handoverForVisit,
  handoverNextStep,
  handoverStatusLabel,
  visitToOpenAfterCreate,
} from './handover-status';

interface HandoversViewProps {
  onNavigate: (tab: NavTabId, contextId?: string, context?: NavigationContext) => void;
  targetHandoverId?: string;
  /** Opens the handover of this container, or offers to create one. */
  targetVisitId?: string;
}

function HandoverExceptionForm({ handover }: { handover: TransportHandover }) {
  const { disputeHandover, recoverHandover } = useApp();
  const command = useCommandAction();
  const [choice, setChoice] = useState('');
  const [reasonCode, setReasonCode] = useState('');
  const [note, setNote] = useState('');
  const { mayDispute, mayCancel } = handoverExceptionActions(handover.status);
  if (!mayDispute && !mayCancel) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (command.isPending() || note.trim().length < 3) return;
    if (choice === 'CANCEL' && !window.confirm(`Hủy bàn giao ${handover.transportCode}? Bạn có thể lập lệnh thay thế sau khi hủy.`)) return;
    if (choice === 'DISPUTE' && mayDispute && reasonCode.trim().length >= 2) {
      await command.run(() => disputeHandover(handover.id, reasonCode.trim(), note.trim()));
    } else if ((choice === 'RETRY' && handover.status === 'DELIVERY_FAILED') || (choice === 'CANCEL' && mayCancel)) {
      await command.run(() => recoverHandover(handover.id, choice, note.trim()));
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-slate-200 p-3">
      <label className="block font-semibold">
        Xử lý bàn giao
        <select className="block w-full rounded border p-2" value={choice}
          disabled={command.pending} onChange={event => setChoice(event.target.value)}>
          <option value="">Chọn thao tác</option>
          {mayDispute && <option value="DISPUTE">Ghi nhận tranh chấp</option>}
          {handover.status === 'DELIVERY_FAILED' && <option value="RETRY">Cho phép giao lại</option>}
          {mayCancel && <option value="CANCEL">Hủy bàn giao</option>}
        </select>
      </label>
      {choice === 'DISPUTE' && <label className="block">Mã lý do tranh chấp
        <input required minLength={2} maxLength={120} className="block w-full rounded border p-2"
          value={reasonCode} onChange={event => setReasonCode(event.target.value)} />
      </label>}
      {choice && <>
        <label className="block">Giải thích lý do
          <textarea required minLength={3} maxLength={choice === 'DISPUTE' ? 2000 : 500}
            className="block w-full rounded border p-2" value={note} onChange={event => setNote(event.target.value)} />
        </label>
        <button type="submit" className="rounded border px-4 py-2 font-semibold"
          disabled={command.pending || note.trim().length < 3 || (choice === 'DISPUTE' && reasonCode.trim().length < 2)}>
          Xác nhận xử lý
        </button>
      </>}
      <CommandNotice notice={command.notice} />
    </form>
  );
}

// Partners a new handover may use: the dedicated endpoint (readable with handover.create)
// wins; otherwise fall back to the admin partner list. Revoked partners are never offered.
function handoverPartnerChoices(
  options: HandoverPartnerOption[],
  clients: PartnerApiClient[],
): HandoverPartnerOption[] {
  if (options.length > 0) return options;
  return clients
    .filter(p => p.status === 'ACTIVE')
    .map(p => ({ id: p.id, partnerCode: p.partnerCode, partnerName: p.partnerName }));
}

export const HandoversView: React.FC<HandoversViewProps> = ({ onNavigate, targetHandoverId, targetVisitId }) => {
  const {
    currentUser,
    handovers,
    resourceStatus,
    isLoading,
    refreshData,
    detailStatus,
    partnerClients,
    handoverPartnerOptions = [],
    warehouses,
    containerVisits,
    createHandover,
    publishHandover,
    icdConfirmHandover,
  } = useApp();
  // Containers that have already exited — only these can be handed over
  const exitedVisits = containerVisits.filter(c => c.state === 'EXITED');
  const partnerSelectOptions = handoverPartnerChoices(handoverPartnerOptions, partnerClients);
  const loadState = (key: string) => resourceStatus?.[key] ?? (isLoading ? 'loading' : 'ready');
  const emptyNotice = (key: string, empty: string) => {
    const state = loadState(key);
    if (state === 'loading') return 'Đang tải dữ liệu…';
    if (state === 'forbidden') return 'Tài khoản không có quyền xem danh sách này.';
    if (state === 'error' || state === 'stale') return 'Chưa tải được danh sách; vui lòng thử tải lại.';
    return empty;
  };
  const can = (permission: string) => currentUser.permissionCodes?.some(code => code === '*' || code === permission) ?? false;

  const action = useCommandAction();
  const validation = useFormValidation();
  const [searchTerm, setSearchTerm] = useViewQueryState('handovers', 'search', '');
  const [statusFilter, setStatusFilter] = useViewQueryState('handovers', 'status', 'ALL');
  const [selectedHandoverState, setSelectedHandover] = useState<TransportHandover | null>(
    targetHandoverId
      ? handovers.find((h) => h.id === targetHandoverId) ?? null
      : handovers[0] ?? null,
  );
  // An explicit destination must never borrow the first unrelated entity.
  const selectedHandover = targetHandoverId
    ? handovers.find((h) => h.id === targetHandoverId) ?? null
    : targetVisitId
      ? handoverForVisit(handovers, targetVisitId, selectedHandoverState) ?? null
      : selectedHandoverState;
  const handoverLoadState = resourceStatus?.handovers ?? (isLoading ? 'loading' : 'ready');
  const targetVisit = targetVisitId ? containerVisits.find((c) => c.id === targetVisitId) : undefined;
  // What the detail pane says when the requested destination has nothing to show.
  const missingTarget = () => {
    if (handoverLoadState === 'loading') return 'Đang tải lệnh bàn giao được yêu cầu…';
    if (handoverLoadState === 'forbidden') return 'Bạn không có quyền xem lệnh bàn giao này.';
    if (handoverLoadState === 'error' || handoverLoadState === 'stale')
      return 'Chưa tải được lệnh bàn giao được yêu cầu. Hãy tải lại dữ liệu để kiểm tra.';
    if (targetHandoverId)
      return 'Không tìm thấy lệnh bàn giao được yêu cầu. Hãy quay về danh sách để chọn lại.';
    if (!targetVisit)
      return emptyNotice('containerVisits', 'Không tìm thấy container được yêu cầu. Hãy quay về danh sách để chọn lại.');
    return targetVisit.state === 'EXITED'
      ? `Container ${targetVisit.containerNumber} chưa có lệnh bàn giao.`
      : `Container ${targetVisit.containerNumber} chưa ra cổng nên chưa thể bàn giao.`;
  };
  const offerCreate =
    handoverLoadState === 'ready' && !targetHandoverId && targetVisit?.state === 'EXITED' && can('handover.create');

  // Still loading, or a known container without a handover: nothing went wrong.
  const missingIsInfo =
    handoverLoadState === 'loading' || (handoverLoadState === 'ready' && !targetHandoverId && !!targetVisit);

  useEffect(() => {
    setSelectedHandover(
      (previous) =>
        targetHandoverId
          ? handovers.find((h) => h.id === targetHandoverId) ?? null
          : handovers.find((h) => h.id === previous?.id) ?? handovers[0] ?? null,
    );
  }, [handovers, targetHandoverId]);
  const detailReady =
    !isLoading && selectedHandover &&
    detailStatus?.handovers?.[selectedHandover.id] === 'ready';
  const receiptReady = detailReady && selectedHandover.confirmations.some(
    (confirmation) => confirmation.confirmationType === 'WAREHOUSE_RECEIVED',
  );

  const [showCreateModal, setShowCreateModal] = useState(false);

  // New Handover form — initial defaults from first valid option; effects keep them valid as data changes
  const [selectedContVisitId, setSelectedContVisitId] = useState(
    exitedVisits[0]?.id || '',
  );
  const [selectedPartnerClientId, setSelectedPartnerClientId] = useState(
    partnerSelectOptions[0]?.id || '',
  );
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(warehouses[0]?.id || '');

  // Keep the container selection valid whenever the exited visit list changes
  useEffect(() => {
    setSelectedContVisitId(prev => {
      const exited = containerVisits.filter(c => c.state === 'EXITED');
      if (exited.length === 0) return '';
      if (exited.find(c => c.id === prev)) return prev;
      return exited[0].id;
    });
  }, [containerVisits]);

  // Keep the partner selection valid whenever the options change
  useEffect(() => {
    const opts = handoverPartnerChoices(handoverPartnerOptions, partnerClients);
    setSelectedPartnerClientId(prev => {
      if (opts.length === 0) return '';
      if (opts.find(p => p.id === prev)) return prev;
      return opts[0].id;
    });
  }, [handoverPartnerOptions, partnerClients]);

  // Keep the warehouse selection valid whenever warehouses change
  useEffect(() => {
    setSelectedWarehouseId(prev => {
      if (warehouses.length === 0) return '';
      if (warehouses.find(w => w.id === prev)) return prev;
      return warehouses[0].id;
    });
  }, [warehouses]);
  const [transportCodeInput, setTransportCodeInput] = useState('');

  const filteredHandovers = handovers.filter((h) => {
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchCode = h.transportCode.toLowerCase().includes(q);
      const matchCont = h.containerNumber.toLowerCase().includes(q);
      const matchPartner = h.partnerName.toLowerCase().includes(q);
      if (!matchCode && !matchCont && !matchPartner) return false;
    }
    if (statusFilter !== 'ALL' && h.status !== statusFilter) return false;
    return true;
  });

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!can('handover.create') || action.isPending() || !validation.validate(e.currentTarget)) return;
    const cont = containerVisits.find((c) => c.id === selectedContVisitId);
    // partnerClients is empty for roles without partner_client.manage, so resolve from the offered options.
    const client = partnerSelectOptions.find((p) => p.id === selectedPartnerClientId);
    const wh = warehouses.find((w) => w.id === selectedWarehouseId);
    if (!cont || !client || !wh) return;

    const res = await action.run(() =>
      createHandover({
        containerVisitId: cont.id,
        partnerClientId: client.id,
        warehouseId: wh.id,
        transportCode: transportCodeInput.trim().toUpperCase(),
        publishNow: false,
      }),
    );

    if (res?.success && res.handover) {
      setSelectedHandover(res.handover);
      setShowCreateModal(false);
      const openVisit = visitToOpenAfterCreate({ handoverId: targetHandoverId, visitId: targetVisitId }, cont.id);
      if (openVisit) onNavigate('handovers', undefined, { visitId: openVisit });
    }
  };

  const handlePublish = async () => {
    if (!can('handover.create') || !selectedHandover) return;
    await action.run(() => publishHandover(selectedHandover.id));
  };

  const handleIcdConfirm = async () => {
    if (!can('handover.confirm') || !selectedHandover || !receiptReady || action.isPending() || !['PARTNER_CONFIRMED', 'DISPUTED'].includes(selectedHandover.status)) return;
    if (!window.confirm(`Duyệt nghiệm thu POD ${selectedHandover.transportCode} (${selectedHandover.containerNumber})? Xác nhận đã đối chiếu người nhận, tình trạng hàng và chứng cứ giao nhận.`)) return;
    await action.run(() =>
      icdConfirmHandover(selectedHandover.id, 'ICD xác nhận hoàn tất bàn giao.'),
    );
  };

  const getStatusBadge = (status: HandoverStatus) => {
    switch (status) {
      case 'DRAFT':
        return (
          <span className="status-frame px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
            {handoverStatusLabel(status)}
          </span>
        );
      case 'READY_FOR_HANDOVER':
        return (
          <span className="status-frame px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
            {handoverStatusLabel(status)}
          </span>
        );
      case 'PARTNER_ACCEPTED':
        return (
          <span className="status-frame px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
            {handoverStatusLabel(status)}
          </span>
        );
      case 'IN_TRANSIT':
        return (
          <span className="status-frame px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 animate-pulse">
            {handoverStatusLabel(status)}
          </span>
        );
      case 'PARTNER_CONFIRMED':
        return (
          <span className="status-frame px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
            {handoverStatusLabel(status)}
          </span>
        );
      case 'ICD_CONFIRMED':
      case 'COMPLETED':
        return (
          <span className="status-frame px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            {handoverStatusLabel(status)}
          </span>
        );
      default:
        return (
          <span className="status-frame px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
            {handoverStatusLabel(status)}
          </span>
        );
    }
  };

  const getStepNumber = (status: HandoverStatus) => {
    switch (status) {
      case 'DRAFT':
        return 1;
      case 'READY_FOR_HANDOVER':
        return 2;
      case 'PARTNER_ACCEPTED':
        return 3;
      case 'IN_TRANSIT':
        return 4;
      case 'PARTNER_CONFIRMED':
        return 5;
      case 'ICD_CONFIRMED':
      case 'COMPLETED':
        return 6;
      default:
        return 1;
    }
  };

  return (
    <div className="space-y-6">
      {!showCreateModal && <CommandNotice notice={action.notice} />}
      {/* Header */}
      <div className="page-heading flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center space-x-2">
            <span className="px-3 py-1 bg-blue-600 text-white font-mono font-bold text-xs rounded">
              BÀN GIAO ĐỐI TÁC
            </span>
            <h2 className="text-lg font-bold text-slate-900">
              Bàn giao vận chuyển ngoài ICD
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý quy trình ủy thác container cho đối tác vận tải ngoài, giao tiếp API và nghiệm
            thu biên bản giao nhận (POD)
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <a
            href={`${API_BASE_URL.replace(/\/$/, '')}/docs`}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
          >
            Tài liệu API
          </a>
          <button
            hidden={!can('handover.create')}
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition shadow-xs flex items-center space-x-2"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo Lệnh Bàn giao mới</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <ReadOnlyNotice writePermissions={['handover.create', 'handover.confirm', 'handover.dispute']} />
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm mã VC, số cont, đối tác..."
              aria-label="Tìm lệnh bàn giao"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <select
            aria-label="Lọc trạng thái bàn giao"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-700 font-medium"
          >
            <option value="ALL">Tất cả trạng thái</option>
            {Object.entries(HANDOVER_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        <span className="text-slate-400"><ConfirmedResourceValue resource="handovers">Hiển thị {filteredHandovers.length} lệnh bàn giao</ConfirmedResourceValue></span>
      </div>

      {/* Layout: List + Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Handovers List */}
        <div className="space-y-3">
          <CollectionState
            resource="handovers"
            count={filteredHandovers.length}
            total={handovers.length}
            filtered={!!searchTerm || statusFilter !== 'ALL'}
            onClear={() => {
              setSearchTerm('');
              setStatusFilter('ALL');
            }}
          />
          {filteredHandovers.map((h) => {
            const isSelected = selectedHandover?.id === h.id;
            return (
              <button
                type="button"
                aria-pressed={isSelected}
                key={h.id}
                disabled={action.pending}
                onClick={() => {
                  setSelectedHandover(h);
                  onNavigate('handovers', h.id);
                }}
                className={`block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 p-4 rounded-xl border cursor-pointer transition ${
                  isSelected
                    ? 'bg-blue-50/50 border-blue-500 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <span className="block flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-blue-700">
                    {h.transportCode}
                  </span>
                  {getStatusBadge(h.status)}
                </span>
                <span className="block font-mono font-bold text-slate-900 text-xs mt-2 flex items-center space-x-2">
                  <span>{h.containerNumber}</span>
                  <span className="font-sans font-normal text-slate-400">({h.containerType})</span>
                </span>
                <span className="block text-caption text-slate-600 mt-2 space-y-1">
                  <span className="block">
                    Đối tác: <strong>{h.partnerName}</strong>
                  </span>
                  <span className="block">
                    Đích đến: <strong>{h.warehouseName}</strong>
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Right 2 Columns: Handover State Machine Inspection */}
        <div className="lg:col-span-2">
          {selectedHandover ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-6 text-xs">
              <DetailAvailability resource="handovers" id={selectedHandover.id} />
              {/* Header Info */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-4 gap-3">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-lg font-mono font-bold text-slate-900">
                      {selectedHandover.transportCode}
                    </h3>
                    {getStatusBadge(selectedHandover.status)}
                  </div>
                  <p className="text-slate-500 mt-1">
                    Hồ sơ Container:{' '}
                    <strong className="font-mono text-slate-800">
                      {selectedHandover.containerNumber}
                    </strong>{' '}
                    ({selectedHandover.containerType})
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => onNavigate('containers', selectedHandover.containerVisitId)}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg flex items-center space-x-1"
                  >
                    <span>Xem Hồ sơ Container</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* State Machine Stepper */}
              <div>
                <div className="font-bold text-slate-700 uppercase tracking-wider text-caption mb-3">
                  Tiến trình bàn giao
                </div>
                <div className="grid grid-cols-6 gap-2 text-center">
                  {[
                    { key: 'DRAFT', label: '1. Bản nháp' },
                    { key: 'READY_FOR_HANDOVER', label: '2. Sẵn sàng' },
                    { key: 'PARTNER_ACCEPTED', label: '3. Đã nhận' },
                    { key: 'IN_TRANSIT', label: '4. Đang đi' },
                    { key: 'PARTNER_CONFIRMED', label: '5. Đã giao kho' },
                    { key: 'COMPLETED', label: '6. Nghiệm thu' },
                  ].map((step, idx) => {
                    const currentStepNum = getStepNumber(selectedHandover.status);
                    const isPassed = idx + 1 <= currentStepNum;
                    const isCurrent = idx + 1 === currentStepNum;

                    return (
                      <div
                        key={step.key}
                        className={`p-2 rounded-lg border font-semibold text-caption transition ${
                          isCurrent
                            ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                            : isPassed
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        {step.label}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Handover Details Cards */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-800 flex items-center space-x-2">
                    <Building2 className="w-4 h-4 text-blue-600" />
                    <span>Đối tác Vận tải ngoài</span>
                  </div>
                  <div>
                    Tên đối tác: <strong>{selectedHandover.partnerName}</strong>
                  </div>
                  <div>
                    Mã đối tác:{' '}
                    <strong className="font-mono text-blue-700">
                      {selectedHandover.partnerCode ?? '-'}
                    </strong>
                  </div>
                  <div>
                    Ghi chú đơn:{' '}
                    <span className="text-slate-600">{selectedHandover.notes || 'Không có'}</span>
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-800 flex items-center space-x-2">
                    <Warehouse className="w-4 h-4 text-blue-600" />
                    <span>Kho nhận hàng đích</span>
                  </div>
                  <div>
                    Tên kho nhận: <strong>{selectedHandover.warehouseName}</strong>
                  </div>
                  <div>
                    Địa chỉ kho:{' '}
                    <span className="text-slate-600">{selectedHandover.warehouseAddress}</span>
                  </div>
                  <div>
                    Dự kiến đến kho:{' '}
                    <span className="text-slate-700 font-semibold">
                      {selectedHandover.expectedDeliveryAt
                        ? new Date(selectedHandover.expectedDeliveryAt).toLocaleString('vi-VN')
                        : 'Chưa có lịch hẹn'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Operational Action Bar (Depending on current state) */}
              <div className="bg-blue-50/70 border border-blue-200 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-blue-950">Trạng thái bàn giao:</div>
                  <div className="text-blue-800 text-caption">
                    {handoverNextStep(selectedHandover.status)}
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  {['DRAFT', 'PARTNER_REJECTED'].includes(selectedHandover.status) && (
                    <button
                      hidden={!can('handover.create')}
                      disabled={action.pending}
                      onClick={handlePublish}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg shadow-xs"
                    >
                      Sẵn sàng Bàn giao
                    </button>
                  )}

                  {['PARTNER_CONFIRMED', 'DISPUTED'].includes(selectedHandover.status) && (
                    <button
                      hidden={!can('handover.confirm')}
                      disabled={action.pending || !receiptReady}
                      title={detailReady && !receiptReady ? 'Chưa có biên nhận giao hàng tại kho để đối chiếu.' : undefined}
                      onClick={handleIcdConfirm}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-xs flex items-center space-x-2"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Duyệt nghiệm thu POD</span>
                    </button>
                  )}

                  {(selectedHandover.status === 'ICD_CONFIRMED' ||
                    selectedHandover.status === 'COMPLETED') && (
                    <span className="px-3 py-2 bg-emerald-100 text-emerald-800 font-bold rounded-lg flex items-center space-x-1">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Đã hoàn tất</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Confirmations & Milestones History */}
              {detailReady && can('handover.dispute') && <HandoverExceptionForm
                key={selectedHandover.id + selectedHandover.status} handover={selectedHandover} />}
              <div className="space-y-3">
                <div className="font-bold text-slate-800 flex items-center space-x-2 border-b border-slate-200 pb-1">
                  <FileCheck className="w-4 h-4 text-blue-600" />
                  <span>Lịch sử bàn giao</span>
                </div>

                {!detailReady ? (
                  <p className="text-slate-700">Chưa tải đầy đủ lịch sử xác nhận.</p>
                ) : selectedHandover.confirmations.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 bg-slate-50 rounded-xl">
                    Chưa phát sinh mốc xác nhận nào
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedHandover.confirmations.map((conf) => (
                      <div
                        key={conf.id}
                        className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span className="px-2 py-1 bg-blue-100 text-blue-800 font-bold text-caption rounded">
                              {handoverConfirmationLabel(conf.confirmationType)}
                            </span>
                            <span className="font-bold text-slate-800">{conf.actor}</span>
                          </div>
                          <span className="text-slate-400 text-caption">
                            {new Date(conf.confirmedAt).toLocaleString('vi-VN')}
                          </span>
                        </div>

                        <div className="text-slate-700">{conf.note || 'Xác nhận hợp lệ'}</div>

                        {conf.confirmationType === 'WAREHOUSE_RECEIVED' && (
                          <div className="space-y-2 text-slate-700">
                            <p>Người nhận: <strong>{conf.receiverName || 'Chưa cung cấp'}</strong>{conf.receiverPhone ? ` · ${conf.receiverPhone}` : ''}</p>
                            <p>Tình trạng hàng: <strong>{conf.condition || 'Chưa cung cấp'}</strong></p>
                            <p>GPS: {conf.latitude != null && conf.longitude != null
                              ? `${conf.latitude}, ${conf.longitude}${conf.accuracyM != null ? ` (độ chính xác ${conf.accuracyM} m)` : ''}`
                              : 'Chưa cung cấp'}</p>
                            <div className="flex flex-wrap gap-3">
                              {conf.proofImageUrl && /^https?:\/\//i.test(conf.proofImageUrl)
                                ? <a href={conf.proofImageUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline font-semibold">Mở ảnh POD</a>
                                : <span>Ảnh POD: chưa có liên kết hợp lệ</span>}
                              {conf.signatureUrl && /^https?:\/\//i.test(conf.signatureUrl)
                                ? <a href={conf.signatureUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline font-semibold">Mở chữ ký giao nhận</a>
                                : <span>Chữ ký: chưa có liên kết hợp lệ</span>}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : targetHandoverId || targetVisitId ? (
            <div
              role={missingIsInfo ? 'status' : 'alert'}
              className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-700 space-y-3"
            >
              <p>{missingTarget()}</p>
              <div className="flex flex-wrap items-center gap-3">
                {offerCreate && targetVisitId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedContVisitId(targetVisitId);
                      setShowCreateModal(true);
                    }}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg shadow-xs"
                  >
                    Tạo lệnh bàn giao cho container này
                  </button>
                )}
                {(handoverLoadState === 'error' || handoverLoadState === 'stale') && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void refreshData()}
                    className="font-semibold text-blue-700 underline disabled:opacity-50"
                  >
                    Tải lại lệnh bàn giao
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('handovers')}
                  className="font-semibold text-blue-700 underline"
                >
                  Quay về danh sách
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400 text-xs">
              Chọn một Lệnh bàn giao bên trái để xem chi tiết
            </div>
          )}
        </div>
      </div>

      {/* Create Handover Modal */}
      {showCreateModal && (
        <ModalOverlay
          aria-labelledby="handovers-dialog-1-title"
          pending={action.pending}
          onClose={() => {
            if (!action.isPending()) setShowCreateModal(false);
          }}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="handovers-dialog-1-title" className="text-base font-bold text-slate-900 mb-2">
              Tạo lệnh bàn giao vận chuyển ngoài
            </h3>
            <p className="text-slate-500 mb-4">
              Khởi tạo hồ sơ ủy thác container ra ngoài ICD cho đối tác vận tải chuyển đến kho nhận
              đích.
            </p>

            <form noValidate onSubmit={handleCreate} className="space-y-4">
              <FormErrors errors={validation.errors} />
              <CommandNotice notice={action.notice} />
              <fieldset disabled={action.pending} className="space-y-4">
                <div>
                  <label
                    htmlFor="handovers-transport-code-input"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Mã chuyến vận chuyển*
                  </label>
                  <input
                    id="handovers-transport-code-input"
                    {...validation.props('handovers-transport-code-input')}
                    type="text"
                    required
                    value={transportCodeInput}
                    onChange={(e) => setTransportCodeInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase font-mono font-bold"
                  />
                </div>

                <div>
                  <label
                    htmlFor="handovers-selected-cont-visit-id"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Chọn Container cần bàn giao*
                  </label>
                  <select
                    required
                    {...validation.props('handovers-selected-cont-visit-id')}
                    id="handovers-selected-cont-visit-id"
                    value={selectedContVisitId}
                    onChange={(e) => setSelectedContVisitId(e.target.value)}
                    disabled={exitedVisits.length === 0}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold bg-white disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    {exitedVisits.length === 0 ? (
                      <option value="">— Không có container đã ra cổng —</option>
                    ) : (
                      exitedVisits.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.containerNumber} — {c.consigneeName}
                        </option>
                      ))
                    )}
                  </select>
                  {exitedVisits.length === 0 && (
                    <p className="text-xs text-amber-700 mt-1" role="status">
                      {emptyNotice('containerVisits', 'Không có container nào đã ra cổng để bàn giao.')}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="handovers-selected-partner-client-id"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Đối tác vận tải*
                    </label>
                    <select
                      required
                      {...validation.props('handovers-selected-partner-client-id')}
                      id="handovers-selected-partner-client-id"
                      value={selectedPartnerClientId}
                      onChange={(e) => setSelectedPartnerClientId(e.target.value)}
                      disabled={partnerSelectOptions.length === 0}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      {partnerSelectOptions.length === 0 ? (
                        <option value="">— Chưa có đối tác —</option>
                      ) : (
                        partnerSelectOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.partnerName} ({p.partnerCode})
                          </option>
                        ))
                      )}
                    </select>
                    {partnerSelectOptions.length === 0 && (
                      <p className="text-xs text-amber-700 mt-1" role="status">
                        {emptyNotice('handoverPartnerOptions', 'Chưa có đối tác vận tải đang hoạt động.')}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="handovers-selected-warehouse-id"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Kho nhận đích*
                    </label>
                    <select
                      required
                      {...validation.props('handovers-selected-warehouse-id')}
                      id="handovers-selected-warehouse-id"
                      value={selectedWarehouseId}
                      onChange={(e) => setSelectedWarehouseId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                    >
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </fieldset>
              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={action.pending}
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={action.pending || exitedVisits.length === 0 || partnerSelectOptions.length === 0}
                  className="px-4 py-2 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  Tạo Lệnh Bàn Giao
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
};
