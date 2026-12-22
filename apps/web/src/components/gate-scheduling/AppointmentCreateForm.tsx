// apps/web/src/components/gate-scheduling/AppointmentCreateForm.tsx
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { executeOperation } from '../../services/api/operation';
import { releaseOrdersService, type ReleaseOrder } from '../../services/api/release-orders.service';
import { truckAppointmentsService } from '../../services/api/truck-appointments.service';
import { hasWebPermission } from '../../services/permissions';
import { RowDrawer } from '../data-table/RowDrawer';
import { CommandNotice, useCommandAction } from '../useCommandAction';
import { FormErrors, useFormValidation } from '../useFormValidation';
import {
  EMPTY_APPOINTMENT_FORM,
  buildAppointmentPayload,
  releaseOrderOptionLabel,
  type AppointmentFormValues,
} from './appointment-form';

const LABEL = 'block font-semibold text-slate-700 mb-1';
const FIELD = 'w-full px-3 py-2 border border-slate-300 rounded-lg';

const DIRECTION_OPTIONS = [
  { value: 'IN', label: 'Xe vào', activeClass: 'bg-emerald-50 border-emerald-600 text-emerald-800' },
  { value: 'OUT', label: 'Xe ra', activeClass: 'bg-blue-50 border-blue-600 text-blue-800' },
] as const;

export interface AppointmentCreateFormProps {
  onClose: () => void;
  /** Called after the API confirms; the parent closes the drawer, shows a notice and reloads. */
  onCreated: (message: string) => void;
}

export function AppointmentCreateForm({ onClose, onCreated }: AppointmentCreateFormProps) {
  const { currentUser } = useApp();
  const action = useCommandAction();
  const validation = useFormValidation();
  const [values, setValues] = useState<AppointmentFormValues>(EMPTY_APPOINTMENT_FORM);
  const [formError, setFormError] = useState('');
  const [releaseOrders, setReleaseOrders] = useState<ReleaseOrder[]>([]);
  const [releaseOrderError, setReleaseOrderError] = useState('');
  const canReadReleaseOrders = hasWebPermission(currentUser, 'release_order.read');
  const isOut = values.direction === 'OUT';

  // Same source as the old form: authorized release orders, loaded once the user picks "Xe ra".
  useEffect(() => {
    if (!isOut || !canReadReleaseOrders) return;
    let cancelled = false;
    releaseOrdersService
      .findMany({ status: 'AUTHORIZED', pageSize: 100 })
      .then((page) => {
        if (cancelled) return;
        setReleaseOrders(page.data ?? []);
        setReleaseOrderError('');
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setReleaseOrderError(reason instanceof Error ? reason.message : 'Không tải được danh sách lệnh xuất hàng.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOut, canReadReleaseOrders]);

  const set = <K extends keyof AppointmentFormValues>(key: K, value: AppointmentFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const close = () => {
    if (!action.isPending()) onClose();
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    action.clear();
    if (
      !hasWebPermission(currentUser, 'truck_appointment.manage') ||
      action.isPending() ||
      !validation.validate(event.currentTarget)
    )
      return;
    const built = buildAppointmentPayload(values);
    if (!built.ok) {
      setFormError(built.message);
      return;
    }
    setFormError('');
    const payload = built.payload;
    const result = await action.run(() =>
      executeOperation(() => truckAppointmentsService.create(payload), async () => undefined),
    );
    if (result?.success) onCreated('Đã tạo lịch hẹn.');
  };

  return (
    <RowDrawer title="Đặt lịch mới" pending={action.pending} onClose={close}>
      <form noValidate onSubmit={(event) => void handleCreate(event)} className="space-y-3 text-xs">
        <FormErrors errors={validation.errors} />
        <CommandNotice notice={action.notice} />
        {formError && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
            {formError}
          </p>
        )}
        <fieldset disabled={action.pending} className="space-y-3">
          <div role="group" aria-label="Chiều lịch hẹn" className="grid grid-cols-2 gap-2">
            {DIRECTION_OPTIONS.map((option) => {
              const active = values.direction === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setValues((c) => ({
                      ...c,
                      direction: option.value,
                      releaseOrderId: option.value === 'OUT' ? c.releaseOrderId : '',
                    }))
                  }
                  className={`py-2 rounded-lg font-bold border transition ${active ? option.activeClass : 'border-slate-200 text-slate-600'}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="appointment-slot-start" className={LABEL}>
                Từ giờ *
              </label>
              <input
                id="appointment-slot-start"
                type="datetime-local"
                required
                value={values.slotStart}
                onChange={(event) => set('slotStart', event.target.value)}
                className={FIELD}
                {...validation.props('appointment-slot-start')}
              />
            </div>
            <div>
              <label htmlFor="appointment-slot-end" className={LABEL}>
                Đến giờ *
              </label>
              <input
                id="appointment-slot-end"
                type="datetime-local"
                required
                value={values.slotEnd}
                onChange={(event) => set('slotEnd', event.target.value)}
                className={FIELD}
                {...validation.props('appointment-slot-end')}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="appointment-plate" className={LABEL}>
                Biển số xe
              </label>
              <input
                id="appointment-plate"
                type="text"
                maxLength={20}
                value={values.plateNumber}
                onChange={(event) => set('plateNumber', event.target.value)}
                className={`${FIELD} uppercase`}
                {...validation.props('appointment-plate')}
              />
            </div>
            <div>
              <label htmlFor="appointment-container" className={LABEL}>
                Số container
              </label>
              <input
                id="appointment-container"
                type="text"
                maxLength={15}
                value={values.containerNumber}
                onChange={(event) => set('containerNumber', event.target.value)}
                className={`${FIELD} font-mono uppercase`}
                {...validation.props('appointment-container')}
              />
            </div>
          </div>
          {isOut &&
            (canReadReleaseOrders ? (
              <div>
                <label htmlFor="appointment-release-order" className={LABEL}>
                  Lệnh xuất hàng
                </label>
                <select
                  id="appointment-release-order"
                  value={values.releaseOrderId}
                  onChange={(event) => set('releaseOrderId', event.target.value)}
                  className={FIELD}
                  {...validation.props('appointment-release-order')}
                >
                  <option value="">Không chọn</option>
                  {releaseOrders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {releaseOrderOptionLabel(order)}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-slate-500">
                  Chỉ liệt kê lệnh xuất hàng đã duyệt. Lịch hẹn xe ra cần số container hoặc lệnh xuất hàng.
                </p>
                {releaseOrderError && (
                  <p role="alert" className="mt-1 text-rose-700">
                    {releaseOrderError}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-slate-500">
                Tài khoản không xem được lệnh xuất hàng; nhập số container cho lịch hẹn xe ra.
              </p>
            ))}
          <div>
            <label htmlFor="appointment-notes" className={LABEL}>
              Ghi chú
            </label>
            <textarea
              id="appointment-notes"
              rows={2}
              maxLength={1000}
              value={values.notes}
              onChange={(event) => set('notes', event.target.value)}
              className={FIELD}
              {...validation.props('appointment-notes')}
            />
          </div>
        </fieldset>
        <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            disabled={action.pending}
            onClick={close}
            className="px-4 py-2 border border-slate-300 rounded-lg text-slate-600"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={action.pending}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700"
          >
            {action.pending ? 'Đang lưu…' : 'Tạo lịch hẹn'}
          </button>
        </div>
      </form>
    </RowDrawer>
  );
}
