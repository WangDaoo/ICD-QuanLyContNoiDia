import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Search, X, ChevronRight, AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { hasWebPermission } from '../services/permissions';
import {
  depotOrdersService,
  type DepotOrder,
  type DepotOrderStatus,
  type QueryDepotOrdersParams,
  type WorkInstructionType,
} from '../services/api/depot-orders.service';
import { useCommandAction, CommandNotice } from './useCommandAction';
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { ModalOverlay } from './ModalOverlay';

const STATUS_LABELS: Record<DepotOrderStatus, string> = {
  DRAFT: 'Nháp',
  ACTIVE: 'Đang thực hiện',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
};

const STATUS_COLORS: Record<DepotOrderStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  ACTIVE: 'bg-blue-100 text-blue-800',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-rose-100 text-rose-800',
};

const ORDER_TYPE_LABELS: Record<WorkInstructionType, string> = {
  MOVE: 'Di chuyển',
  INSPECT: 'Giám định/Kiểm tra',
  STRIP_STUFF: 'Rút/Đóng hàng',
  REPAIR: 'Sửa chữa',
  WASH: 'Vệ sinh',
  SURVEY: 'Khảo sát',
};

function StatusChip({ status }: { status: DepotOrderStatus }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_COLORS[status] ?? 'bg-slate-100 text-slate-600'}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export const DepotOrdersView: React.FC = () => {
  const { currentUser } = useApp();
  const can = (p: string) => hasWebPermission(currentUser, p);
  const action = useCommandAction();

  const [orders, setOrders] = useState<DepotOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [statusFilter, setStatusFilter] = useState<DepotOrderStatus | ''>('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = orders.find((o) => o.id === selectedId) ?? null;

  const load = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const params: QueryDepotOrdersParams = {
        page,
        pageSize,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search.trim() ? { referenceNumber: search.trim() } : {}),
      };
      const res = await depotOrdersService.findMany(params);
      setOrders(res.data);
      setTotal(res.meta.total);
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 403) {
        setForbidden(true);
      } else {
        setFetchError('Không tải được danh sách lệnh kho depot. Vui lòng thử lại.');
      }
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, statusFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const [confirmDepotAction, setConfirmDepotAction] = useState<{ type: 'activate' | 'cancel'; order: DepotOrder } | null>(null);

  const handleActivate = (order: DepotOrder) => {
    setConfirmDepotAction({ type: 'activate', order });
  };

  const handleCancel = (order: DepotOrder) => {
    setConfirmDepotAction({ type: 'cancel', order });
  };

  const executeDepotConfirm = async () => {
    if (!confirmDepotAction) return;
    const { type, order } = confirmDepotAction;
    setConfirmDepotAction(null);
    await action.run(async () => {
      if (type === 'activate') {
        await depotOrdersService.activate(order.id);
        await load();
        return { success: true, message: 'Đã kích hoạt lệnh kho depot thành công.' };
      } else {
        await depotOrdersService.cancel(order.id);
        setSelectedId(null);
        await load();
        return { success: true, message: 'Đã hủy lệnh kho depot thành công.' };
      }
    });
  };

  const totalPages = Math.ceil(total / pageSize);

  if (forbidden) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-slate-500">
        <AlertCircle className="w-10 h-10 text-rose-300" />
        <p className="text-base font-medium">Không có quyền truy cập</p>
        <p className="text-sm">Liên hệ quản trị viên để được cấp quyền depot_order.read.</p>
      </div>
    );
  }

  return (
    <div className="flex gap-4 h-full">
      {/* Main panel */}
      <div className="flex-1 min-w-0 space-y-4">
        <div className="page-heading flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
              <Building2 className="w-5 h-5 text-blue-600" />
              <span>Lệnh kho depot</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Quản lý lệnh làm hàng depot từ hãng tàu (đóng hàng, rút hàng, sửa chữa…).
            </p>
          </div>
        </div>

        <CommandNotice notice={action.notice} />
        <ReadOnlyNotice writePermissions={['depot_order.manage']} />

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm mã lệnh, tham chiếu..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 w-56"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value as DepotOrderStatus | ''); setPage(1); }}
            className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">Tất cả trạng thái</option>
            {(Object.keys(STATUS_LABELS) as DepotOrderStatus[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
          {(search || statusFilter) && (
            <button
              onClick={() => { setSearch(''); setStatusFilter(''); setPage(1); }}
              className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Xóa lọc
            </button>
          )}
          <span className="ml-auto text-xs text-slate-400">{total} kết quả</span>
        </div>

        {/* Table */}
        {fetchError && (
          <div className="text-sm text-rose-600 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {fetchError}
          </div>
        )}
        {loading ? (
          <div className="text-sm text-slate-400 py-8 text-center">Đang tải...</div>
        ) : orders.length === 0 ? (
          <div className="text-sm text-slate-400 py-12 text-center flex flex-col items-center gap-2">
            <Building2 className="w-10 h-10 text-slate-200" />
            Không có lệnh kho depot nào.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-xs divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Mã lệnh</th>
                  <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Hãng tàu</th>
                  <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Loại</th>
                  <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Số lượng</th>
                  <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Trạng thái</th>
                  <th className="px-4 py-2.5 text-left text-slate-500 font-semibold">Hạn</th>
                  <th className="px-1 py-2.5" />
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-50">
                {orders.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedId(o.id === selectedId ? null : o.id)}
                    className={`cursor-pointer hover:bg-slate-50 transition-colors ${selectedId === o.id ? 'bg-blue-50' : ''}`}
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">{o.referenceNumber ?? o.id.slice(0, 8)}</td>
                    <td className="px-4 py-2.5 text-slate-600">{o.shippingLineName ?? o.shippingLineId.slice(0, 8)}</td>
                    <td className="px-4 py-2.5 text-slate-600">{ORDER_TYPE_LABELS[o.orderType] ?? o.orderType}</td>
                    <td className="px-4 py-2.5 text-slate-700 font-semibold">{o.quantity}</td>
                    <td className="px-4 py-2.5"><StatusChip status={o.status} /></td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {o.dueDate ? new Date(o.dueDate).toLocaleDateString('vi-VN') : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-slate-400">
                      <ChevronRight className="w-4 h-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center gap-2 text-xs">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              ← Trước
            </button>
            <span className="text-slate-500">Trang {page}/{totalPages}</span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              Sau →
            </button>
          </div>
        )}
      </div>

      {/* Confirmation modal for activate / cancel */}
      {confirmDepotAction && (
        <ModalOverlay
          aria-labelledby="depot-order-confirm-title"
          pending={action.isPending()}
          onClose={() => { if (!action.isPending()) setConfirmDepotAction(null); }}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="depot-order-confirm-title" className="text-base font-bold text-slate-900 mb-2">
              {confirmDepotAction.type === 'activate' ? 'Kích hoạt lệnh kho depot' : 'Hủy lệnh kho depot'}
            </h3>
            <p className="text-slate-500 mb-6">
              {confirmDepotAction.type === 'activate'
                ? `Xác nhận kích hoạt lệnh ${confirmDepotAction.order.referenceNumber ?? confirmDepotAction.order.id.slice(0, 8)}?`
                : `Xác nhận hủy lệnh ${confirmDepotAction.order.referenceNumber ?? confirmDepotAction.order.id.slice(0, 8)}? Thao tác này không thể hoàn tác.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={action.isPending()}
                onClick={() => setConfirmDepotAction(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={action.isPending()}
                onClick={() => void executeDepotConfirm()}
                className={`px-4 py-2 rounded-lg font-bold text-white disabled:opacity-50 ${
                  confirmDepotAction.type === 'activate'
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {action.isPending() ? 'Đang xử lý...' : confirmDepotAction.type === 'activate' ? 'Xác nhận Kích hoạt' : 'Xác nhận Hủy'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Detail panel */}
      {selected && (
        <div className="w-80 shrink-0 border-l border-slate-200 pl-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">Chi tiết lệnh depot</h3>
            <button onClick={() => setSelectedId(null)} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Mã lệnh</span>
              <span className="font-mono font-semibold">{selected.referenceNumber ?? selected.id.slice(0, 8)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Trạng thái</span>
              <StatusChip status={selected.status} />
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Hãng tàu</span>
              <span>{selected.shippingLineName ?? selected.shippingLineId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Loại lệnh</span>
              <span>{ORDER_TYPE_LABELS[selected.orderType] ?? selected.orderType}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Số lượng</span>
              <span className="font-semibold">{selected.quantity} container</span>
            </div>
            {selected._count !== undefined && (
              <div>
                <div className="flex justify-between text-slate-500 mb-1">
                  <span>Tiến độ</span>
                  <span className="font-semibold">{selected._count.visits}/{selected.quantity}</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-1.5">
                  <div
                    className="bg-blue-500 h-1.5 rounded-full transition-all"
                    style={{ width: `${Math.min(100, selected.quantity > 0 ? (selected._count.visits / selected.quantity) * 100 : 0)}%` }}
                  />
                </div>
              </div>
            )}
            {selected.referenceNumber && (
              <div className="flex justify-between">
                <span className="text-slate-500">Tham chiếu</span>
                <span>{selected.referenceNumber}</span>
              </div>
            )}
            {selected.dueDate && (
              <div className="flex justify-between">
                <span className="text-slate-500">Hạn hoàn thành</span>
                <span>{new Date(selected.dueDate).toLocaleDateString('vi-VN')}</span>
              </div>
            )}
            {selected.notes && (
              <div className="text-slate-500 mt-2 bg-slate-50 rounded-lg p-2">
                {selected.notes}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            {selected.status === 'DRAFT' && can('depot_order.manage') && (
              <button
                onClick={() => handleActivate(selected)}
                disabled={action.isPending()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                Kích hoạt lệnh
              </button>
            )}
            {(selected.status === 'DRAFT' || selected.status === 'ACTIVE') && can('depot_order.manage') && (
              <button
                onClick={() => handleCancel(selected)}
                disabled={action.isPending()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-60 border border-rose-200"
              >
                <XCircle className="w-4 h-4" />
                Hủy lệnh
              </button>
            )}
            {selected.status === 'COMPLETED' && (
              <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-4 h-4" /> Lệnh đã hoàn thành
              </div>
            )}
            {selected.status === 'CANCELLED' && (
              <div className="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">
                <XCircle className="w-4 h-4" /> Lệnh đã bị hủy
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
