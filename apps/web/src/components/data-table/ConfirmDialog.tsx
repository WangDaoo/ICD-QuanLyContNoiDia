// apps/web/src/components/data-table/ConfirmDialog.tsx
import React, { useId, useState } from 'react';
import { ModalOverlay } from '../ModalOverlay';

export interface ConfirmDialogInput {
  label: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  initialValue?: string;
  /** Mặc định 'text'; bị bỏ qua khi multiline. */
  type?: 'text' | 'datetime-local';
  /** Trả về chuỗi lỗi để chặn xác nhận; null = hợp lệ. Nhận giá trị đã trim. */
  validate?: (value: string) => string | null;
}

/**
 * Kiểm tra lỗi input xác nhận — thuần hàm.
 * Thứ tự: required trước, rồi validate.
 */
export function confirmInputError(
  input: ConfirmDialogInput | undefined,
  value: string,
): string | null {
  const trimmed = value.trim();
  if (input?.required && !trimmed) {
    return `Vui lòng nhập ${input.label.toLowerCase()}.`;
  }
  return input?.validate?.(trimmed) ?? null;
}

/**
 * Hộp thoại xác nhận với ô nhập lý do tuỳ chọn.
 *
 * Component giữ trạng thái ô nhập cho đến khi unmount. Mount có điều kiện
 * hoặc dùng prop `key` cho từng mục để reset giữa các lần dùng.
 */
export interface ConfirmDialogProps {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  tone?: 'default' | 'danger';
  input?: ConfirmDialogInput;
  pending?: boolean;
  /** Nhận giá trị đã trim ('' khi không có input). */
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

const FIELD = 'mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm';

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  tone = 'default',
  input,
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const inputId = useId();
  const [value, setValue] = useState(input?.initialValue ?? '');
  const [error, setError] = useState('');

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const msg = confirmInputError(input, value);
    if (msg) {
      setError(msg);
      return;
    }
    onConfirm(value.trim());
  };

  const change = (next: string) => {
    setValue(next);
    if (error) setError('');
  };

  const confirmTone = tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700';

  return (
    <ModalOverlay
      aria-labelledby={titleId}
      onClose={onCancel}
      pending={pending}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4"
    >
      <form onSubmit={submit} noValidate className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl">
        <h3 id={titleId} className="text-base font-semibold text-slate-900">
          {title}
        </h3>
        <div className="mt-2 text-sm text-slate-700">{message}</div>
        {input && (
          <div className="mt-3">
            <label htmlFor={inputId} className="block text-xs font-semibold text-slate-600">
              {input.label}
              {input.required ? '*' : ''}
            </label>
            {input.multiline ? (
              <textarea
                id={inputId}
                value={value}
                maxLength={input.maxLength}
                rows={3}
                onChange={(event) => change(event.target.value)}
                className={FIELD}
              />
            ) : (
              <input
                id={inputId}
                type={input.type}
                value={value}
                maxLength={input.type === 'datetime-local' ? undefined : input.maxLength}
                onChange={(event) => change(event.target.value)}
                className={FIELD}
              />
            )}
            {error && (
              <p role="alert" className="mt-1 text-xs text-rose-600">
                {error}
              </p>
            )}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
          >
            Quay lại
          </button>
          <button
            type="submit"
            disabled={pending}
            className={`rounded px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60 ${confirmTone}`}
          >
            {pending ? 'Đang xử lý…' : confirmLabel}
          </button>
        </div>
      </form>
    </ModalOverlay>
  );
}
