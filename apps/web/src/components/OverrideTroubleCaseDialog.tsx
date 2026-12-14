import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ModalOverlay } from './ModalOverlay';
import {
  CHECKPOINT_STAGE_LABELS,
  OVERRIDE_REASON_MAX_LENGTH,
  OVERRIDE_REASON_MIN_LENGTH,
  checkpointLabel,
  isValidOverrideReason,
  type TroubleCaseDto,
} from '../services/workflow';

interface OverrideTroubleCaseDialogProps {
  troubleCase: TroubleCaseDto;
  containerNumber: string;
  pending: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN');
}

export function OverrideTroubleCaseDialog({
  troubleCase,
  containerNumber,
  pending,
  error,
  onCancel,
  onConfirm,
}: OverrideTroubleCaseDialogProps) {
  const [reason, setReason] = useState('');
  const trimmedLength = reason.trim().length;
  const valid = isValidOverrideReason(reason);
  const counter =
    trimmedLength < OVERRIDE_REASON_MIN_LENGTH
      ? `Còn thiếu ${OVERRIDE_REASON_MIN_LENGTH - trimmedLength} ký tự`
      : `${trimmedLength}/${OVERRIDE_REASON_MAX_LENGTH} ký tự`;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || pending) return;
    onConfirm(reason.trim());
  };

  return (
    <ModalOverlay
      aria-labelledby="override-case-title"
      pending={pending}
      onClose={() => {
        if (!pending) onCancel();
      }}
      className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
    >
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 text-xs shadow-xl"
      >
        <h3 id="override-case-title" className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <ShieldCheck className="h-4 w-4 text-violet-600" aria-hidden="true" />
          Duyệt vượt chốt chặn
        </h3>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-slate-500">Container</dt>
          <dd className="font-semibold text-slate-800">{containerNumber}</dd>
          <dt className="text-slate-500">Chốt</dt>
          <dd className="font-semibold text-slate-800">{checkpointLabel(troubleCase.checkpointCode)}</dd>
          <dt className="text-slate-500">Tại</dt>
          <dd className="text-slate-800">{CHECKPOINT_STAGE_LABELS[troubleCase.stage]}</dd>
          <dt className="text-slate-500">Mở lúc</dt>
          <dd className="text-slate-800">
            {`${formatDateTime(troubleCase.openedAt)}${troubleCase.openedBy ? ` · ${troubleCase.openedBy.fullName}` : ''}`}
          </dd>
        </dl>

        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
          Duyệt vượt chỉ áp dụng cho một lần đi qua chốt này. Lý do và người duyệt được ghi vào nhật ký sự kiện của
          container.
        </p>

        <div className="space-y-1">
          <label htmlFor="override-case-reason" className="font-semibold text-slate-700">
            Lý do duyệt vượt
          </label>
          <textarea
            id="override-case-reason"
            value={reason}
            maxLength={OVERRIDE_REASON_MAX_LENGTH}
            rows={4}
            disabled={pending}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ví dụ: Khách hàng đã gửi lịch hẹn qua email, điều độ xác nhận cho vào."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50"
          />
          <p className={valid ? 'text-slate-400' : 'text-amber-700'}>{counter}</p>
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={!valid || pending}
            className="rounded-lg bg-violet-600 px-3 py-2 font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {pending ? 'Đang duyệt…' : 'Xác nhận duyệt vượt'}
          </button>
        </div>
      </form>
    </ModalOverlay>
  );
}
