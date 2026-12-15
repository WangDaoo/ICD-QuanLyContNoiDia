// apps/web/src/components/manifests/ManifestCreateForm.tsx
import React, { useRef, useState } from 'react';
import { vietnamDateTimeInput } from '../../lib/time';
import type { Manifest, ShippingLine } from '../../types';
import type { CommandResult } from '../../services/api/operation';

interface ManifestCreateFormProps {
  shippingLines: ShippingLine[];
  addManifest: (manifest: Manifest) => Promise<CommandResult>;
  onSuccess: () => void;
  onCancel: () => void;
}

export interface ManifestCreateInput {
  vesselName: string;
  voyageNo: string;
  shippingLine: string;
  eta: string;
  portOfLoading: string;
  portOfDischarge: string;
}

// Khớp CreateManifestDto: cảng xếp/dỡ @MinLength(2) sau khi trim.
const PORT_MIN_LENGTH = 2;

export function validateManifestCreateInput(input: ManifestCreateInput): Record<string, string> {
  const errs: Record<string, string> = {};
  const pol = input.portOfLoading.trim();
  const pod = input.portOfDischarge.trim();
  if (!input.vesselName.trim()) errs.vesselName = 'Tên tàu không được để trống.';
  if (!input.voyageNo.trim()) errs.voyageNo = 'Số chuyến không được để trống.';
  if (!input.shippingLine) errs.shippingLine = 'Vui lòng chọn hãng tàu.';
  if (!input.eta) errs.eta = 'Vui lòng nhập ETA.';
  if (!pol) errs.portOfLoading = 'Cảng xếp không được để trống.';
  else if (pol.length < PORT_MIN_LENGTH) errs.portOfLoading = 'Cảng xếp phải có ít nhất 2 ký tự.';
  if (!pod) errs.portOfDischarge = 'Cảng dỡ không được để trống.';
  else if (pod.length < PORT_MIN_LENGTH) errs.portOfDischarge = 'Cảng dỡ phải có ít nhất 2 ký tự.';
  return errs;
}

export function ManifestCreateForm({
  shippingLines,
  addManifest,
  onSuccess,
  onCancel,
}: ManifestCreateFormProps) {
  const [vesselName, setVesselName] = useState('');
  const [voyageNo, setVoyageNo] = useState('');
  const [shippingLine, setShippingLine] = useState('');
  const [eta, setEta] = useState(vietnamDateTimeInput());
  const [portOfLoading, setPortOfLoading] = useState('VNSGN (Cát Lái)');
  const [portOfDischarge, setPortOfDischarge] = useState('VNICD (ICD Hưng Yên)');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const inFlight = useRef(false);

  const activeLines = shippingLines.filter((sl) => sl.active);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    const errs = validateManifestCreateInput({
      vesselName, voyageNo, shippingLine, eta, portOfLoading, portOfDischarge,
    });
    if (Object.keys(errs).length > 0) { setFieldErrors(errs); inFlight.current = false; return; }
    setFieldErrors({});
    setSubmitting(true);
    setServerError(null);
    const manifest: Manifest = {
      id: '',
      manifestNo: '',
      vesselName: vesselName.trim(),
      voyageNo: voyageNo.trim(),
      shippingLine,
      eta,
      portOfLoading: portOfLoading.trim(),
      portOfDischarge: portOfDischarge.trim(),
      status: 'DRAFT',
      createdAt: new Date().toISOString(),
      masterBills: [],
    };
    try {
      const result = await addManifest(manifest);
      if (result.success) {
        onSuccess();
      } else {
        setServerError(result.message || 'Lỗi khi tạo manifest.');
      }
    } finally {
      setSubmitting(false);
      inFlight.current = false;
    }
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-1">
      <div className="text-sm font-semibold text-slate-800">Tạo Manifest mới</div>
      <div>
        <label htmlFor="vesselName" className="block text-xs font-medium text-slate-700 mb-1">Tàu *</label>
        <input id="vesselName" type="text" value={vesselName} onChange={(e) => setVesselName(e.target.value)}
          placeholder="Ví dụ: EVER GIVEN"
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.vesselName && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.vesselName}</p>}
      </div>
      <div>
        <label htmlFor="voyageNo" className="block text-xs font-medium text-slate-700 mb-1">Chuyến *</label>
        <input id="voyageNo" type="text" value={voyageNo} onChange={(e) => setVoyageNo(e.target.value)}
          placeholder="Ví dụ: 001W"
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.voyageNo && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.voyageNo}</p>}
      </div>
      <div>
        <label htmlFor="shippingLine" className="block text-xs font-medium text-slate-700 mb-1">Hãng tàu *</label>
        <select id="shippingLine" value={shippingLine} onChange={(e) => setShippingLine(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="">— Chọn hãng tàu —</option>
          {activeLines.map((sl) => <option key={sl.id} value={sl.name}>{sl.name}</option>)}
        </select>
        {fieldErrors.shippingLine && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.shippingLine}</p>}
      </div>
      <div>
        <label htmlFor="eta" className="block text-xs font-medium text-slate-700 mb-1">ETA *</label>
        <input id="eta" type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.eta && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.eta}</p>}
      </div>
      <div>
        <label htmlFor="portOfLoading" className="block text-xs font-medium text-slate-700 mb-1">Cảng xếp (POL) *</label>
        <input id="portOfLoading" type="text" value={portOfLoading} onChange={(e) => setPortOfLoading(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.portOfLoading && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.portOfLoading}</p>}
      </div>
      <div>
        <label htmlFor="portOfDischarge" className="block text-xs font-medium text-slate-700 mb-1">Cảng dỡ (POD) *</label>
        <input id="portOfDischarge" type="text" value={portOfDischarge} onChange={(e) => setPortOfDischarge(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.portOfDischarge && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.portOfDischarge}</p>}
      </div>
      {serverError && <p className="text-xs text-rose-600 bg-rose-50 rounded p-2">{serverError}</p>}
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={submitting}
          className="flex-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold py-2 rounded disabled:opacity-50 transition">
          {submitting ? 'Đang tạo...' : 'Tạo manifest'}
        </button>
        <button type="button" onClick={onCancel}
          className="flex-1 border border-slate-300 text-slate-600 text-xs font-semibold py-2 rounded hover:bg-slate-50 transition">
          Huỷ bỏ
        </button>
      </div>
    </form>
  );
}
