import React from 'react';
import { useApp } from '../context/AppContext';
import {
  Truck,
  ArrowUpRight,
  ShieldAlert,
  Radio,
} from 'lucide-react';
import type { NavTabId } from '../navigation-modules';
import { CriticalDataNotice } from './CriticalDataNotice';
import { areSafetyReadsReady } from '../services/visit-safety-data';
import { ResourceContent as DashboardResource } from './CollectionState';
import { canAccessWebTab } from '../services/permissions';
import type { NavigationContext } from '../navigation';
import { WorkflowStageTiles } from './WorkflowStageTiles';
import { TRUCK_VISIT_STATUS_LABELS } from './truck-visits/truck-visits-table';
import { ediAckStatusLabel, ediMessageTypeLabel, ediOutboxStatusLabel } from './edi-status-labels';

interface DashboardViewProps {
  onNavigate: (tab: NavTabId, contextId?: string, context?: NavigationContext) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const {
    containerVisits,
    workQueue,
    yardSlots,
    invoices,
    truckVisits,
    holds,
    visitSafetyStatus = {},
    ediMessages,
    currentUser,
    resourceStatus = {},
    isLoading,
  } = useApp();

  // Metrics
  const inYardContainers = containerVisits.filter((c) => c.state === 'IN_YARD' || c.state === 'UNDER_INSPECTION' || c.state === 'IN_STRIPPING' || c.state === 'STRIPPED' || c.state === 'GATE_PASS_ISSUED');
  const holdsIncomplete = (resourceStatus.containerVisits && resourceStatus.containerVisits !== 'ready') ||
    (isLoading && !containerVisits.length) || !areSafetyReadsReady(containerVisits.map(v => v.id), visitSafetyStatus, 'holds');

  const occupiedSlots = yardSlots.filter((s) => s.occupiedByContainerId).length;
  const totalSlots = yardSlots.length;
  const yardCapacityPercent = totalSlots > 0 ? Math.round((occupiedSlots / totalSlots) * 100) : 0;

  const overdueTasks = workQueue.filter((t) => t.urgency === 'OVERDUE');
  const highTasks = workQueue.filter((t) => t.urgency === 'HIGH');

  // Free days warning: containers in yard with remaining free days <= 2
  const nearFreeDaysEnd = inYardContainers.filter((c) => {
    if (!c.gateInAt || c.state === 'EXITED' || c.freeDays === undefined) return false;
    const daysSince = Math.floor((Date.now() - new Date(c.gateInAt).getTime()) / (24 * 3600 * 1000));
    return c.freeDays - daysSince <= 2;
  });

  // Revenue & Debt
  const totalInvoiced = invoices.reduce((sum, i) => sum + i.totalAmountVnd, 0);
  const totalPaid = invoices.reduce((sum, i) => sum + i.paidAmountVnd, 0);
  const totalOutstanding = totalInvoiced - totalPaid;

  // Handover status

  return (
    <div className="space-y-6">
      {/* Top Banner Alert if any OVERDUE work queue */}
      {overdueTasks.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-wrap gap-3 items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-rose-900">
                {overdueTasks.length} công việc quá hạn
              </h2>
              <p className="text-xs text-rose-700">
                Mở danh sách để ưu tiên xử lý theo thời hạn và mức độ khẩn cấp.
              </p>
            </div>
          </div>
          <button
            hidden={!canAccessWebTab(currentUser, 'work-queue')}
            onClick={() => onNavigate('work-queue')}
            className="px-4 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 transition shadow-xs"
          >
            Xử lý ngay →
          </button>
        </div>
      )}

