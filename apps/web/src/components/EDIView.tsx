import { useViewQueryState } from '../context/useViewQueryState';
import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';

import { FileCode2, Send, Copy, Check, RefreshCw, LayoutTemplate } from 'lucide-react';
import { ediTemplatesService } from '../services/api/edi-templates.service';

import { useCommandAction, CommandNotice } from './useCommandAction';
import { CollectionState } from './CollectionState';
import { ConfirmDialog } from './data-table/ConfirmDialog';
import { RESOLVE_EDI_ALERT_INPUT } from './reason-inputs';
import type { EdiAlert } from '../types';
import {
  EDI_MESSAGE_TYPES,
  ediAlertStatusLabel,
  ediMessageTypeLabel,
  ediOutboxStatusLabel,
} from './edi-status-labels';

export const EDIView: React.FC = () => {
  const {
    currentUser,
    ediMessages,
    retryEdiMessage,
    ediRoutes,
    ediAlerts,
    upsertEdiRoute,
    dispatchEdiOutbox,
    acknowledgeEdiAlert,
    resolveEdiAlert,
  } = useApp();

  const can = (permission: string) =>
    currentUser.permissionCodes?.some((code) => code === '*' || code === permission) ?? false;
  const action = useCommandAction();
  const [tabValue, setTab] = useViewQueryState('edi', 'section', 'OUTBOX');
  const tab =
    tabValue === 'OUTBOX' || tabValue === 'ROUTES' || tabValue === 'ALERTS' || tabValue === 'TEMPLATES' ? tabValue : 'OUTBOX';
  type EdiTemplate = { id: string; name: string; eventType: string; versions: { content?: unknown }[]; _count?: { versions: number } };
  const [templates, setTemplates] = useState<EdiTemplate[]>([]);
  const [expandedTplId, setExpandedTplId] = useState<string | null>(null);
  const [tplValidResult, setTplValidResult] = useState<Record<string, { valid: boolean; errors: string[] }>>({});
  const [tplValidating, setTplValidating] = useState<string | null>(null);
  const [tplSending, setTplSending] = useState<string | null>(null);
  useEffect(() => {
    if (tab === 'TEMPLATES') {
      void ediTemplatesService.list().then((data) => setTemplates(data as typeof templates)).catch(() => {});
    }
  }, [tab]);
  const [selectedEdiId, setSelectedEdiId] = useViewQueryState(
    'edi',
    'selection',
    ediMessages[0]?.id || '',
  );
  const selectedEdi = ediMessages.find((m) => m.id === selectedEdiId) || null;
  const [copied, setCopied] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<EdiAlert | null>(null);
  const [filterType, setFilterType] = useViewQueryState('edi', 'type', 'ALL');

  const filteredEdi = ediMessages.filter((m) => {
    if (filterType !== 'ALL' && m.messageType !== filterType) return false;
    return true;
  });

  const handleCopy = async (payload: string) => {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      action.show({ success: false, message: 'Không thể sao chép nội dung.' });
    }
  };

  const handleResend = async (ediId: string) => {
    const result = await action.run(() => retryEdiMessage(ediId));
    if (result?.success) setSelectedEdiId(ediId);
  };

  return (
    <div className="space-y-6">
      <CommandNotice notice={action.notice} />
      {/* Header */}
      <div className="page-heading flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center space-x-2">
            <FileCode2 className="w-5 h-5 text-blue-600" />
            <span>EDI / CODECO</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Theo dõi điện tín CODECO và bản ghi JSON hệ thống lưu để gửi cho đối tác.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex gap-1 bg-slate-100 p-1 rounded-lg mr-1">
            <button
              aria-pressed={tab === 'OUTBOX'}
              onClick={() => setTab('OUTBOX')}
              className={`px-3 py-2 rounded-md font-bold ${tab === 'OUTBOX' ? 'bg-white shadow-xs text-blue-700' : 'text-slate-500'}`}
            >
              Điện tín gửi đi
            </button>
            <button
              aria-pressed={tab === 'ROUTES'}
              onClick={() => setTab('ROUTES')}
              className={`px-3 py-2 rounded-md font-bold ${tab === 'ROUTES' ? 'bg-white shadow-xs text-blue-700' : 'text-slate-500'}`}
            >
              Tuyến gửi
            </button>
            <button
              aria-pressed={tab === 'ALERTS'}
              onClick={() => setTab('ALERTS')}
              className={`px-3 py-2 rounded-md font-bold relative ${tab === 'ALERTS' ? 'bg-white shadow-xs text-blue-700' : 'text-slate-500'}`}
            >
              Cảnh báo
              {ediAlerts.some((a) => a.status === 'OPEN') && (
                <span className="absolute -top-1 -right-1 w-2 h-2 bg-rose-500 rounded-full"></span>
              )}
            </button>
            <button
              aria-pressed={tab === 'TEMPLATES'}
              onClick={() => setTab('TEMPLATES')}
              className={`px-3 py-2 rounded-md font-bold ${tab === 'TEMPLATES' ? 'bg-white shadow-xs text-blue-700' : 'text-slate-500'}`}
            >
              Mẫu điện tín
            </button>
          </div>
          {tab === 'OUTBOX' && (
            <>
              <select
                aria-label="Lọc loại điện tín"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-700"
              >
                <option value="ALL">Tất cả loại điện tín</option>
                {EDI_MESSAGE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {ediMessageTypeLabel(type)}
                  </option>
                ))}
              </select>
              <button
                disabled={action.pending || !can('edi.dispatch')}
                onClick={async () => {
                  await action.run(dispatchEdiOutbox);
                }}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg flex items-center gap-2"
              >
                <Send className="w-3.5 h-3.5" /> Gửi các điện tín đang chờ
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'ROUTES' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-caption">
              <tr>
                <th className="text-left px-4 py-3">Hãng tàu</th>
                <th className="text-left px-4 py-3">Hình thức truyền</th>
                <th className="text-left px-4 py-3">Định dạng gửi</th>
                <th className="text-left px-4 py-3">Địa chỉ nhận</th>
                <th className="text-left px-4 py-3">Trạng thái</th>
                <th className="text-right px-4 py-3">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td colSpan={6}>
                  <CollectionState resource="ediRoutes" count={ediRoutes.length} />
                </td>
              </tr>
              {ediRoutes.map((r) => (
                <tr key={r.shippingLineId} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-bold text-slate-800">{r.shippingLineName}</td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Hình thức truyền ${r.shippingLineName}`}
                      disabled={action.pending || !can('edi.manage')}
                      value={r.transport}
                      onChange={(e) => {
                        const transport = e.target.value;
                        if (transport === 'MOCK' || transport === 'HTTPS' || transport === 'SFTP')
                          void action.run(() => upsertEdiRoute({ ...r, transport }));
                      }}
                      className="px-2 py-1 border border-slate-300 rounded-md bg-white font-mono text-caption"
                    >
                      <option value="MOCK">Giả lập</option>
                      <option value="HTTPS">HTTPS</option>
                      <option value="SFTP">SFTP</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 text-caption">
                    {r.outboundFormat}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-500 text-caption">
                    {r.partnerTarget || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`status-frame px-2 py-1 rounded-full text-caption font-bold ${r.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                    >
                      {r.enabled ? 'Đang bật' : 'Đang tắt'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      disabled={action.pending || !can('edi.manage')}
                      onClick={() =>
                        void action.run(() => upsertEdiRoute({ ...r, enabled: !r.enabled }))
                      }
                      className={`px-3 py-1 rounded-md font-bold text-caption border ${r.enabled ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}
                    >
                      {r.enabled ? 'Tắt' : 'Bật'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ALERTS' && (
        <div className="space-y-3">
          <CollectionState resource="ediAlerts" count={ediAlerts.length} />
          {ediAlerts.map((a) => (
            <div
              key={a.id}
              className="bg-white rounded-xl border border-slate-200 p-4 text-xs flex items-start justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`status-frame px-2 py-1 rounded-full text-caption font-bold ${
                      a.status === 'OPEN'
                        ? 'bg-rose-100 text-rose-800'
                        : a.status === 'ACKNOWLEDGED'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {ediAlertStatusLabel(a.status)}
                  </span>
                  <span className="font-mono font-bold text-slate-800">{a.containerNumber}</span>
                  <span className="text-slate-400">· {a.shippingLine}</span>
                </div>
                <p className="text-slate-600">{a.message}</p>
                <p className="text-slate-400 mt-1">
                  {new Date(a.createdAt).toLocaleString('vi-VN')}
                </p>
                {a.resolutionNote && <p className="text-emerald-700 mt-1">✓ {a.resolutionNote}</p>}
              </div>
              {a.status !== 'RESOLVED' && (
                <div className="flex flex-col gap-2 shrink-0">
                  {a.status === 'OPEN' && (
                    <button
                      disabled={action.pending || !can('edi.alert.manage')}
                      onClick={() => void action.run(() => acknowledgeEdiAlert(a.id))}
                      className="px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-md font-bold border border-amber-200"
                    >
                      Đã xem
                    </button>
                  )}
                  <button
                    disabled={action.pending || !can('edi.alert.manage')}
                    onClick={() => {
                      action.clear();
                      setResolveTarget(a);
                    }}
                    className="px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-md font-bold border border-emerald-200"
                  >
                    Đánh dấu đã xử lý
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'TEMPLATES' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <LayoutTemplate className="w-4 h-4 text-blue-600" />
              <span>Mẫu EDI ({templates.length})</span>
            </div>
            <button onClick={() => void ediTemplatesService.list().then((d) => setTemplates(d as typeof templates)).catch(() => {})} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg border border-slate-200 hover:bg-slate-50">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          {templates.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-400 text-xs">
              Chưa có mẫu EDI nào. Liên hệ quản trị hệ thống để thêm mẫu.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="text-left px-4 py-3">Tên mẫu</th>
                    <th className="text-left px-4 py-3">Loại sự kiện</th>
                    <th className="text-center px-4 py-3">Phiên bản</th>
                    <th className="text-right px-4 py-3">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {templates.map((tpl) => {
                    const isExpanded = expandedTplId === tpl.id;
                    const latestVersion = tpl.versions[0] ?? null;
                    const contentJson = latestVersion?.content
                      ? JSON.stringify(latestVersion.content, null, 2)
                      : '// Chưa có phiên bản nào';
                    const sandboxEnabled = ediRoutes.some(
                      (r) => r.sandboxEnabled === true,
                    );
                    const validResult = tplValidResult[tpl.id];
                    return (
                      <React.Fragment key={tpl.id}>
                        <tr
                          className="hover:bg-slate-50 cursor-pointer"
                          onClick={() => setExpandedTplId(isExpanded ? null : tpl.id)}
                        >
                          <td className="px-4 py-3 font-semibold text-slate-800 flex items-center gap-1">
                            <span>{isExpanded ? '▼' : '▶'}</span>
                            {tpl.name}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">{tpl.eventType}</td>
                          <td className="px-4 py-3 text-center text-slate-500">{tpl._count?.versions ?? tpl.versions.length}</td>
                          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <button
                              disabled={!can('edi_template.manage') || tplValidating === tpl.id}
                              onClick={async () => {
                                setTplValidating(tpl.id);
                                try {
                                  const r = await ediTemplatesService.validate(tpl.id);
                                  setTplValidResult((prev) => ({ ...prev, [tpl.id]: r as { valid: boolean; errors: string[] } }));
                                  setExpandedTplId(tpl.id);
                                } catch {
                                  setTplValidResult((prev) => ({ ...prev, [tpl.id]: { valid: false, errors: ['Lỗi khi kiểm tra'] } }));
                                } finally {
                                  setTplValidating(null);
                                }
                              }}
                              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-semibold text-xs disabled:opacity-50"
                            >
                              {tplValidating === tpl.id ? 'Đang kiểm tra...' : 'Kiểm tra CODECO'}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50">
                            <td colSpan={4} className="px-4 pb-4 pt-2">
                              <div className="space-y-3">
                                {validResult && (
                                  <div className={`px-3 py-2 rounded-lg text-xs font-semibold border ${validResult.valid ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                                    {validResult.valid ? '✓ Mẫu hợp lệ theo CODECO D95B' : `✗ Không hợp lệ: ${validResult.errors.join(', ')}`}
                                  </div>
                                )}
                                <div>
                                  <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase tracking-wide">
                                    Nội dung phiên bản mới nhất (JSON):
                                  </label>
                                  <textarea
                                    readOnly
                                    value={contentJson}
                                    className="w-full font-mono text-xs bg-slate-900 text-emerald-400 rounded-lg p-3 border border-slate-800 h-40 resize-y"
                                  />
                                </div>
                                <div className="flex justify-end">
                                  <button
                                    disabled={tplSending === tpl.id || !can('edi_template.manage')}
                                    title="Kiểm tra CODECO"
                                    onClick={async () => {
                                      setTplSending(tpl.id);
                                      try {
                                        const r = await ediTemplatesService.validate(tpl.id);
                                        setTplValidResult((prev) => ({ ...prev, [tpl.id]: r as { valid: boolean; errors: string[] } }));
                                      } catch {
                                        setTplValidResult((prev) => ({ ...prev, [tpl.id]: { valid: false, errors: ['Lỗi khi kiểm tra'] } }));
                                      } finally {
                                        setTplSending(null);
                                      }
                                    }}
                                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                                  >
                                    <Check className="w-3 h-3" />
                                    {tplSending === tpl.id ? 'Đang kiểm tra...' : 'Kiểm tra CODECO'}
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'OUTBOX' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Messages List */}
          <div className="space-y-2">
            <CollectionState
              resource="ediMessages"
              count={filteredEdi.length}
              total={ediMessages.length}
              filtered={filterType !== 'ALL'}
              onClear={() => setFilterType('ALL')}
            />
            {filteredEdi.map((edi) => {
              const isSelected = selectedEdi?.id === edi.id;
              return (
                <button
                  type="button"
                  aria-pressed={isSelected}
                  key={edi.id}
                  onClick={() => setSelectedEdiId(edi.id)}
                  className={`block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 p-4 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? 'bg-blue-50/60 border-blue-500 shadow-xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="block flex items-center justify-between">
                    <span className="font-mono font-bold text-xs text-blue-700">
                      {ediMessageTypeLabel(edi.messageType)}
                    </span>
                    <span
                      className={`status-frame px-2 py-1 rounded-full text-caption font-bold ${
                        edi.status === 'SENT'
                          ? 'bg-emerald-100 text-emerald-800'
                          : edi.status === 'PROCESSING'
                            ? 'bg-blue-100 text-blue-800'
                            : edi.status === 'FAILED'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {ediOutboxStatusLabel(edi.status)}
                    </span>
                  </span>
                  <span className="block font-mono font-bold text-slate-800 text-xs mt-1">
                    {edi.containerNumber}
                  </span>
                  <span className="block flex items-center justify-between text-caption text-slate-500 mt-2">
                    <span>
                      Hãng tàu: <strong className="text-slate-700">{edi.shippingLine}</strong>
                    </span>
                    <span>{new Date(edi.createdAt).toLocaleTimeString('vi-VN')}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right 2 Columns: Payload & Transmission Inspector */}
          <div className="lg:col-span-2">
            {selectedEdi ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-5 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-base font-bold text-slate-900 font-mono">
                        Điện tín {ediMessageTypeLabel(selectedEdi.messageType)}
                      </span>
                      <span className="px-2 py-1 bg-blue-100 text-blue-800 font-bold rounded">
                        Hãng nhận: {selectedEdi.shippingLine}
                      </span>
                    </div>
                    <p className="text-slate-500 mt-1">
                      Container liên quan:{' '}
                      <strong className="font-mono text-slate-800">
                        {selectedEdi.containerNumber}
                      </strong>{' '}
                      · Mã chống gửi trùng:{' '}
                      <span className="font-mono text-slate-600">{selectedEdi.idempotencyKey}</span>
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      disabled={selectedEdi.payloadSnapshot == null}
                      onClick={() =>
                        handleCopy(JSON.stringify(selectedEdi.payloadSnapshot, null, 2))
                      }
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg flex items-center space-x-1 whitespace-nowrap shrink-0"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copied ? 'Đã sao chép' : 'Sao chép'}</span>
                    </button>
                    {/* API chỉ cho gửi lại tin FAILED/DEAD (EdiOutboxService.retryOutbox) */}
                    {(selectedEdi.status === 'FAILED' || selectedEdi.status === 'DEAD') &&
                      can('edi.manage') && (
                      <button
                        disabled={action.pending}
                        onClick={() => handleResend(selectedEdi.id)}
                        className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg flex items-center space-x-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Gửi lại</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Status and Transmission metadata */}
                <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-slate-400">Trạng thái truyền:</span>
                    <div className="font-bold text-slate-800 mt-1">{ediOutboxStatusLabel(selectedEdi.status)}</div>
                  </div>
                  <div>
                    <span className="text-slate-400">Thời gian tạo:</span>
                    <div className="font-semibold text-slate-800 mt-1">
                      {new Date(selectedEdi.createdAt).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400">Số lần thử lại:</span>
                    <div className="font-semibold text-slate-800 mt-1">
                      {selectedEdi.retryCount} lần
                    </div>
                  </div>
                </div>

                {/* Raw EDI Payload Output */}
                <div>
                  <div className="font-bold text-slate-700 uppercase tracking-wider text-caption mb-2">
                    Bản ghi đã lưu (JSON):
                  </div>
                  <pre className="p-4 bg-slate-900 text-emerald-400 font-mono text-xs rounded-xl overflow-x-auto leading-relaxed border border-slate-800">
                    {selectedEdi.payloadSnapshot == null
                      ? 'Hệ thống chưa lưu bản ghi cho điện tín này.'
                      : JSON.stringify(selectedEdi.payloadSnapshot, null, 2)}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400 text-xs">
                Chọn một điện tín bên trái để xem nội dung mã hóa EDIFACT
              </div>
            )}
          </div>
        </div>
      )}

      {resolveTarget && (
        <ConfirmDialog
          title={`Đánh dấu đã xử lý cảnh báo ${resolveTarget.containerNumber}?`}
          message={
            <>
              <p>{resolveTarget.message}</p>
              {action.notice && !action.notice.success && (
                <div className="mt-2">
                  <CommandNotice notice={action.notice} />
                </div>
              )}
            </>
          }
          confirmLabel="Đánh dấu đã xử lý"
          input={RESOLVE_EDI_ALERT_INPUT}
          pending={action.pending}
          onConfirm={(note) =>
            void action.run(() => resolveEdiAlert(resolveTarget.id, note)).then((result) => {
              if (result?.success) setResolveTarget(null);
            })
          }
          onCancel={() => setResolveTarget(null)}
        />
      )}
    </div>
  );
};
