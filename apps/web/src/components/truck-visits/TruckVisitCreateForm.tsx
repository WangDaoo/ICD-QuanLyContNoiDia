// apps/web/src/components/truck-visits/TruckVisitCreateForm.tsx
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { TruckVisitType } from '../../services/mappers/truck-visit-row.mapper';
import { hasWebPermission } from '../../services/permissions';
import { RowDrawer } from '../data-table/RowDrawer';
import { CommandNotice, useCommandAction } from '../useCommandAction';
import { FormErrors, useFormValidation } from '../useFormValidation';

const LABEL = 'block font-semibold text-slate-700 mb-1';
const FIELD = 'w-full px-3 py-2 border border-slate-300 rounded-lg';

const TYPE_OPTIONS: readonly { value: TruckVisitType; label: string; activeClass: string }[] = [
  {
    value: 'GATE_IN',
    label: 'Vào cổng (Gate-in)',
    activeClass: 'bg-emerald-50 border-emerald-600 text-emerald-800',
  },
  {
    value: 'GATE_OUT',
    label: 'Ra cổng (Gate-out)',
    activeClass: 'bg-blue-50 border-blue-600 text-blue-800',
  },
];

/** Notice text after a create succeeds; names the trip so the user can find it in the list. */
export function createdTruckVisitMessage(data: unknown): string {
  const code = typeof data === 'object' && data !== null ? (data as { visitCode?: unknown }).visitCode : undefined;
  return typeof code === 'string' && code ? `Đã tạo chuyến xe ${code}.` : 'Đã tạo chuyến xe.';
}

export interface TruckVisitCreateFormProps {
  /** Prefill from `/app/truck-visits?visitId=<containerVisitId>` (spec §4.4). */
  initialContainerNumber?: string;
  onClose: () => void;
  /** Called after the API confirms; the parent closes the drawer, shows a notice and reloads. */
  onCreated: (message: string) => void;
}

export function TruckVisitCreateForm({
  initialContainerNumber,
  onClose,
  onCreated,
}: TruckVisitCreateFormProps) {
  const { currentUser, createTruckVisit, transporters } = useApp();
  const action = useCommandAction();
  const validation = useFormValidation();
  const [type, setType] = useState<TruckVisitType>('GATE_IN');
  const [plate, setPlate] = useState('');
  const [driver, setDriver] = useState('');
  const [phone, setPhone] = useState('');
  const [transporterId, setTransporterId] = useState('');
  const [selectedConts, setSelectedConts] = useState(initialContainerNumber ?? '');

  const close = () => {
    if (!action.isPending()) onClose();
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !hasWebPermission(currentUser, 'truck_visit.create') ||
      action.isPending() ||
      !validation.validate(event.currentTarget)
    )
      return;
    const result = await action.run(() =>
      createTruckVisit({
        visitType: type,
        vehiclePlate: plate.trim().toUpperCase(),
        driverName: driver.trim(),
        driverPhone: phone.trim(),
        // createTruckVisit resolves this by id or name; an id from the master list always matches.
        transporterName: transporterId || undefined,
        containerNumbers: [selectedConts.trim().toUpperCase()],
        gateLane: undefined,
      }),
    );
    if (result?.success) onCreated(createdTruckVisitMessage(result.data));
  };

  return (
    <RowDrawer title="Tạo Lịch hẹn Chuyến xe (Truck Visit)" pending={action.pending} onClose={close}>
      <form noValidate onSubmit={handleCreate} className="space-y-3 text-xs">
        <FormErrors errors={validation.errors} />
        <CommandNotice notice={action.notice} />
        <fieldset disabled={action.pending} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {TYPE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={type === option.value}
                onClick={() => setType(option.value)}
                className={`py-2 rounded-lg font-bold border transition ${
                  type === option.value ? option.activeClass : 'border-slate-200 text-slate-600'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="truck-visits-plate" className={LABEL}>
              Biển số đầu kéo*
            </label>
            <input
              id="truck-visits-plate"
              type="text"
              required
              value={plate}
              onChange={(event) => setPlate(event.target.value)}
              className={`${FIELD} uppercase`}
              {...validation.props('truck-visits-plate')}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="truck-visits-driver" className={LABEL}>
                Tên tài xế*
              </label>
              <input
                id="truck-visits-driver"
                type="text"
                required
                value={driver}
                onChange={(event) => setDriver(event.target.value)}
                className={FIELD}
                {...validation.props('truck-visits-driver')}
              />
            </div>
            <div>
              <label htmlFor="truck-visits-phone" className={LABEL}>
                Số điện thoại*
              </label>
              <input
                id="truck-visits-phone"
                type="text"
                required
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className={FIELD}
                {...validation.props('truck-visits-phone')}
              />
            </div>
          </div>
          <div>
            <label htmlFor="truck-visits-transporter" className={LABEL}>
              Hãng vận tải (Transporter)
            </label>
            <select
              id="truck-visits-transporter"
              value={transporterId}
              onChange={(event) => setTransporterId(event.target.value)}
              className={FIELD}
              {...validation.props('truck-visits-transporter')}
            >
              <option value="">— Không chọn —</option>
              {transporters
                .filter((transporter) => transporter.active)
                .map((transporter) => (
                  <option key={transporter.id} value={transporter.id}>
                    {transporter.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="truck-visits-selected-conts" className={LABEL}>
              Số Container gắn chuyến*
            </label>
            <input
              id="truck-visits-selected-conts"
              type="text"
              required
              value={selectedConts}
              onChange={(event) => setSelectedConts(event.target.value)}
              className={`${FIELD} font-mono uppercase`}
              {...validation.props('truck-visits-selected-conts')}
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
            {action.pending ? 'Đang lưu…' : 'Lưu Chuyến Xe'}
          </button>
        </div>
      </form>
    </RowDrawer>
  );
}