      <div><h2 className="text-page font-semibold">Tổng quan vận hành</h2><p className="text-body text-slate-500 mt-1">Tình hình bãi và công việc cần xử lý</p></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Container trong bãi', value: String(inYardContainers.length), detail: 'Xem danh sách container', tab: 'containers' as NavTabId, resource: 'containerVisits' as const, count: containerVisits.length },
          { label: 'Công suất bãi', value: `${yardCapacityPercent}%`, detail: `${occupiedSlots} / ${totalSlots} vị trí đang dùng`, tab: 'yard' as NavTabId, resource: 'yardSlots' as const, count: yardSlots.length },
          { label: 'Việc cần xử lý', value: String(workQueue.length), detail: `${overdueTasks.length} quá hạn · ${highTasks.length} ưu tiên cao`, tab: 'work-queue' as NavTabId, resource: 'workQueue' as const, count: workQueue.length },
          { label: 'Khoản phải thu', value: totalOutstanding.toLocaleString('vi-VN') + ' ₫', detail: 'Xem hóa đơn và thanh toán', tab: 'billing' as NavTabId, resource: 'invoices' as const, count: invoices.length },
        ].map(metric => <div key={metric.tab} className="bg-white border border-slate-200 rounded-md p-4">
          <p className="text-body text-slate-500">{metric.label}</p>
          <DashboardResource resource={metric.resource} count={metric.count}><p className="text-2xl font-semibold tabular-nums my-2">{metric.value}</p>
          <p className="text-caption text-slate-500">{metric.detail}</p></DashboardResource>
          {canAccessWebTab(currentUser, metric.tab) ? <button className="mt-3 text-body font-semibold text-blue-700 min-h-11" onClick={() => onNavigate(metric.tab)}>Mở danh sách →</button> : null}
        </div>)}
      </div>

      {canAccessWebTab(currentUser, 'containers') ? (
        <WorkflowStageTiles
          onOpenStage={(stage) => onNavigate('containers', undefined, { stage })}
          onOpenTroubleGate={canAccessWebTab(currentUser, 'trouble-gate') ? () => onNavigate('trouble-gate') : undefined}
        />
      ) : null}
      {/* Main Operations Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Gate & Yard Activity + Free Days Alert */}
        <div className="lg:col-span-2 space-y-6">
          {/* Section: Chuyến xe & Tiếp nhận hôm nay */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-800">Hoạt động cổng và chuyến xe</h2>
                <p className="text-xs text-slate-500">Lịch hẹn xe và tình trạng tiếp nhận</p>
              </div>
              <button
                hidden={!canAccessWebTab(currentUser, 'truck-visits')}
                onClick={() => onNavigate('truck-visits')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center"
              >
                <span>Xem tất cả</span>
                <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
              </button>
            </div>

            <DashboardResource resource="truckVisits" count={truckVisits.length}>
            <div className="space-y-3">
              {truckVisits.map((tv) => (
                <div
                  key={tv.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-100 bg-slate-50/60 hover:bg-white hover:border-slate-300 transition"
                >
                  <div className="flex items-center space-x-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs ${
                      tv.status === 'ARRIVED' ? 'bg-amber-100 text-amber-800' :
                      tv.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                    }`}>
                      <Truck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800 flex items-center space-x-2">
                        <span>{tv.vehiclePlate}</span>
                        <span className="font-normal text-slate-400">·</span>
                        <span className="text-slate-600 font-medium">{tv.driverName}</span>
                      </div>
                      <div className="text-caption text-slate-500">
                        {tv.transporterName} · Cont: <span className="font-mono font-semibold text-slate-700">{tv.containerNumbers.join(', ')}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`status-frame inline-block px-2 py-1 text-caption font-bold rounded-full ${
                      tv.status === 'ARRIVED' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                      tv.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                    }`}>
                      {TRUCK_VISIT_STATUS_LABELS[tv.status] ?? tv.status}
                    </span>
                    {tv.gateLane && <div className="text-caption text-slate-400 mt-1">{tv.gateLane}</div>}
                  </div>
                </div>
              ))}
            </div>
            </DashboardResource>
          </div>

          {/* Section: Cảnh báo Hết hạn Lưu bãi Miễn phí */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-800 flex items-center space-x-2">
                  <span>Cảnh báo thời gian lưu bãi</span>
                  <span className="status-frame px-2 py-1 bg-amber-100 text-amber-800 text-caption font-bold rounded-full">
                    {(resourceStatus.freeDayWarnings ?? (isLoading ? 'loading' : 'ready')) === 'ready' ? `${nearFreeDaysEnd.length} container` : 'Chưa kiểm tra'}
                  </span>
                </h2>
                <p className="text-xs text-slate-500">Container gần hoặc vượt ngưỡng cảnh báo đã cấu hình. Phí thực tế xem tại Dịch vụ & Thanh toán.</p>
              </div>
              <button
                hidden={!canAccessWebTab(currentUser, 'billing')}
                onClick={() => onNavigate('billing')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center"
              >
                <span>Tính phí lưu kho</span>
                <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
              </button>
            </div>

            <DashboardResource resource="freeDayWarnings" count={nearFreeDaysEnd.length}>
            <div className="overflow-x-auto" role="region" aria-label="Cảnh báo thời gian lưu bãi" tabIndex={0}>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="pb-2 font-medium">Số Container</th>
                    <th className="pb-2 font-medium">Chủ hàng</th>
                    <th className="pb-2 font-medium">Vị trí</th>
                    <th className="pb-2 font-medium">Ngày vào cổng</th>
                    <th className="pb-2 font-medium text-right">Tình trạng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {nearFreeDaysEnd.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 font-mono font-bold text-slate-900">{c.containerNumber}</td>
                      <td className="py-3 text-slate-700">{c.consigneeName}</td>
                      <td className="py-3 font-mono text-blue-600 font-semibold">{c.currentLocation || 'Chưa xếp'}</td>
                      <td className="py-3 text-slate-500">
                        {c.gateInAt ? new Date(c.gateInAt).toLocaleDateString('vi-VN') : '—'}
                      </td>
                      <td className="py-3 text-right">
                        <span className="status-frame px-2 py-1 text-caption font-bold rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          Sắp tính phí lưu bãi
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </DashboardResource>
          </div>
        </div>

        {/* Right Col: Operational Holds & EDI Monitor */}
        <div className="space-y-6">
          {/* Active Operational Holds Card */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-800 flex items-center space-x-2">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                <span>Lệnh giữ container</span>
              </h2>
              <span className={`status-frame px-2 py-1 text-caption font-bold rounded-full ${
                holdsIncomplete || holds.filter(h => h.status === 'ACTIVE').length > 0
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}>
                {holdsIncomplete ? 'Chưa kiểm tra đủ' : `${holds.filter(h => h.status === 'ACTIVE').length} đang khóa`}
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              Các chốt chặn kiểm soát pháp lý, hải quan, cước hãng tàu và hư hỏng trước khi cho phép ra cổng.
            </p>
            <CriticalDataNotice kind="holds" />

            <div className="space-y-2">
              {holds.slice(0, 3).map((hold) => (
                <div
                  key={hold.id}
                  className="p-3 rounded-lg border border-slate-100 bg-slate-50 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-slate-800">
                        {containerVisits.find((v) => v.id === hold.containerVisitId)?.containerNumber || '—'}
                      </span>
                      <span className="px-2 py-1 text-caption font-bold rounded bg-slate-200 text-slate-700">
                        {hold.holdType}
                      </span>
                    </div>
                    <div className="text-caption text-slate-500 mt-1 line-clamp-1">{hold.reason}</div>
                  </div>
                  <span className={`status-frame px-2 py-1 text-caption font-bold rounded-full shrink-0 ${
                    hold.status === 'ACTIVE'
                      ? 'bg-rose-100 text-rose-700 border border-rose-200'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {hold.status === 'ACTIVE' ? 'Đang giữ' : 'Đã gỡ'}
                  </span>
                </div>
              ))}
            </div>

            <button
              hidden={!canAccessWebTab(currentUser, 'gate-pass')}
              onClick={() => onNavigate('gate-pass')}
              className="w-full mt-3 py-2 text-center text-xs font-semibold text-blue-600 hover:text-blue-800 transition"
            >
              Kiểm tra điều kiện xuất cổng →
            </button>
          </div>

          {/* EDI Operations Outbox Snapshot */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-800 flex items-center space-x-2">
                <Radio className="w-4 h-4 text-blue-600" />
                <span>EDI / CODECO</span>
              </h2>
              <span className="text-caption text-slate-400">Hãng tàu</span>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              Thông điệp gửi tự động cho hãng tàu khi xe vào cổng và ra cổng thành công.
            </p>

            <DashboardResource resource="ediMessages" count={ediMessages.length}>
            <div className="space-y-2">
              {ediMessages.map((edi) => (
                <div
                  key={edi.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-100 bg-slate-50 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-800 font-mono">{edi.containerNumber}</div>
                    <div className="text-caption text-slate-500">
                      {ediMessageTypeLabel(edi.messageType)} · Hãng: {edi.shippingLine}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`status-frame px-2 py-1 text-caption font-bold rounded-full ${edi.status === 'SENT' ? 'bg-emerald-100 text-emerald-800' : edi.status === 'FAILED' || edi.status === 'DEAD' ? 'bg-rose-100 text-rose-800' : 'bg-slate-200 text-slate-800'}`}>
                      {ediOutboxStatusLabel(edi.status)}
                    </span>
                    {edi.ackStatus && <div className="text-caption text-slate-600 mt-1">Phản hồi: {ediAckStatusLabel(edi.ackStatus)}</div>}
                    <div className="text-caption font-mono text-slate-400 mt-1">{edi.ackReference}</div>
                  </div>
                </div>
              ))}
            </div>
            </DashboardResource>

            <button
              hidden={!canAccessWebTab(currentUser, 'edi')}
              onClick={() => onNavigate('edi')}
              className="w-full mt-3 py-2 text-center text-xs font-semibold text-blue-600 hover:text-blue-800 transition"
            >
              Xem toàn bộ điện tín EDI →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
