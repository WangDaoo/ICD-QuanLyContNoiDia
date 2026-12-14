// apps/web/src/components/movement-orders/MovementOrderCreateForm.tsx
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { ContainerVisit, MovementOrder } from '../../types';
import { CommandNotice, useCommandAction } from '../useCommandAction';

export const MOVEMENT_ORDER_CREATE_EMPTY = 'Không có container nào đủ điều kiện tạo lệnh.';

/** Trả danh sách visit PENDING chưa có lệnh đang hoạt động (status ≠ CANCELLED). */
export function eligibleMovementOrderVisits(
  containerVisits: readonly ContainerVisit[],
  movementOrders: readonly MovementOrder[],
  search: string,
): ContainerVisit[] {
  const s = search.trim().toLowerCase();
  return containerVisits.filter((visit) => {
    if (visit.state !== 'PENDING') return false;
    if (movementOrders.some((o) => o.containerVisitId === visit.id && o.status !== 'CANCELLED'))
      return false;
    if (!s) return true;
    return (
      visit.containerNumber.toLowerCase().includes(s) ||
      visit.manifestNo.toLowerCase().includes(s) ||
      visit.hblNumber.toLowerCase().includes(s)
    );
  });
}

export interface MovementOrderCreateFormProps {
  onCreated: (containerNumber: string) => void;
  onCancel: () => void;
}

export function MovementOrderCreateForm({ onCreated, onCancel }: MovementOrderCreateFormProps) {
  const { containerVisits, movementOrders, createMovementOrder } = useApp();
  const action = useCommandAction();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const eligible = eligibleMovementOrderVisits(containerVisits, movementOrders, search);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedId || action.pending) return;
    const visit = containerVisits.find((v) => v.id === selectedId);
    if (!visit) return;
    const result = await action.run(() => createMovementOrder(selectedId));
    if (result?.success) {
      onCreated(visit.containerNumber);
    }
    // Lỗi: action.notice chứa thông báo; form giữ nguyên.
  };

  return (
    <form noValidate onSubmit={(event) => void handleCreate(event)} className="space-y-3 text-sm">
      <CommandNotice notice={action.notice} />
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1">
          Tìm container, manifest, HBL
        </label>
        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
          placeholder="Tìm container, manifest, HBL"
        />
      </div>
      <fieldset disabled={action.pending} className="space-y-1">
        {eligible.length === 0 ? (
          <p className="text-sm text-slate-500">{MOVEMENT_ORDER_CREATE_EMPTY}</p>
        ) : (
          eligible.map((visit) => (
            <label
              key={visit.id}
              className="flex cursor-pointer items-start gap-2 rounded border border-slate-200 p-2 text-sm hover:bg-slate-50"
            >
              <input
                type="radio"
                name="movement-order-visit"
                value={visit.id}
                checked={selectedId === visit.id}
                onChange={() => setSelectedId(visit.id)}
                className="mt-0.5 shrink-0"
              />
              <span className="min-w-0">
                <span className="font-mono font-semibold">{visit.containerNumber}</span>
                {visit.manifestNo && (
                  <span className="ml-2 text-slate-500">manifest {visit.manifestNo}</span>
                )}
                {visit.hblNumber && (
                  <span className="ml-2 text-slate-500">HBL {visit.hblNumber}</span>
                )}
                {visit.consigneeName && (
                  <span className="ml-2 text-slate-500">{visit.consigneeName}</span>
                )}
              </span>
            </label>
          ))
        )}
      </fieldset>
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={action.pending}
          className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
        >
          Huỷ
        </button>
        <button
          type="submit"
          disabled={action.pending || !selectedId}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {action.pending ? 'Đang tạo…' : 'Tạo'}
        </button>
      </div>
    </form>
  );
}
