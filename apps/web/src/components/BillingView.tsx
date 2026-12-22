import { useViewQueryState } from '../context/useViewQueryState';
import { pendingPayment } from '../services/api/retryable-command';
import { ModalOverlay } from './ModalOverlay';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ServiceOrder, ServiceOrderItem, Invoice, TariffRule } from '../types';
import { Receipt, Plus, CheckCircle2, XCircle } from 'lucide-react';
import type { NavTabId } from '../navigation-modules';

import { useCommandAction, CommandNotice } from './useCommandAction';
import { vietnamDateInput } from '../lib/time';
import { CollectionState, ConfirmedResourceValue, ResourceContent } from './CollectionState';
import { isValidPaymentAmount, PAYMENT_AMOUNT_ERROR } from '../services/payment-amount';
import { billingExtrasService, type ProformaResult } from '../services/api/billing-extras.service';
import { billingUnitLabel, invoiceStatusLabel, serviceOrderStatusLabel, tariffStatusLabel } from './billing-labels';

interface BillingViewProps {
  onNavigate: (tab: NavTabId, contextId?: string) => void;
  targetVisitId?: string;
}

export const BillingView: React.FC<BillingViewProps> = ({ targetVisitId }) => {
  const {
    currentUser,
    containerVisits,
    serviceOrders,
    invoices,
    payments,
    tariffRules,
    serviceTypes = [],
    resourceStatus = {},
    createServiceOrder,
    recordPayment,
    tariffs,
    createTariff,
    addTariffRule,
    activateTariff,
    retireTariff,
    confirmServiceOrder,
    cancelServiceOrder,
    issueInvoice,
    refreshData,
  } = useApp();

  const action = useCommandAction();
  const can = (permission: string) =>
    currentUser.permissionCodes?.some((code) => code === '*' || code === permission) ?? false;
  const [activeTabValue, setActiveTab] = useViewQueryState('billing', 'section', 'INVOICES');
  const activeTab =
    activeTabValue === 'INVOICES' || activeTabValue === 'ORDERS' || activeTabValue === 'TARIFFS'
      ? activeTabValue
      : 'INVOICES';
  const [showCreateSoModal, setShowCreateSoModal] = useState(false);
  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  // New SO Form state
  const [selectedVisitId, setSelectedVisitId] = useState<string>(
    targetVisitId || containerVisits[0]?.id || '',
  );
  const { previewServiceOrder } = useApp();
  const [preview, setPreview] = useState<{
    items: Omit<ServiceOrderItem, 'id'>[];
    totalAmountVnd: number;
  } | null>(null);
  const [previewError, setPreviewError] = useState('');
  useEffect(() => {
    let current = true;
    setPreview(null);
    setPreviewError('');
    if (!showCreateSoModal || !selectedVisitId) return;
    previewServiceOrder(selectedVisitId)
      .then((value) => {
        if (current) setPreview(value);
      })
      .catch((error) => {
        if (current)
          setPreviewError(error instanceof Error ? error.message : 'Không tính được phí.');
      });
    return () => {
      current = false;
    };
  }, [showCreateSoModal, selectedVisitId, previewServiceOrder]);

  // Payment Form state
  const [payAmount, setPayAmount] = useState<number | ''>(0);
  const [payMethod, setPayMethod] = useState<'CHUYEN_KHOAN' | 'TIEN_MAT'>('CHUYEN_KHOAN');
  const paymentPending = useRef(false);
  const [isPaying, setIsPaying] = useState(false);
  const [paymentError, setPaymentError] = useState('');

  // Tariff management form state
  // Cancel SO modal state
  const [cancelSoTarget, setCancelSoTarget] = useState<ServiceOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState('');

  // Issue Invoice modal state
  const [issueInvoiceTarget, setIssueInvoiceTarget] = useState<ServiceOrder | null>(null);
  const [invoiceDays, setInvoiceDays] = useState<number | ''>(7);
  const [invoiceDaysError, setInvoiceDaysError] = useState('');

  // Void Invoice modal state
  const [voidInvoiceTarget, setVoidInvoiceTarget] = useState<Invoice | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidReasonError, setVoidReasonError] = useState('');
  const [isVoiding, setIsVoiding] = useState(false);

  // Proforma state
  const [proformaResult, setProformaResult] = useState<ProformaResult | null>(null);
  const [proformaVisitId, setProformaVisitId] = useState<string | null>(null);
  const [proformaLoading, setProformaLoading] = useState(false);
  const [proformaError, setProformaError] = useState('');

  const [showTariffModal, setShowTariffModal] = useState(false);
  const [tariffName, setTariffName] = useState('Biểu giá mới');
  const [tariffFrom, setTariffFrom] = useState(vietnamDateInput());
  const [tariffTo, setTariffTo] = useState('');
  const [showRuleModal, setShowRuleModal] = useState<{ tariffId: string } | null>(null);
  const [ruleForm, setRuleForm] = useState<Omit<TariffRule, 'id'>>({
    serviceType: '',
    serviceName: '',
    unit: '',
    unitPriceVnd: 200000,
  });

  const totalInvoiced = invoices.reduce((acc, i) => acc + i.totalAmountVnd, 0);
  const totalPaid = invoices.reduce((acc, i) => acc + i.paidAmountVnd, 0);
  const totalDebt = totalInvoiced - totalPaid;

  const handleCreateSo = async (e: React.FormEvent) => {
    e.preventDefault();
    const visit = containerVisits.find((c) => c.id === selectedVisitId);
    if (!visit || !can('billing.manage') || action.isPending()) return;

    if (!preview || previewError) return;
    const result = await action.run(() => createServiceOrder(visit.id));
    if (result?.success) setShowCreateSoModal(false);
  };

  const recoveringPayment = !!selectedInvoice && !!pendingPayment(currentUser.id, selectedInvoice.id);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || !can('billing.manage') || paymentPending.current) return;
    if (!isValidPaymentAmount(payAmount)) {
      setPaymentError(PAYMENT_AMOUNT_ERROR);
      return;
    }
    paymentPending.current = true;
    setIsPaying(true);
    setPaymentError('');
    try {
      const result = await recordPayment(selectedInvoice.id, payAmount, payMethod);
      if (!result.success) {
        setPaymentError(result.message);
        return;
      }
      action.show(result);
      setShowPayModal(false);
      setSelectedInvoice(null);
    } catch (error) {
      setPaymentError(
        error instanceof Error
          ? error.message
          : 'Kh\u00f4ng th\u1ec3 ghi nh\u1eadn thanh to\u00e1n. Vui l\u00f2ng th\u1eed l\u1ea1i.',
      );
    } finally {
      paymentPending.current = false;
      setIsPaying(false);
    }
  };

  const closePaymentModal = () => {
    if (!paymentPending.current) setShowPayModal(false);
  };

  const openCancelSoModal = (so: ServiceOrder) => {
    action.clear();
    setCancelReason('');
    setCancelReasonError('');
    setCancelSoTarget(so);
  };

  const closeCancelSoModal = () => {
    if (!action.isPending()) {
      setCancelSoTarget(null);
      setCancelReason('');
      setCancelReasonError('');
    }
  };

  const handleCancelSo = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setCancelReasonError('Vui lòng nhập lý do hủy.');
      return;
    }
    if (trimmed.length > 500) {
      setCancelReasonError('Lý do hủy không được vượt quá 500 ký tự.');
      return;
    }
    if (!cancelSoTarget || !can('billing.manage') || action.isPending()) return;
    const result = await action.run(() => cancelServiceOrder(cancelSoTarget.id, trimmed));
    if (result?.success) {
      setCancelSoTarget(null);
      setCancelReason('');
      setCancelReasonError('');
    }
  };

  const openIssueInvoiceModal = (so: ServiceOrder) => {
    action.clear();
    setInvoiceDays(7);
    setInvoiceDaysError('');
    setIssueInvoiceTarget(so);
  };

  const closeIssueInvoiceModal = () => {
    if (!action.isPending()) {
      setIssueInvoiceTarget(null);
      setInvoiceDays(7);
      setInvoiceDaysError('');
    }
  };

  const handleIssueInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const days = Number(invoiceDays);
    if (!invoiceDays || !Number.isInteger(days) || days < 1) {
      setInvoiceDaysError('Số ngày phải là số nguyên tối thiểu 1.');
      return;
    }
    if (!issueInvoiceTarget || !can('billing.manage') || action.isPending()) return;
    const due = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const result = await action.run(() => issueInvoice(issueInvoiceTarget.id, due));
    if (result?.success) {
      setIssueInvoiceTarget(null);
      setInvoiceDays(7);
      setInvoiceDaysError('');
    }
  };

  const openVoidModal = (inv: Invoice) => {
    setVoidReason('');
    setVoidReasonError('');
    setVoidInvoiceTarget(inv);
  };

  const closeVoidModal = () => {
    if (!isVoiding) {
      setVoidInvoiceTarget(null);
      setVoidReason('');
      setVoidReasonError('');
    }
  };

  const handleVoidInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidInvoiceTarget || isVoiding) return;
    if (voidReason.trim().length < 3) {
      setVoidReasonError('Lý do hủy phải có ít nhất 3 ký tự.');
      return;
    }
    setIsVoiding(true);
    try {
      await billingExtrasService.voidInvoice(voidInvoiceTarget.id, { reason: voidReason.trim() });
      setVoidInvoiceTarget(null);
      setVoidReason('');
      setVoidReasonError('');
      // Immediately refresh invoices so the VOID status is reflected
      void refreshData();
    } catch {
      setVoidReasonError('Không hủy được hóa đơn. Vui lòng thử lại.');
    } finally {
      setIsVoiding(false);
    }
  };

  const handleShowProforma = async (containerVisitId: string) => {
    if (proformaVisitId === containerVisitId) {
      setProformaVisitId(null);
      setProformaResult(null);
      return;
    }
    setProformaVisitId(containerVisitId);
    setProformaLoading(true);
    setProformaError('');
    setProformaResult(null);
    try {
      const result = await billingExtrasService.getProforma(containerVisitId);
      setProformaResult(result);
    } catch {
      setProformaError('Không tính được phí dự kiến.');
    } finally {
      setProformaLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="page-heading flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
            <Receipt className="w-5 h-5 text-blue-600" />
            <span>Dịch vụ và thanh toán</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Tính toán biểu phí lưu bãi, tiếp nhận, rút ruột (Stripping), kiểm định và xuất hóa đơn
            đối soát
          </p>
        </div>

        {can('billing.manage') && (
          <button
            onClick={() => {
              action.clear();
              setShowCreateSoModal(true);
            }}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg transition shadow-xs flex items-center space-x-2"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo đơn dịch vụ</span>
          </button>
        )}
      </div>

      {!showCreateSoModal && !showPayModal && !showTariffModal && !showRuleModal && !cancelSoTarget && !issueInvoiceTarget && (
        <CommandNotice notice={action.notice} />
      )}
      {/* Financial Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-slate-500 font-semibold uppercase tracking-wider">
            Tổng phí đã xuất Hóa đơn
          </span>
          <ResourceContent resource="invoices" count={invoices.length}>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {totalInvoiced.toLocaleString()}₫
          </div>
          <div className="text-slate-400 mt-1">{invoices.length} hóa đơn phát hành</div>
          </ResourceContent>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-slate-500 font-semibold uppercase tracking-wider">
            Đã thu thực tế
          </span>
          <ResourceContent resource="invoices" count={invoices.length}>
          <div className="text-xl font-bold text-emerald-700 mt-1">
            {totalPaid.toLocaleString()}₫
          </div>
          <ResourceContent resource="payments" count={payments.length}><div className="text-slate-400 mt-1">{payments.length} lượt giao dịch đã ghi nhận</div></ResourceContent>
          </ResourceContent>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-slate-500 font-semibold uppercase tracking-wider">
            Công nợ chưa thu
          </span>
          <ResourceContent resource="invoices" count={invoices.length}>
          <div className="text-xl font-bold text-rose-700 mt-1">{totalDebt.toLocaleString()}₫</div>
          <div className="text-slate-400 mt-1">Ảnh hưởng trực tiếp đến điều kiện cấp Gate Pass</div>
          </ResourceContent>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 text-xs font-bold [&>button]:whitespace-nowrap">
        <button
          aria-pressed={activeTab === 'INVOICES'}
          onClick={() => setActiveTab('INVOICES')}
          className={`pb-3 px-3 border-b-2 transition ${
            activeTab === 'INVOICES'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Hóa đơn phát hành (<ConfirmedResourceValue resource="invoices">{invoices.length}</ConfirmedResourceValue>)
        </button>
        <button
          aria-pressed={activeTab === 'ORDERS'}
          onClick={() => setActiveTab('ORDERS')}
          className={`pb-3 px-3 border-b-2 transition ${
            activeTab === 'ORDERS'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Đơn dịch vụ (Service Orders) (<ConfirmedResourceValue resource="serviceOrders">{serviceOrders.length}</ConfirmedResourceValue>)
        </button>
        <button
          aria-pressed={activeTab === 'TARIFFS'}
          onClick={() => setActiveTab('TARIFFS')}
          className={`pb-3 px-3 border-b-2 transition ${
            activeTab === 'TARIFFS'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Biểu phí dịch vụ (Tariffs) (<ConfirmedResourceValue resource="tariffs">{tariffRules.length}</ConfirmedResourceValue>)
        </button>
      </div>

      {/* TAB 1: INVOICES */}
      {activeTab === 'INVOICES' && (
        <ResourceContent resource="invoices" count={invoices.length}>
        {/* ExportButton removed: no GET /billing/invoices/export backend route exists yet */}
        <div role="region" aria-label="Bảng hóa đơn, cuộn ngang để xem các cột" tabIndex={0} className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Số Hóa đơn</th>
                <th className="py-3 px-4">Container</th>
                <th className="py-3 px-4">Chủ hàng (Consignee)</th>
                <th className="py-3 px-4">Ngày xuất</th>
                <th className="py-3 px-4">Hạn TT</th>
                <th className="py-3 px-4 text-right">Tổng tiền</th>
                <th className="py-3 px-4 text-right">Đã thanh toán</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => {
                const remaining = inv.totalAmountVnd - inv.paidAmountVnd;
                const pending = pendingPayment(currentUser.id, inv.id);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-blue-700">{inv.invoiceNo}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                      {inv.containerNumber}
                    </td>
                    <td className="py-3 px-4 text-slate-800">{inv.consigneeName}</td>
                    <td className="py-3 px-4 text-slate-500">
                      {new Date(inv.issuedAt).toLocaleDateString('vi-VN')}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {new Date(inv.dueAt).toLocaleDateString('vi-VN')}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 text-right tabular-nums">
                      {inv.totalAmountVnd.toLocaleString()}₫
                    </td>
                    <td className="py-3 px-4 font-bold text-emerald-700 text-right tabular-nums">
                      {inv.paidAmountVnd.toLocaleString()}₫
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`status-frame px-2 py-1 rounded-full text-caption font-bold ${
                          inv.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : inv.status === 'PARTIALLY_PAID'
                              ? 'bg-yellow-100 text-yellow-800'
                              : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {invoiceStatusLabel(inv.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1 flex-wrap">
                      {(remaining > 0 || pending) && can('billing.manage') ? (
                        <button
                          disabled={isPaying}
                          onClick={() => {
                            if (paymentPending.current) return;
                            setSelectedInvoice(inv);
                            setPayAmount(pending?.amount ?? remaining);
                            if (pending) setPayMethod(pending.method === 'CASH' ? 'TIEN_MAT' : 'CHUYEN_KHOAN');
                            setPaymentError(pending ? 'Khoản thu này đang chờ xác nhận. Gửi lại để lấy kết quả với cùng mã giao dịch.' : '');
                            setShowPayModal(true);
                          }}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded shadow-xs"
                        >
                          {pending ? 'Kiểm tra khoản thu' : 'Ghi nhận Thanh toán'}
                        </button>
                      ) : (
                        <span className="text-emerald-600 font-semibold flex items-center justify-end">
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" />{' '}
                          {remaining > 0 ? 'Chỉ xem' : 'Đã trả đủ'}
                        </span>
                      )}
                      {inv.status === 'UNPAID' && inv.paidAmountVnd === 0 && can('billing.manage') && (
                        <button
                          onClick={() => openVoidModal(inv)}
                          className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded border border-rose-200 flex items-center gap-1"
                          title="Hủy hóa đơn"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Hủy HĐ
                        </button>
                      )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </ResourceContent>
      )}

      {/* TAB 2: SERVICE ORDERS */}
      {activeTab === 'ORDERS' && (
        <ResourceContent resource="serviceOrders" count={serviceOrders.length}>
        <div className="space-y-4">
          {serviceOrders.map((so) => (
            <div
              key={so.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs text-xs space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center space-x-3">
                  <span className="font-mono font-bold text-sm text-slate-900">{so.orderCode}</span>
                  <span className="px-2 py-1 bg-blue-50 text-blue-800 font-mono font-semibold rounded">
                    {so.containerNumber}
                  </span>
                  <span className="text-slate-600">{so.consigneeName}</span>
                  <span
                    className={`status-frame px-2 py-1 rounded-full text-caption font-bold ${
                      so.status === 'INVOICED' || so.status === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : so.status === 'CONFIRMED'
                          ? 'bg-blue-100 text-blue-800'
                          : so.status === 'CANCELLED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {serviceOrderStatusLabel(so.status)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="font-bold text-sm text-slate-900">
                    Tổng:{' '}
                    <span className="text-blue-600">{so.totalAmountVnd.toLocaleString()}₫</span>
                  </div>
                  {so.status === 'DRAFT' && can('billing.manage') && (
                    <div className="flex items-center gap-2">
                      <button
                        disabled={action.pending}
                        onClick={() => void action.run(() => confirmServiceOrder(so.id))}
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-bold"
                      >
                        Xác nhận
                      </button>
                      <button
                        disabled={action.pending}
                        onClick={() => openCancelSoModal(so)}
                        className="px-3 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-md font-bold border border-rose-200"
                      >
                        Hủy
                      </button>
                    </div>
                  )}
                  {so.status === 'CONFIRMED' && can('billing.manage') && (
                    <button
                      disabled={action.pending}
                      onClick={() => openIssueInvoiceModal(so)}
                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md font-bold"
                    >
                      Phát hành Hóa đơn
                    </button>
                  )}
                </div>
              </div>

              <div role="region" aria-label="Chi tiết dịch vụ, cuộn ngang để xem các cột" tabIndex={0} className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-slate-400 font-medium">
                      <th className="pb-1">Tên dịch vụ</th>
                      <th className="pb-1">Số lượng</th>
                      <th className="pb-1">Đơn vị</th>
                      <th className="pb-1 text-right">Đơn giá</th>
                      <th className="pb-1 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {so.items.map((item) => (
                      <tr key={item.id} className="text-slate-700">
                        <td className="py-2 font-medium">{item.serviceName}</td>
                        <td className="py-2">{item.quantity}</td>
                        <td className="py-2">{billingUnitLabel(item.unit)}</td>
                        <td className="py-2 text-right tabular-nums">{item.unitPriceVnd.toLocaleString()}₫</td>
                        <td className="py-2 font-bold text-right">
                          {item.amountVnd.toLocaleString()}₫
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
        </ResourceContent>
      )}

      {/* TAB 3: TARIFFS */}
      {activeTab === 'TARIFFS' && (
        <ResourceContent resource="tariffs" count={tariffs.length}>
        <div className="space-y-4">
          <div className="flex justify-end">
            {can('tariff.manage') && (
              <button
                onClick={() => {
                  action.clear();
                  setShowTariffModal(true);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg flex items-center gap-2"
              >
                <Plus className="w-4 h-4" /> Tạo Bảng giá (Tariff)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tariffs.map((t) => (
              <div key={t.id} className="bg-white rounded-xl border border-slate-200 p-4 text-xs">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <div className="font-bold text-slate-800">{t.name}</div>
                    <div className="text-slate-500">
                      Hiệu lực: {t.effectiveFrom} {t.effectiveTo ? `→ ${t.effectiveTo}` : ''}
                    </div>
                  </div>
                  <span
                    className={`status-frame px-2 py-1 rounded-full text-caption font-bold ${
                      t.status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800'
                        : t.status === 'RETIRED'
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {tariffStatusLabel(t.status)}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  {can('tariff.manage') && (
                    <button
                      onClick={() => setShowRuleModal({ tariffId: t.id })}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-bold"
                    >
                      + Quy tắc giá
                    </button>
                  )}
                  {t.status === 'DRAFT' && can('tariff.manage') && (
                    <button
                      disabled={action.pending}
                      onClick={() => void action.run(() => activateTariff(t.id))}
                      className="px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-md font-bold border border-emerald-200"
                    >
                      Kích hoạt
                    </button>
                  )}
                  {t.status === 'ACTIVE' && can('tariff.manage') && (
                    <button
                      disabled={action.pending}
                      onClick={() => {
                        if (window.confirm(`Ngừng sử dụng bảng giá ${t.name}?`))
                          void action.run(() => retireTariff(t.id));
                      }}
                      className="px-3 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-md font-bold border border-rose-200"
                    >
                      Ngừng sử dụng
                    </button>
                  )}
                  <span className="text-slate-400 ml-auto">{t.ruleIds.length} quy tắc</span>
                </div>
              </div>
            ))}
          </div>

          <div role="region" aria-label="Bảng biểu phí, cuộn ngang để xem các cột" tabIndex={0} className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-4">Mã dịch vụ</th>
                  <th className="py-3 px-4">Tên dịch vụ</th>
                  <th className="py-3 px-4">Áp dụng Container</th>
                  <th className="py-3 px-4">Đơn vị tính</th>
                  <th className="py-3 px-4 text-right">Đơn giá quy định</th>
                  <th className="py-3 px-4">Ngày miễn phí (Free days)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tariffRules.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-slate-800">
                      {tr.serviceType}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{tr.serviceName}</td>
                    <td className="py-3 px-4 font-semibold text-blue-700">
                      {tr.containerType || 'Mọi loại'} · {tr.containerSize || 'Mọi kích thước'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{billingUnitLabel(tr.unit)}</td>
                    <td className="py-3 px-4 font-bold text-emerald-700 text-right tabular-nums">
                      {tr.unitPriceVnd.toLocaleString()}₫
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {tr.freeDays ? `${tr.freeDays} ngày` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </ResourceContent>
      )}

      {/* Create Tariff Modal */}
      {showTariffModal && (
        <ModalOverlay
          aria-labelledby="billing-dialog-1-title"
          pending={action.pending}
          onClose={() => {
            if (!action.isPending()) setShowTariffModal(false);
          }}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="billing-dialog-1-title" className="text-base font-bold text-slate-900 mb-4">
              Tạo Bảng giá mới
            </h3>
            <CommandNotice notice={action.notice} />
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="billing-tariff-name"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Tên bảng giá*
                </label>
                <input
                  id="billing-tariff-name"
                  value={tariffName}
                  onChange={(e) => setTariffName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="billing-tariff-from"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Hiệu lực từ*
                  </label>
                  <input
                    id="billing-tariff-from"
                    type="date"
                    value={tariffFrom}
                    onChange={(e) => setTariffFrom(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="billing-tariff-to"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Hiệu lực đến
                  </label>
                  <input
                    id="billing-tariff-to"
                    type="date"
                    value={tariffTo}
                    onChange={(e) => setTariffTo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end space-x-2 pt-4 mt-2 border-t border-slate-200">
              <button
                disabled={action.pending}
                onClick={() => setShowTariffModal(false)}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg font-medium"
              >
                Hủy
              </button>
              <button
                disabled={action.pending}
                onClick={async () => {
                  const result = await action.run(() =>
                    createTariff(tariffName, tariffFrom, tariffTo || undefined),
                  );
                  if (result?.success) setShowTariffModal(false);
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700"
              >
                Tạo
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Add Tariff Rule Modal */}
      {showRuleModal && (
        <ModalOverlay
          aria-labelledby="billing-dialog-2-title"
          pending={action.pending}
          onClose={() => {
            if (!action.isPending()) setShowRuleModal(null);
          }}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="billing-dialog-2-title" className="text-base font-bold text-slate-900 mb-4">
              Thêm Quy tắc giá
            </h3>
            <CommandNotice notice={action.notice} />
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="billing-rule-form-service-type"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Mã loại dịch vụ*
                </label>
                <select
                  id="billing-rule-form-service-type"
                  value={ruleForm.serviceType}
                  required
                  onChange={(e) => {
                    const service = serviceTypes.find(row => row.code === e.target.value);
                    setRuleForm({ ...ruleForm, serviceType: service?.code ?? '', serviceName: service?.name ?? '', unit: service?.unit ?? '' });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Chọn loại dịch vụ</option>
                  {serviceTypes.map(service => <option key={service.id} value={service.code}>{service.code} — {service.name} ({billingUnitLabel(service.unit)})</option>)}
                </select>
                <CollectionState resource="serviceTypes" count={serviceTypes.length} />
              </div>
              <p className="text-slate-500">
                Tên dịch vụ và đơn vị tính lấy từ danh mục. Quy tắc này áp dụng mọi kích thước và
                loại container.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="billing-rule-form-unit-price-vnd"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Đơn giá (VNĐ)
                  </label>
                  <input
                    id="billing-rule-form-unit-price-vnd"
                    type="number"
                    value={ruleForm.unitPriceVnd}
                    onChange={(e) =>
                      setRuleForm({ ...ruleForm, unitPriceVnd: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end space-x-2 pt-4 mt-2 border-t border-slate-200">
              <button
                disabled={action.pending}
                onClick={() => setShowRuleModal(null)}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg font-medium"
              >
                Hủy
              </button>
              <button
                disabled={action.pending || !serviceTypes.some(service => service.code === ruleForm.serviceType) || (resourceStatus.serviceTypes !== undefined && resourceStatus.serviceTypes !== 'ready')}
                onClick={async () => {
                  if (!can('tariff.manage') || !serviceTypes.some(service => service.code === ruleForm.serviceType)) return;
                  const result = await action.run(() =>
                    addTariffRule(showRuleModal.tariffId, ruleForm),
                  );
                  if (result?.success) setShowRuleModal(null);
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700"
              >
                Lưu
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* Create SO Modal */}
      {showCreateSoModal && (
        <ModalOverlay
          aria-labelledby="billing-dialog-3-title"
          pending={action.pending}
          onClose={() => {
            if (!action.isPending()) setShowCreateSoModal(false);
          }}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="billing-dialog-3-title" className="text-base font-bold text-slate-900 mb-4">
              Tạo đơn dịch vụ mới
            </h3>
            <CommandNotice notice={action.notice} />
            <form onSubmit={handleCreateSo} className="space-y-4">
              <div>
                <label
                  htmlFor="billing-selected-visit-id"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Chọn Container*
                </label>
                <select
                  id="billing-selected-visit-id"
                  value={selectedVisitId}
                  onChange={(e) => setSelectedVisitId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold bg-white"
                >
                  {containerVisits.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.containerNumber} — {c.consigneeName} ({c.containerType})
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-slate-500">
                Phí được backend tính theo tác nghiệp thực tế và biểu giá đang hiệu lực.
              </p>
              {previewError ? (
                <p role="alert" className="text-rose-700">
                  {previewError}
                </p>
              ) : preview ? (
                <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                  {preview.items.map((item, index) => (
                    <div key={index} className="flex flex-wrap justify-between gap-2">
                      <span>
                        {item.serviceName} · {item.quantity} {billingUnitLabel(item.unit)}
                      </span>
                      <strong>{item.amountVnd.toLocaleString()} ₫</strong>
                    </div>
                  ))}
                  <div className="border-t pt-2 font-bold">
                    Tổng dự kiến: {preview.totalAmountVnd.toLocaleString()} ₫
                  </div>
                </div>
              ) : (
                <p role="status">Đang tính phí từ backend…</p>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={action.pending}
                  onClick={() => setShowCreateSoModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    action.pending || !preview || !!previewError || preview.items.length === 0
                  }
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700"
                >
                  Tạo đơn dịch vụ nháp
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {/* Cancel Service Order Modal */}
      {cancelSoTarget && (
        <ModalOverlay
          aria-labelledby="billing-dialog-cancel-so-title"
          pending={action.pending}
          onClose={closeCancelSoModal}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="billing-dialog-cancel-so-title" className="text-base font-bold text-slate-900 mb-2">
              Hủy Đơn dịch vụ
            </h3>
            <p className="text-slate-500 mb-4">
              Đơn dịch vụ <strong>{cancelSoTarget.orderCode}</strong> ({cancelSoTarget.containerNumber})
            </p>
            <CommandNotice notice={action.notice} />
            <form onSubmit={handleCancelSo} className="space-y-4">
              <div>
                <label
                  htmlFor="billing-cancel-so-reason"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Lý do hủy*
                </label>
                <textarea
                  id="billing-cancel-so-reason"
                  value={cancelReason}
                  onChange={(e) => {
                    setCancelReason(e.target.value);
                    if (cancelReasonError) setCancelReasonError('');
                  }}
                  disabled={action.pending}
                  maxLength={500}
                  rows={3}
                  required
                  aria-invalid={Boolean(cancelReasonError)}
                  aria-describedby={cancelReasonError ? 'billing-cancel-so-error' : undefined}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg resize-none"
                />
                {cancelReasonError && (
                  <p id="billing-cancel-so-error" role="alert" className="text-rose-700 mt-1">
                    {cancelReasonError}
                  </p>
                )}
              </div>
              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={action.pending}
                  onClick={closeCancelSoModal}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={action.pending}
                  className="px-4 py-2 bg-rose-600 text-white rounded-lg font-bold hover:bg-rose-700 disabled:opacity-50 disabled:cursor-wait"
                >
                  {action.pending ? 'Đang hủy...' : 'Xác nhận Hủy'}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {/* Issue Invoice Modal */}
      {issueInvoiceTarget && (
        <ModalOverlay
          aria-labelledby="billing-dialog-issue-invoice-title"
          pending={action.pending}
          onClose={closeIssueInvoiceModal}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="billing-dialog-issue-invoice-title" className="text-base font-bold text-slate-900 mb-2">
              Phát hành Hóa đơn
            </h3>
            <p className="text-slate-500 mb-4">
              Đơn dịch vụ <strong>{issueInvoiceTarget.orderCode}</strong> ({issueInvoiceTarget.containerNumber})
            </p>
            <CommandNotice notice={action.notice} />
            <form onSubmit={handleIssueInvoice} className="space-y-4">
              <div>
                <label
                  htmlFor="billing-issue-invoice-days"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Hạn thanh toán (số ngày kể từ hôm nay)*
                </label>
                <input
                  id="billing-issue-invoice-days"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={invoiceDays}
                  disabled={action.pending}
                  aria-invalid={Boolean(invoiceDaysError)}
                  aria-describedby={invoiceDaysError ? 'billing-issue-invoice-error' : undefined}
                  onChange={(e) => {
                    setInvoiceDays(e.target.value === '' ? '' : Number(e.target.value));
                    if (invoiceDaysError) setInvoiceDaysError('');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
                />
                {invoiceDaysError && (
                  <p id="billing-issue-invoice-error" role="alert" className="text-rose-700 mt-1">
                    {invoiceDaysError}
                  </p>
                )}
              </div>
              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={action.pending}
                  onClick={closeIssueInvoiceModal}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={action.pending}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-wait"
                >
                  {action.pending ? 'Đang phát hành...' : 'Xác nhận Phát hành'}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {/* Void Invoice Modal */}
      {voidInvoiceTarget && (
        <ModalOverlay
          aria-labelledby="billing-dialog-void-invoice-title"
          pending={isVoiding}
          onClose={closeVoidModal}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="billing-dialog-void-invoice-title" className="text-base font-bold text-slate-900 mb-2">
              Hủy Hóa đơn
            </h3>
            <p className="text-slate-500 mb-4">
              Hóa đơn <strong>{voidInvoiceTarget.invoiceNo}</strong> ({voidInvoiceTarget.containerNumber}).
              Thao tác này không thể hoàn tác.
            </p>
            <form onSubmit={handleVoidInvoice} className="space-y-4">
              <div>
                <label
                  htmlFor="billing-void-invoice-reason"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Lý do hủy*
                </label>
                <textarea
                  id="billing-void-invoice-reason"
                  value={voidReason}
                  onChange={(e) => {
                    setVoidReason(e.target.value);
                    if (voidReasonError) setVoidReasonError('');
                  }}
                  disabled={isVoiding}
                  maxLength={500}
                  rows={3}
                  required
                  aria-invalid={Boolean(voidReasonError)}
                  aria-describedby={voidReasonError ? 'billing-void-invoice-error' : undefined}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg resize-none"
                />
                {voidReasonError && (
                  <p id="billing-void-invoice-error" role="alert" className="text-rose-700 mt-1">
                    {voidReasonError}
                  </p>
                )}
              </div>
              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={isVoiding}
                  onClick={closeVoidModal}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isVoiding}
                  className="px-4 py-2 bg-rose-600 text-white rounded-lg font-bold hover:bg-rose-700 disabled:opacity-50 disabled:cursor-wait"
                >
                  {isVoiding ? 'Đang hủy...' : 'Xác nhận Hủy Hóa đơn'}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {/* Record Payment Modal */}
      {showPayModal && selectedInvoice && (
        <ModalOverlay
          aria-labelledby="billing-dialog-4-title"
          onClose={closePaymentModal}
          pending={isPaying}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="billing-dialog-4-title" className="text-base font-bold text-slate-900 mb-2">
              Ghi nhận Thanh toán Hóa đơn
            </h3>
            <p className="text-slate-500 mb-4">
              Hóa đơn <strong>{selectedInvoice.invoiceNo}</strong> (
              {selectedInvoice.containerNumber}) — Chủ hàng: {selectedInvoice.consigneeName}
            </p>

            <form onSubmit={handleRecordPayment} aria-busy={isPaying} className="space-y-4">
              <div>
                <label
                  htmlFor="billing-pay-amount"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Số tiền thanh toán (VNĐ)*
                </label>
                <input
                  id="billing-pay-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={payAmount}
                  disabled={isPaying || recoveringPayment}
                  aria-invalid={Boolean(paymentError) && !isValidPaymentAmount(payAmount)}
                  aria-describedby={paymentError ? 'billing-payment-error' : undefined}
                  onChange={(e) => {
                    if (!paymentPending.current)
                      setPayAmount(e.target.value === '' ? '' : Number(e.target.value));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-bold text-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="billing-pay-method"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Phương thức thanh toán*
                </label>
                <select
                  id="billing-pay-method"
                  value={payMethod}
                  disabled={isPaying || recoveringPayment}
                  onChange={(e) => {
                    if (!paymentPending.current)
                      setPayMethod(e.target.value as 'CHUYEN_KHOAN' | 'TIEN_MAT');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="CHUYEN_KHOAN">Chuyển khoản Ngân hàng (Bank Transfer)</option>
                  <option value="TIEN_MAT">Tiền mặt tại Quầy Thủ quỹ</option>
                </select>
              </div>

              {paymentError && (
                <p id="billing-payment-error" role="alert" className="text-rose-700">
                  {paymentError}
                </p>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={isPaying}
                  onClick={closePaymentModal}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPaying}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-wait"
                >
                  {isPaying ? '\u0110ang ghi nh\u1eadn...' : 'X\u00e1c nh\u1eadn Thu ti\u1ec1n'}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
};
