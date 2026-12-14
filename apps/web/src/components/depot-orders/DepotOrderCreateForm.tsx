// apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx
import React, { useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { futureDateTimeError } from '../../lib/order-deadline';
import { vietnamDateTimeToIso } from '../../lib/time';
import { depotOrdersService, type WorkInstructionType } from '../../services/api/depot-orders.service';
import { toTableError } from '../data-table/table-query';
import { WORK_INSTRUCTION_LABELS } from './depot-orders-table';

export interface DepotOrderFormFields {
  shippingLineId: string;
  orderType: string;
  quantity: string;
  referenceNumber: string;
  dueDate: string;
  notes: string;
}

const WORK_INSTRUCTION_TYPES = Object.keys(WORK_INSTRUCTION_LABELS) as Array<keyof typeof WORK_INSTRUCTION_LABELS>;

export function validateDepotOrderForm(
  fields: DepotOrderFormFields,
  now?: number,
): Partial<Record<keyof DepotOrderFormFields, string>> {
  const errors: Partial<Record<keyof DepotOrderFormFields, string>> = {};
  if (!fields.shippingLineId) errors.shippingLineId = 'Vui lòng chọn hãng tàu.';
  if (!fields.orderType || !WORK_INSTRUCTION_TYPES.includes(fields.orderType as keyof typeof WORK_INSTRUCTION_LABELS)) {
    errors.orderType = 'Vui lòng chọn loại lệnh.';
  }
  // Chỉ nhận chữ số: `parseInt('1.5')` = 1 sẽ lọt qua nếu chỉ dùng parseInt.
  const qtyText = fields.quantity.trim();
  const qty = /^\d+$/.test(qtyText) ? Number(qtyText) : NaN;
  if (Number.isNaN(qty) || qty < 1 || qty > 10000) {
    errors.quantity = 'Số lượng phải là số nguyên từ 1 đến 10 000.';
  }
  if (fields.referenceNumber && fields.referenceNumber.length > 50) {
    errors.referenceNumber = 'Số tham chiếu tối đa 50 ký tự.';
  }
  if (fields.dueDate) {
    const dtErr = futureDateTimeError(fields.dueDate, now);
    if (dtErr) errors.dueDate = dtErr;
  }
  if (fields.notes && fields.notes.length > 2000) {
    errors.notes = 'Ghi chú tối đa 2 000 ký tự.';
  }
  return errors;
}

export const DEPOT_ORDER_CREATE_EMPTY: DepotOrderFormFields = {
  shippingLineId: '',
  orderType: '',
  quantity: '',
  referenceNumber: '',
  dueDate: '',
  notes: '',
};

export interface DepotOrderCreateFormProps {
  onCreated: () => void;
  onCancel: () => void;
}

const FIELD = 'mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm';
const LABEL = 'block text-sm font-medium text-slate-700';
const ERR = 'mt-0.5 text-xs text-rose-600';

export function DepotOrderCreateForm({ onCreated, onCancel }: DepotOrderCreateFormProps) {
  const { shippingLines } = useApp();
  const [fields, setFields] = useState<DepotOrderFormFields>(DEPOT_ORDER_CREATE_EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof DepotOrderFormFields, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const set = (k: keyof DepotOrderFormFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFields((f) => ({ ...f, [k]: e.target.value }));
    setErrors((er) => { const next = { ...er }; delete next[k]; return next; });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    const errs = validateDepotOrderForm(fields);
    if (Object.keys(errs).length > 0) { setErrors(errs); inFlight.current = false; return; }
    setPending(true);
    setServerError(null);
    try {
      await depotOrdersService.create({
        shippingLineId: fields.shippingLineId,
        orderType: fields.orderType as WorkInstructionType,
        quantity: Number(fields.quantity.trim()),
        referenceNumber: fields.referenceNumber.trim() || undefined,
        // Cùng cách quy đổi giờ VN với form Lệnh xuất hàng (release-order-form.ts).
        dueDate: fields.dueDate ? vietnamDateTimeToIso(fields.dueDate) ?? undefined : undefined,
        notes: fields.notes || undefined,
      });
      onCreated();
    } catch (reason) {
      setServerError(toTableError(reason).message);
    } finally {
      setPending(false);
      inFlight.current = false;
    }
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {serverError && (
        <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {serverError}
        </p>
      )}

      <div>
        <label htmlFor="shippingLineId" className={LABEL}>Hãng tàu <span className="text-rose-500">*</span></label>
        <select id="shippingLineId" required className={FIELD} value={fields.shippingLineId} onChange={set('shippingLineId')} disabled={pending}>
          <option value="">— Chọn hãng tàu —</option>
          {shippingLines.filter((s) => s.active).map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        {errors.shippingLineId && <p className={ERR}>{errors.shippingLineId}</p>}
      </div>

      <div>
        <label htmlFor="orderType" className={LABEL}>Loại lệnh <span className="text-rose-500">*</span></label>
        <select id="orderType" required className={FIELD} value={fields.orderType} onChange={set('orderType')} disabled={pending}>
          <option value="">— Chọn loại lệnh —</option>
          {WORK_INSTRUCTION_TYPES.map((t) => (
            <option key={t} value={t}>{WORK_INSTRUCTION_LABELS[t]}</option>
          ))}
        </select>
        {errors.orderType && <p className={ERR}>{errors.orderType}</p>}
      </div>

      <div>
        <label htmlFor="quantity" className={LABEL}>Số lượng <span className="text-rose-500">*</span></label>
        <input id="quantity" type="number" required min={1} max={10000} className={FIELD} value={fields.quantity} onChange={set('quantity')} disabled={pending} placeholder="1–10 000" />
        {errors.quantity && <p className={ERR}>{errors.quantity}</p>}
      </div>

      <div>
        <label htmlFor="referenceNumber" className={LABEL}>Số tham chiếu</label>
        <input id="referenceNumber" type="text" maxLength={50} className={FIELD} value={fields.referenceNumber} onChange={set('referenceNumber')} disabled={pending} placeholder="Tối đa 50 ký tự" />
        {errors.referenceNumber && <p className={ERR}>{errors.referenceNumber}</p>}
      </div>

      <div>
        <label htmlFor="dueDate" className={LABEL}>Hạn hoàn thành</label>
        <input id="dueDate" type="datetime-local" className={FIELD} value={fields.dueDate} onChange={set('dueDate')} disabled={pending} />
        {errors.dueDate && <p className={ERR}>{errors.dueDate}</p>}
      </div>

      <div>
        <label htmlFor="notes" className={LABEL}>Ghi chú</label>
        {/* maxLength is a UI guard; the validator below is the semantic check (same pattern as referenceNumber). */}
        <textarea id="notes" rows={3} maxLength={2000} className={FIELD} value={fields.notes} onChange={set('notes')} disabled={pending} placeholder="Tối đa 2 000 ký tự" />
        {errors.notes && <p className={ERR}>{errors.notes}</p>}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onCancel} disabled={pending}
          className="rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          Huỷ
        </button>
        <button type="submit" disabled={pending}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {pending ? 'Đang tạo…' : 'Tạo lệnh'}
        </button>
      </div>
    </form>
  );
}
