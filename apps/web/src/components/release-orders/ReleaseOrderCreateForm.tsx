// apps/web/src/components/release-orders/ReleaseOrderCreateForm.tsx
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { ReleaseOrder } from '../../services/api/release-orders.service';
import { releaseOrdersService } from '../../services/api/release-orders.service';
import { RowDrawer } from '../data-table/RowDrawer';
import { toTableError } from '../data-table/table-query';
import { CommandNotice, useCommandAction } from '../useCommandAction';
import type { ReleaseOrderFormErrors, ReleaseOrderFormValues } from './release-order-form';
import { RELEASE_ORDER_NOTES_MAX, RELEASE_ORDER_REFERENCE_MAX, validateReleaseOrderForm } from './release-order-form';

const LABEL = 'block text-xs font-semibold text-slate-700 mb-1';
const FIELD = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-xs';
const ERROR = 'mt-1 text-xs text-rose-700';

export function ReleaseOrderCreateForm({
  onCreated,
  onCancel,
}: {
  onCreated: (order: { reference: string }) => void;
  onCancel: () => void;
}) {
  const { consignees, currentUser } = useApp();
  const action = useCommandAction();
  const isPortal = !!currentUser.consigneeId;

  const [values, setValues] = useState<ReleaseOrderFormValues>({
    consigneeId: currentUser.consigneeId ?? '',
    referenceNumber: '',
    validUntil: '',
    notes: '',
    containers: '',
  });
  const [errors, setErrors] = useState<ReleaseOrderFormErrors>({});

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (action.pending) return;
    const { errors: newErrors, payload } = validateReleaseOrderForm(values);
    if (!payload) {
      setErrors(newErrors);
      return;
    }
    setErrors({});
    const result = await action.run(async () => {
      try {
        const order: ReleaseOrder = await releaseOrdersService.create(payload);
        return { success: true, message: 'Đã tạo lệnh xuất hàng.', data: order };
      } catch (reason) {
        return { success: false, message: toTableError(reason).message };
      }
    });
    if (result?.success && result.data) {
      const order = result.data;
      onCreated({
        reference: order.referenceNumber || order.id.slice(0, 8).toUpperCase(),
      });
    }
  };

  return (
    <RowDrawer title="Tạo lệnh xuất hàng" pending={action.pending} onClose={onCancel}>
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <CommandNotice notice={action.notice} />
        <fieldset disabled={action.pending} className="space-y-3">
          <div>
            <label htmlFor="ro-consignee" className={LABEL}>
              Chủ hàng*
            </label>
            <select
              id="ro-consignee"
              value={values.consigneeId}
              disabled={isPortal}
              onChange={(e) => setValues({ ...values, consigneeId: e.target.value })}
              className={FIELD}
            >
              <option value="">-- Chọn chủ hàng --</option>
              {consignees
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            {errors.consigneeId && <p className={ERROR}>{errors.consigneeId}</p>}
          </div>

          <div>
            <label htmlFor="ro-reference" className={LABEL}>
              Số tham chiếu
            </label>
            <input
              id="ro-reference"
              type="text"
              maxLength={RELEASE_ORDER_REFERENCE_MAX}
              value={values.referenceNumber}
              onChange={(e) => setValues({ ...values, referenceNumber: e.target.value })}
              className={FIELD}
            />
            {errors.referenceNumber && <p className={ERROR}>{errors.referenceNumber}</p>}
          </div>

          <div>
            <label htmlFor="ro-valid-until" className={LABEL}>
              Hiệu lực đến
            </label>
            <input
              id="ro-valid-until"
              type="datetime-local"
              value={values.validUntil}
              onChange={(e) => setValues({ ...values, validUntil: e.target.value })}
              className={FIELD}
            />
            {errors.validUntil && <p className={ERROR}>{errors.validUntil}</p>}
          </div>

          <div>
            <label htmlFor="ro-notes" className={LABEL}>
              Ghi chú
            </label>
            <textarea
              id="ro-notes"
              maxLength={RELEASE_ORDER_NOTES_MAX}
              value={values.notes}
              onChange={(e) => setValues({ ...values, notes: e.target.value })}
              className={FIELD}
              rows={3}
            />
            {errors.notes && <p className={ERROR}>{errors.notes}</p>}
          </div>

          <div>
            <label htmlFor="ro-containers" className={LABEL}>
              Danh sách container*
            </label>
            <textarea
              id="ro-containers"
              required
              placeholder="Mỗi dòng một số container"
              value={values.containers}
              onChange={(e) => setValues({ ...values, containers: e.target.value })}
              className={`${FIELD} font-mono`}
              rows={5}
            />
            {errors.containers && (
              <p className={ERROR} style={{ whiteSpace: 'pre-line' }}>
                {errors.containers}
              </p>
            )}
          </div>
        </fieldset>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            disabled={action.pending}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-600 disabled:opacity-50"
          >
            Huỷ
          </button>
          <button
            type="submit"
            disabled={action.pending}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {action.pending ? 'Đang lưu…' : 'Tạo lệnh xuất'}
          </button>
        </div>
      </form>
    </RowDrawer>
  );
}
