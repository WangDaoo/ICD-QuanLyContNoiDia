import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Wrench, X, AlertTriangle, CheckCircle2, Clock, XCircle, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ViewQueryContext } from '../context/useViewQueryState';
import { canAccessWebTab, hasWebPermission } from '../services/permissions';
import {
  repairService,
  type RepairEstimate,
  type RepairEstimateItem,
  type RepairWorkOrder,
} from '../services/api/repair.service';
import { clearRepairVisitTarget, repairEstimateQuery, type EstimateStatusTab } from './repair/repair-estimate-query';

// --- Helpers ---
const ESTIMATE_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Nháp',
  SUBMITTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
};

const WORK_ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ thực hiện',
  IN_PROGRESS: 'Đang thực hiện',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
};

const REPAIR_STANDARD_LABELS: Record<string, string> = {
  IICL: 'IICL',
  CARRIER: 'Hãng tàu',
  DEPOT: 'Depot',
};

function formatCurrency(amount: string | number, currency = 'VND'): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (Number.isNaN(num)) return '—';
  if (currency === 'VND') {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(num);
  }
  return `${num.toLocaleString()} ${currency}`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN');
}

function StatusChip({ status }: { status: string }) {
  const configs: Record<string, { label: string; cls: string }> = {
    DRAFT: { label: 'Nháp', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
    SUBMITTED: { label: 'Chờ duyệt', cls: 'bg-amber-100 text-amber-700 border-amber-300' },
    APPROVED: { label: 'Đã duyệt', cls: 'bg-emerald-100 text-emerald-700 border-emerald-300' },
    REJECTED: { label: 'Từ chối', cls: 'bg-rose-100 text-rose-700 border-rose-300' },
    PENDING: { label: 'Chờ thực hiện', cls: 'bg-blue-100 text-blue-700 border-blue-300' },
    IN_PROGRESS: { label: 'Đang thực hiện', cls: 'bg-indigo-100 text-indigo-700 border-indigo-300 animate-pulse' },
    COMPLETED: { label: 'Hoàn thành', cls: 'bg-green-100 text-green-700 border-green-300' },
    CANCELLED: { label: 'Đã hủy', cls: 'bg-gray-100 text-gray-500 border-gray-300' },
  };
  const config = configs[status] ?? { label: status, cls: 'bg-slate-100 text-slate-700 border-slate-300' };
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${config.cls}`}>
      {config.label}
    </span>
  );
}

function StatusTabButton({ tab, active, onClick, count }: { tab: EstimateStatusTab; active: boolean; onClick: () => void; count?: number }) {
  const labels: Record<EstimateStatusTab, string> = {
    ALL: 'Tất cả',
    DRAFT: 'Nháp',
    SUBMITTED: 'Chờ duyệt',
    APPROVED: 'Đã duyệt',
    REJECTED: 'Từ chối',
    IN_PROGRESS: 'Đang thực hiện',
  };
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
        active
          ? 'bg-blue-600 text-white border-blue-600'
          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
      }`}
    >
      {labels[tab]}
      {count !== undefined && (
        <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
          {count}
        </span>
      )}
    </button>
  );
}

