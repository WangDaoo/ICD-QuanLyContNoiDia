// apps/web/src/components/data-table/TableNotice.tsx
import { useEffect, useRef } from 'react';

export const NOTICE_AUTO_HIDE_MS = 6000;

export type NoticeTone = 'success' | 'error' | 'info';

export interface TableNoticeProps {
  tone: NoticeTone;
  message: string;
  /** Called when the notice should close. No stability requirement — the component uses a latest-ref internally. */
  onClose: () => void;
  action?: { label: string; onClick: () => void };
}

const NOTICE_TONE_CLASS: Record<NoticeTone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  error: 'border-rose-200 bg-rose-50 text-rose-800',
  info: 'border-sky-200 bg-sky-50 text-sky-800',
};

export function TableNotice({ tone, message, onClose, action }: TableNoticeProps) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (tone !== 'success') return;
    const timer = window.setTimeout(() => onCloseRef.current(), NOTICE_AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [tone, message]);

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${NOTICE_TONE_CLASS[tone]}`}
    >
      <p>{message}</p>
      <div className="flex shrink-0 items-center gap-2">
        {action && (
          <button type="button" onClick={action.onClick} className="font-semibold underline">
            {action.label}
          </button>
        )}
        <button type="button" aria-label="Đóng thông báo" onClick={onClose} className="px-1 leading-none">
          ×
        </button>
      </div>
    </div>
  );
}
