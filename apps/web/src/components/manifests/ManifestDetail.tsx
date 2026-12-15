// apps/web/src/components/manifests/ManifestDetail.tsx
import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import { fetchManifestTree, type MblTree } from '../../services/api/manifests.service';
import { hasWebPermission } from '../../services/permissions';
import { validateMblForm } from './manifest-mbl-form';
import { validateHblForm, type HblFormInput } from './manifest-hbl-form';
import type { ShippingLine, Consignee, ClearingAgent } from '../../types';

type CommandResult = { success: boolean; data?: unknown; error?: string };

export interface ManifestDetailProps {
  manifest: ManifestRow;
  user: { permissionCodes?: string[] };
  shippingLines: ShippingLine[];
  consignees: Consignee[];
  clearingAgents: ClearingAgent[];
  addMasterBl: (manifestId: string, mblNumber: string, shippingLine: string) => Promise<CommandResult>;
  addHouseBl: (manifestId: string, mblId: string, payload: HblFormInput) => Promise<CommandResult>;
  onReload: () => void;
  onClose?: () => void;
}

type InlineView =
  | { kind: 'tree' }
  | { kind: 'addMbl' }
  | { kind: 'addHbl'; mblId: string };

export function ManifestDetail({
  manifest,
  user,
  shippingLines,
  consignees,
  clearingAgents,
  addMasterBl,
  addHouseBl,
  onReload,
}: ManifestDetailProps) {
  const can = (p: string) => hasWebPermission(user, p);
  const canEdit = manifest.status === 'DRAFT' && can('manifest.update');

  const [tree, setTree] = useState<MblTree[] | null>(null);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [treeLoading, setTreeLoading] = useState(false);
  const [view, setView] = useState<InlineView>({ kind: 'tree' });

  const [mblNumber, setMblNumber] = useState('');
  const [mblShippingLine, setMblShippingLine] = useState('');
  const [mblErrors, setMblErrors] = useState<Record<string, string>>({});
  const [mblSubmitting, setMblSubmitting] = useState(false);
  const [mblServerError, setMblServerError] = useState<string | null>(null);

  const [hbl, setHbl] = useState<HblFormInput>({
    hblNumber: '', consigneeId: '', clearingAgentId: '',
    cargoDescription: '', grossWeightKg: 0, packageCount: 0,
  });
  const [hblErrors, setHblErrors] = useState<Record<string, string>>({});
  const [hblSubmitting, setHblSubmitting] = useState(false);
  const [hblServerError, setHblServerError] = useState<string | null>(null);
  // Chốt đồng bộ chống bấm đúp: state `*Submitting` chỉ khoá nút sau lần render kế tiếp.
  const mblInFlight = useRef(false);
  const hblInFlight = useRef(false);

  const loadTree = () => {
    setTreeLoading(true);
    setTreeError(null);
    fetchManifestTree(manifest.id)
      .then((data) => { setTree(data); })
      .catch((err: unknown) => {
        setTreeError(err instanceof Error ? err.message : 'Không tải được cây MBL/HBL.');
      })
      .finally(() => setTreeLoading(false));
  };

  useEffect(() => { loadTree(); }, [manifest.id]);

  const handleAddMbl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mblInFlight.current) return;
    const errors = validateMblForm(mblNumber, mblShippingLine);
    if (errors) { setMblErrors(errors as Record<string, string>); return; }
    mblInFlight.current = true;
    setMblErrors({});
    setMblSubmitting(true);
    setMblServerError(null);
    try {
      const result = await addMasterBl(manifest.id, mblNumber.trim().toUpperCase(), mblShippingLine);
      if (result.success) {
        setMblNumber(''); setMblShippingLine('');
        setView({ kind: 'tree' }); loadTree(); onReload();
      } else {
        setMblServerError(result.error ?? 'Lỗi khi thêm Master BL.');
      }
    } catch {
      setMblServerError('Lỗi khi thêm Master BL.');
    } finally {
      setMblSubmitting(false);
      mblInFlight.current = false;
    }
  };

  const handleAddHbl = async (e: React.FormEvent, mblId: string) => {
    e.preventDefault();
    if (hblInFlight.current) return;
    const errors = validateHblForm(hbl);
    if (errors) { setHblErrors(errors as Record<string, string>); return; }
    hblInFlight.current = true;
    setHblErrors({});
    setHblSubmitting(true);
    setHblServerError(null);
    try {
      const result = await addHouseBl(manifest.id, mblId, hbl);
      if (result.success) {
        setHbl({ hblNumber: '', consigneeId: '', clearingAgentId: '', cargoDescription: '', grossWeightKg: 0, packageCount: 0 });
        setView({ kind: 'tree' }); loadTree(); onReload();
      } else {
        setHblServerError(result.error ?? 'Lỗi khi thêm House BL.');
      }
    } catch {
      setHblServerError('Lỗi khi thêm House BL.');
    } finally {
      setHblSubmitting(false);
      hblInFlight.current = false;
    }
  };

  const activeShippingLines = shippingLines.filter((sl) => sl.active);

  return (
    <div className="space-y-4 text-sm">
      <div className="bg-slate-50 rounded-lg p-3 space-y-1">
        <div className="font-semibold text-sky-700 font-mono">{manifest.manifestNo}</div>
        <div><span className="text-slate-500">Tàu: </span>{manifest.vesselName} / {manifest.voyageNo}</div>
        <div><span className="text-slate-500">Hãng tàu: </span>{manifest.shippingLineName}</div>
        <div><span className="text-slate-500">ETA: </span>{manifest.eta ? new Date(manifest.eta).toLocaleDateString('vi-VN') : '—'}</div>
        <div><span className="text-slate-500">Cảng: </span>{manifest.portOfLoading} → {manifest.portOfDischarge}</div>
        <div><span className="text-slate-500">Tạo bởi: </span>{manifest.createdByName}</div>
      </div>

      {view.kind === 'tree' && (
        <div className="space-y-3">
          {canEdit && (
            <button type="button"
              onClick={() => { setMblNumber(''); setMblShippingLine(''); setMblErrors({}); setMblServerError(null); setView({ kind: 'addMbl' }); }}
              className="text-xs font-semibold text-sky-700 hover:underline">
              + Master BL
            </button>
          )}
          {treeLoading && <p className="text-xs text-slate-500">Đang tải...</p>}
          {treeError && (
            <div className="space-y-2">
              <p className="text-xs text-rose-600">{treeError}</p>
              <button type="button" onClick={loadTree} className="flex items-center gap-1 text-xs text-sky-600 hover:underline">
                <RefreshCw className="w-3 h-3" /> Thử lại
              </button>
            </div>
          )}
          {!treeLoading && !treeError && tree !== null && (
            tree.length === 0
              ? <p className="text-xs text-slate-400">Chưa có Master BL nào.</p>
              : tree.map((mbl) => (
                <div key={mbl.id} className="border border-slate-200 rounded-lg p-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold">{mbl.mblNumber}</span>
                      {mbl.shippingLineName && <span className="ml-2 text-xs text-slate-500">{mbl.shippingLineName}</span>}
                      <span className="ml-2 text-xs text-slate-400">({mbl.houseBlCount} HBL)</span>
                    </div>
                    {canEdit && (
                      <button type="button"
                        onClick={() => { setHbl({ hblNumber: '', consigneeId: '', clearingAgentId: '', cargoDescription: '', grossWeightKg: 0, packageCount: 0 }); setHblErrors({}); setHblServerError(null); setView({ kind: 'addHbl', mblId: mbl.id }); }}
                        className="text-xs text-sky-700 hover:underline">
                        + House BL
                      </button>
                    )}
                  </div>
                  {mbl.houseBls.length > 0 && (
                    <div className="ml-3 space-y-1">
                      {mbl.houseBls.map((hblItem) => (
                        <div key={hblItem.id} className="text-xs bg-white border border-slate-100 rounded p-1.5">
                          <div className="font-mono font-semibold">{hblItem.hblNumber}</div>
                          <div><span className="text-slate-500">Chủ hàng: </span>{hblItem.consigneeName}</div>
                          <div><span className="text-slate-500">ĐL TQ: </span>{hblItem.clearingAgentName}</div>
                          <div><span className="text-slate-500">Hàng: </span>{hblItem.cargoDescription}</div>
                          <div><span className="text-slate-500">KL: </span>{hblItem.grossWeight} kg <span className="text-slate-500 ml-2">Kiện: </span>{hblItem.packageCount}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
          )}
        </div>
      )}

      {view.kind === 'addMbl' && (
        <form onSubmit={handleAddMbl} className="space-y-3 bg-sky-50 rounded-lg p-3">
          <div className="font-semibold text-sm text-slate-800">Thêm Master BL</div>
          <div>
            <label htmlFor="manifest-detail-mbl-number" className="block text-xs font-medium text-slate-700 mb-1">Số MBL *</label>
            <input id="manifest-detail-mbl-number" type="text" value={mblNumber} onChange={(e) => setMblNumber(e.target.value.toUpperCase())}
              className="w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono uppercase focus:outline-none focus:ring-1 focus:ring-sky-500" />
            {mblErrors.mblNumber && <p className="text-xs text-rose-600 mt-0.5">{mblErrors.mblNumber}</p>}
          </div>
          <div>
            <label htmlFor="manifest-detail-mbl-shipping-line" className="block text-xs font-medium text-slate-700 mb-1">Hãng tàu</label>
            <select id="manifest-detail-mbl-shipping-line" value={mblShippingLine} onChange={(e) => setMblShippingLine(e.target.value)}
              className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500">
              <option value="">— Chọn hãng tàu —</option>
              {activeShippingLines.map((sl) => <option key={sl.id} value={sl.id}>{sl.name}</option>)}
            </select>
          </div>
          {mblServerError && <p className="text-xs text-rose-600">{mblServerError}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={mblSubmitting} className="flex-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold py-1.5 rounded disabled:opacity-50">
              {mblSubmitting ? 'Đang lưu...' : 'Lưu Master BL'}
            </button>
            <button type="button" onClick={() => setView({ kind: 'tree' })} className="flex-1 border border-slate-300 text-slate-600 text-xs font-semibold py-1.5 rounded hover:bg-slate-50">
              Huỷ
            </button>
          </div>
        </form>
      )}

      {view.kind === 'addHbl' && (() => {
        const v = view as { kind: 'addHbl'; mblId: string };
        return (
          <form onSubmit={(e) => handleAddHbl(e, v.mblId)} className="space-y-3 bg-emerald-50 rounded-lg p-3">
            <div className="font-semibold text-sm text-slate-800">Thêm House BL</div>
            <div>
              <label htmlFor="manifest-detail-hbl-number" className="block text-xs font-medium text-slate-700 mb-1">Số HBL *</label>
              <input id="manifest-detail-hbl-number" type="text" value={hbl.hblNumber} onChange={(e) => setHbl((h) => ({ ...h, hblNumber: e.target.value.toUpperCase() }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono uppercase focus:outline-none focus:ring-1 focus:ring-emerald-500" />
              {hblErrors.hblNumber && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.hblNumber}</p>}
            </div>
            <div>
              <label htmlFor="manifest-detail-hbl-consignee" className="block text-xs font-medium text-slate-700 mb-1">Chủ hàng *</label>
              <select id="manifest-detail-hbl-consignee" value={hbl.consigneeId} onChange={(e) => setHbl((h) => ({ ...h, consigneeId: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500">
                <option value="">— Chọn chủ hàng —</option>
                {consignees.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {hblErrors.consigneeId && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.consigneeId}</p>}
            </div>
            <div>
              <label htmlFor="manifest-detail-hbl-clearing-agent" className="block text-xs font-medium text-slate-700 mb-1">Đại lý thông quan *</label>
              <select id="manifest-detail-hbl-clearing-agent" value={hbl.clearingAgentId} onChange={(e) => setHbl((h) => ({ ...h, clearingAgentId: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500">
                <option value="">— Chọn đại lý —</option>
                {clearingAgents.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              {hblErrors.clearingAgentId && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.clearingAgentId}</p>}
            </div>
            <div>
              <label htmlFor="manifest-detail-hbl-cargo" className="block text-xs font-medium text-slate-700 mb-1">Mô tả hàng hoá *</label>
              <input id="manifest-detail-hbl-cargo" type="text" value={hbl.cargoDescription} onChange={(e) => setHbl((h) => ({ ...h, cargoDescription: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500" />
              {hblErrors.cargoDescription && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.cargoDescription}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="manifest-detail-hbl-weight" className="block text-xs font-medium text-slate-700 mb-1">Trọng lượng (kg) *</label>
                <input id="manifest-detail-hbl-weight" type="number" min="0.001" step="0.001" value={hbl.grossWeightKg || ''}
                  onChange={(e) => setHbl((h) => ({ ...h, grossWeightKg: parseFloat(e.target.value) || 0 }))}
                  className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                {hblErrors.grossWeightKg && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.grossWeightKg}</p>}
              </div>
              <div>
                <label htmlFor="manifest-detail-hbl-packages" className="block text-xs font-medium text-slate-700 mb-1">Số kiện *</label>
                <input id="manifest-detail-hbl-packages" type="number" min="1" step="1" value={hbl.packageCount || ''}
                  onChange={(e) => setHbl((h) => ({ ...h, packageCount: parseInt(e.target.value, 10) || 0 }))}
                  className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                {hblErrors.packageCount && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.packageCount}</p>}
              </div>
            </div>
            {hblServerError && <p className="text-xs text-rose-600">{hblServerError}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={hblSubmitting} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-1.5 rounded disabled:opacity-50">
                {hblSubmitting ? 'Đang lưu...' : 'Lưu House BL'}
              </button>
              <button type="button" onClick={() => setView({ kind: 'tree' })} className="flex-1 border border-slate-300 text-slate-600 text-xs font-semibold py-1.5 rounded hover:bg-slate-50">
                Huỷ
              </button>
            </div>
          </form>
        );
      })()}
    </div>
  );
}