// --- Estimate Items table ---
function EstimateItemsTable({ items }: { items: RepairEstimateItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-400 italic">Chưa có hạng mục sửa chữa.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-xs border-collapse">
        <thead>
          <tr className="bg-slate-50 text-slate-400 uppercase tracking-wide font-semibold">
            <th className="px-3 py-2 text-left">Mặt</th>
            <th className="px-3 py-2 text-left">CEDEX</th>
            <th className="px-3 py-2 text-left">Loại hư hỏng</th>
            <th className="px-3 py-2 text-right">SL</th>
            <th className="px-3 py-2 text-right">Đơn giá</th>
            <th className="px-3 py-2 text-right">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-2 font-medium text-slate-700">{item.face}</td>
              <td className="px-3 py-2 text-slate-500 font-mono">
                {[item.cedexComponent, item.cedexDamageCode, item.cedexRepairCode].filter(Boolean).join('-') || '—'}
              </td>
              <td className="px-3 py-2 text-slate-500">{item.damageType ?? '—'}</td>
              <td className="px-3 py-2 text-right">{item.quantity}</td>
              <td className="px-3 py-2 text-right">{Number(item.unitCost).toLocaleString('vi-VN')}</td>
              <td className="px-3 py-2 text-right font-semibold">{Number(item.totalCost).toLocaleString('vi-VN')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Work Order info ---
function WorkOrderInfo({ workOrder }: { workOrder: RepairWorkOrder }) {
  return (
    <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 space-y-1">
      <div className="flex items-center gap-2">
        <Wrench className="w-4 h-4 text-blue-600 shrink-0" />
        <span className="text-xs font-semibold text-blue-800">Lệnh sửa chữa</span>
        <StatusChip status={workOrder.status} />
      </div>
      <div className="grid grid-cols-2 gap-x-4 text-xs text-slate-600">
        <span className="text-slate-400">Kỹ thuật viên:</span>
        <span>{workOrder.assignedTo?.name ?? '—'}</span>
        <span className="text-slate-400">Bắt đầu:</span>
        <span>{formatDate(workOrder.startedAt)}</span>
        <span className="text-slate-400">Hoàn thành:</span>
        <span>{formatDate(workOrder.completedAt)}</span>
        {workOrder.technicianNotes && (
          <>
            <span className="text-slate-400">Ghi chú KTV:</span>
            <span>{workOrder.technicianNotes}</span>
          </>
        )}
      </div>
    </div>
  );
}

// --- Slide-in Detail Panel ---
interface EstimateDetailPanelProps {
  estimate: RepairEstimate;
  canApprove: boolean;
  canCreate: boolean;
  canExecute: boolean;
  onClose: () => void;
  onAction: (action: string, estimateId: string, reason?: string) => void;
  actionLoading: boolean;
}

function EstimateDetailPanel({ estimate, canApprove, canCreate, canExecute, onClose, onAction, actionLoading }: EstimateDetailPanelProps) {
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [confirmAction, setConfirmAction] = useState<string | null>(null);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  }, [onClose]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handleConfirm = (action: string) => {
    setConfirmAction(null);
    if (action === 'reject') {
      onAction('reject', estimate.id, rejectReason);
    } else {
      onAction(action, estimate.id);
    }
  };

  return (
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-black/20 z-20"
        onClick={onClose}
        aria-hidden="true"
      />
      {/* Panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết yêu cầu sửa chữa"
        className="fixed right-0 top-14 bottom-0 w-[480px] bg-white border-l border-slate-200 shadow-xl z-30 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Chi tiết yêu cầu sửa chữa</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {estimate.containerVisit?.container?.containerNumber ?? '—'} · #{estimate.id.slice(-8).toUpperCase()}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Summary */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <span className="text-slate-400">Trạng thái</span>
            <StatusChip status={estimate.status} />
            <span className="text-slate-400">Tiêu chuẩn</span>
            <span className="font-medium text-slate-700">{REPAIR_STANDARD_LABELS[estimate.repairStandard] ?? estimate.repairStandard}</span>
            <span className="text-slate-400">Tổng chi phí</span>
            <span className="font-bold text-slate-900">{formatCurrency(estimate.totalCost, estimate.currency)}</span>
            <span className="text-slate-400">Ngoại tệ</span>
            <span className="text-slate-700">{estimate.currency}</span>
            <span className="text-slate-400">Ngày tạo</span>
            <span className="text-slate-700">{formatDate(estimate.createdAt)}</span>
            <span className="text-slate-400">Người tạo</span>
            <span className="text-slate-700">{estimate.createdBy?.name ?? '—'}</span>
            {estimate.submittedAt && (
              <>
                <span className="text-slate-400">Ngày nộp</span>
                <span className="text-slate-700">{formatDate(estimate.submittedAt)}</span>
              </>
            )}
            {estimate.approvedAt && (
              <>
                <span className="text-slate-400">Người duyệt</span>
                <span className="text-slate-700">{estimate.approvedBy?.name ?? '—'}</span>
                <span className="text-slate-400">Ngày duyệt</span>
                <span className="text-slate-700">{formatDate(estimate.approvedAt)}</span>
              </>
            )}
            {estimate.rejectionReason && (
              <>
                <span className="text-slate-400">Lý do từ chối</span>
                <span className="text-rose-700 font-medium">{estimate.rejectionReason}</span>
              </>
            )}
          </div>

          {/* Items */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">
              Hạng mục sửa chữa ({estimate.items.length})
            </h4>
            <EstimateItemsTable items={estimate.items} />
            {estimate.items.length > 0 && (
              <div className="mt-2 text-right text-sm font-bold text-slate-900">
                Tổng: {formatCurrency(estimate.totalCost, estimate.currency)}
              </div>
            )}
          </div>

          {/* Work order */}
          {estimate.workOrder && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">Lệnh thực hiện</h4>
              <WorkOrderInfo workOrder={estimate.workOrder} />
            </div>
          )}

          {/* Reject form */}
          {showRejectForm && (
            <div className="space-y-2 p-3 bg-rose-50 border border-rose-200 rounded-lg">
              <label className="text-xs font-semibold text-rose-700">Lý do từ chối (bắt buộc)</label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                placeholder="Nhập lý do từ chối..."
                className="w-full text-sm border border-rose-200 rounded-md p-2 resize-none focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>
          )}

          {/* Confirmation dialog */}
          {confirmAction && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
              <p className="text-sm font-semibold text-amber-800">
                {confirmAction === 'approve' ? 'Xác nhận duyệt yêu cầu này?' : ''}
                {confirmAction === 'reject' ? 'Xác nhận từ chối yêu cầu này?' : ''}
                {confirmAction === 'submit' ? 'Xác nhận nộp yêu cầu để duyệt?' : ''}
                {confirmAction === 'revise' ? 'Chuyển lại trạng thái Nháp để sửa đổi?' : ''}
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => handleConfirm(confirmAction)}
                  disabled={actionLoading || (confirmAction === 'reject' && !rejectReason.trim())}
                  className="px-3 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-md hover:bg-amber-700 disabled:opacity-50"
                >
                  Xác nhận
                </button>
                <button
                  onClick={() => { setConfirmAction(null); setShowRejectForm(false); }}
                  className="px-3 py-1.5 text-xs font-semibold bg-white text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Actions footer */}
        <div className="border-t border-slate-200 px-4 py-3 flex flex-wrap gap-2 shrink-0">
          {/* DRAFT: submit */}
          {estimate.status === 'DRAFT' && canCreate && (
            <button
              onClick={() => setConfirmAction('submit')}
              disabled={actionLoading || estimate.items.length === 0}
              className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
            >
              <Clock className="w-3.5 h-3.5" /> Nộp duyệt
            </button>
          )}
          {/* SUBMITTED: approve / reject */}
          {estimate.status === 'SUBMITTED' && canApprove && (
            <>
              <button
                onClick={() => setConfirmAction('approve')}
                disabled={actionLoading}
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Duyệt
              </button>
              <button
                onClick={() => { setShowRejectForm(true); setConfirmAction('reject'); }}
                disabled={actionLoading}
                className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-md hover:bg-rose-700 disabled:opacity-50 flex items-center gap-1"
              >
                <XCircle className="w-3.5 h-3.5" /> Từ chối
              </button>
            </>
          )}
          {/* REJECTED: revise */}
          {estimate.status === 'REJECTED' && canCreate && (
            <button
              onClick={() => setConfirmAction('revise')}
              disabled={actionLoading}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-600 text-white rounded-md hover:bg-slate-700 disabled:opacity-50 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Sửa lại
            </button>
          )}
          {/* Work order: start (PENDING → IN_PROGRESS) — requires repair.execute */}
          {estimate.workOrder?.status === 'PENDING' && canExecute && (
            <button
              onClick={() => onAction('start-wo', estimate.id)}
              disabled={actionLoading}
              className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
            >
              <Wrench className="w-3.5 h-3.5" /> Bắt đầu sửa chữa
            </button>
          )}
          {/* Work order: complete (IN_PROGRESS → COMPLETED) — requires repair.execute */}
          {estimate.workOrder?.status === 'IN_PROGRESS' && canExecute && (
            <button
              onClick={() => onAction('complete-wo', estimate.id)}
              disabled={actionLoading}
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Hoàn tất sửa chữa
            </button>
          )}
          <button
            onClick={onClose}
            className="ml-auto px-3 py-1.5 text-xs font-semibold bg-white text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
          >
            Đóng
          </button>
        </div>
      </div>
    </>
  );
}

// --- Main RepairView component ---
interface RepairViewProps {
  targetEstimateId?: string;
  targetWorkOrderId?: string;
  targetVisitId?: string;
}

export const RepairView: React.FC<RepairViewProps> = ({ targetEstimateId, targetWorkOrderId, targetVisitId }) => {
  const { currentUser, containerVisits } = useApp();

  // Permission checks
  const canRead = canAccessWebTab(currentUser, 'repair');
  const canCreate = hasWebPermission(currentUser, 'repair.create');
  const canApprove = hasWebPermission(currentUser, 'repair.approve');
  const canExecute = hasWebPermission(currentUser, 'repair.execute');

  // Filter state
  const [statusTab, setStatusTab] = useState<EstimateStatusTab>('ALL');
  const [page, setPage] = useState(1);
  // Arriving from a task or container narrows the list to that container visit until the user clears it.
  const [visitFilter, setVisitFilter] = useState<string | undefined>(targetVisitId);

  // Data state
  const [estimates, setEstimates] = useState<RepairEstimate[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail panel state
  const [selectedEstimate, setSelectedEstimate] = useState<RepairEstimate | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const requestRef = useRef(0);

  const fetchData = useCallback(async () => {
    if (!canRead) { setLoading(false); return; }
    const ticket = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await repairService.findAll(repairEstimateQuery({ page, statusTab, visitId: visitFilter }));
      if (ticket !== requestRef.current) return;
      setEstimates(result.data);
      setTotalPages(result.meta.totalPages);
      setTotal(result.meta.total);
    } catch (err) {
      if (ticket !== requestRef.current) return;
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu.');
    } finally {
      if (ticket === requestRef.current) setLoading(false);
    }
  }, [canRead, page, statusTab, visitFilter]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Reset page on tab change
  useEffect(() => { setPage(1); }, [statusTab]);

  // A new navigation target replaces the container filter
  useEffect(() => {
    setVisitFilter(targetVisitId);
    setPage(1);
  }, [targetVisitId]);

  const viewQuery = useContext(ViewQueryContext);
  const showAllEstimates = () => {
    setVisitFilter(undefined);
    setPage(1);
    clearRepairVisitTarget(viewQuery);
  };

  const visitFilterContainer = visitFilter
    ? containerVisits.find((v) => v.id === visitFilter)?.containerNumber ??
      estimates.find((e) => e.containerVisitId === visitFilter)?.containerVisit?.container?.containerNumber
    : undefined;

  // Auto-select estimate when navigated here from a task
  useEffect(() => {
    if (!targetEstimateId && !targetWorkOrderId) return;
    if (targetEstimateId) {
      const match = estimates.find((e) => e.id === targetEstimateId);
      if (match) setSelectedEstimate(match);
    } else if (targetWorkOrderId) {
      const match = estimates.find((e) => e.workOrder?.id === targetWorkOrderId);
      if (match) setSelectedEstimate(match);
    }
  }, [estimates, targetEstimateId, targetWorkOrderId]);

  const handleAction = async (action: string, estimateId: string, reason?: string) => {
    setActionLoading(true);
    setActionFeedback(null);
    try {
      let updated: RepairEstimate;
      if (action === 'submit') updated = await repairService.submit(estimateId);
      else if (action === 'approve') updated = await repairService.approve(estimateId);
      else if (action === 'reject') updated = await repairService.reject(estimateId, reason ?? '');
      else if (action === 'revise') updated = await repairService.revise(estimateId);
      else if (action === 'start-wo' && selectedEstimate?.workOrder) {
        const wo = await repairService.startWorkOrder(selectedEstimate.workOrder.id);
        const merged = { ...selectedEstimate, workOrder: wo };
        setSelectedEstimate(merged);
        setEstimates((prev) => prev.map((e) => (e.id === estimateId ? merged : e)));
        setActionFeedback({ type: 'success', message: 'Đã bắt đầu lệnh sửa chữa.' });
        return;
      } else if (action === 'complete-wo' && selectedEstimate?.workOrder) {
        const wo = await repairService.completeWorkOrder(selectedEstimate.workOrder.id);
        const merged = { ...selectedEstimate, workOrder: wo };
        setSelectedEstimate(merged);
        setEstimates((prev) => prev.map((e) => (e.id === estimateId ? merged : e)));
        setActionFeedback({ type: 'success', message: 'Đã hoàn tất lệnh sửa chữa.' });
        return;
      } else return;

      setSelectedEstimate(updated);
      setEstimates((prev) => prev.map((e) => (e.id === estimateId ? updated : e)));
      setActionFeedback({ type: 'success', message: 'Cập nhật thành công.' });
    } catch (err) {
      setActionFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Có lỗi xảy ra.' });
    } finally {
      setActionLoading(false);
    }
  };

  if (!canRead) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-slate-500">
        <AlertTriangle className="w-10 h-10 text-amber-400" />
        <p className="text-base font-semibold">Không có quyền truy cập</p>
        <p className="text-sm">Tài khoản hiện tại không có quyền xem module Sửa chữa.</p>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${selectedEstimate ? 'mr-[480px]' : ''} transition-all duration-200`}>
      {/* Header */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Wrench className="w-5 h-5 text-blue-600" />
            <span>Sửa chữa container (M&amp;R)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý yêu cầu sửa chữa, dự toán chi phí và lệnh thực hiện theo chuẩn IICL/CEDEX.
          </p>
        </div>
        <div className="text-sm text-slate-500">
          Tổng: <span className="font-bold text-slate-800">{total}</span> yêu cầu
        </div>
      </div>

      {/* Action feedback */}
      {actionFeedback && (
        <div
          className={`p-3 rounded-lg text-sm font-medium flex items-center gap-2 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}
        >
          {actionFeedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {actionFeedback.message}
          <button onClick={() => setActionFeedback(null)} className="ml-auto">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs">
        <div className="flex gap-2 p-3 border-b border-slate-100 flex-wrap">
          {(['ALL', 'DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'IN_PROGRESS'] as EstimateStatusTab[]).map((tab) => (
            <StatusTabButton
              key={tab}
              tab={tab}
              active={statusTab === tab}
              onClick={() => setStatusTab(tab)}
            />
          ))}
        </div>

        {visitFilter && (
          <div className="flex items-center gap-3 px-4 py-2 border-b border-slate-100 bg-blue-50 text-sm text-blue-800">
            <span>
              Đang lọc theo container <strong className="font-mono">{visitFilterContainer ?? 'đã chọn'}</strong>
            </span>
            <button
              type="button"
              onClick={showAllEstimates}
              className="ml-auto text-xs font-semibold text-blue-700 underline"
            >
              Xem tất cả phiếu
            </button>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="p-8 text-center text-slate-400 text-sm">Đang tải...</div>
        ) : error ? (
          <div className="p-8 text-center text-rose-500 text-sm">
            <AlertTriangle className="w-6 h-6 mx-auto mb-2" />
            {error}
            <button onClick={() => void fetchData()} className="ml-2 text-blue-600 underline text-xs">Thử lại</button>
          </div>
        ) : estimates.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">
            <Wrench className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            <p>Không có yêu cầu sửa chữa nào.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 text-xs text-slate-400 uppercase tracking-wide font-semibold">
                  <th className="px-4 py-2.5 text-left">Container</th>
                  <th className="px-4 py-2.5 text-left">Tiêu chuẩn</th>
                  <th className="px-4 py-2.5 text-left">Trạng thái</th>
                  <th className="px-4 py-2.5 text-right">Hạng mục</th>
                  <th className="px-4 py-2.5 text-right">Tổng chi phí</th>
                  <th className="px-4 py-2.5 text-left">Lệnh SC</th>
                  <th className="px-4 py-2.5 text-left">Ngày tạo</th>
                  <th className="px-4 py-2.5 text-left">Người tạo</th>
                </tr>
              </thead>
              <tbody>
                {estimates.map((estimate) => (
                  <tr
                    key={estimate.id}
                    onClick={() => setSelectedEstimate(estimate)}
                    className={`border-t border-slate-100 cursor-pointer transition-colors ${
                      selectedEstimate?.id === estimate.id
                        ? 'bg-blue-50'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold text-blue-700">
                      {estimate.containerVisit?.container?.containerNumber ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {REPAIR_STANDARD_LABELS[estimate.repairStandard] ?? estimate.repairStandard}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusChip status={estimate.status} />
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-700">{estimate.items.length}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                      {formatCurrency(estimate.totalCost, estimate.currency)}
                    </td>
                    <td className="px-4 py-2.5">
                      {estimate.workOrder ? (
                        <StatusChip status={estimate.workOrder.status} />
                      ) : (
                        <span className="text-slate-300 text-xs">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs whitespace-nowrap">
                      {formatDate(estimate.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs">
                      {estimate.createdBy?.name ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
            <span>Trang {page}/{totalPages}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Trước
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || loading}
                className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail slide-in panel */}
      {selectedEstimate && (
        <EstimateDetailPanel
          estimate={selectedEstimate}
          canApprove={canApprove}
          canCreate={canCreate}
          canExecute={canExecute}
          onClose={() => { setSelectedEstimate(null); setActionFeedback(null); }}
          onAction={handleAction}
          actionLoading={actionLoading}
        />
      )}
    </div>
  );
};
