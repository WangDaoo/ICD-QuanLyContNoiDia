// apps/web/src/components/data-table/RowDrawer.tsx
import React, { useId } from 'react';
import { ModalOverlay } from '../ModalOverlay';

export interface RowDrawerProps {
  title: string;
  onClose: () => void;
  pending?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function RowDrawer({ title, onClose, pending = false, children, footer }: RowDrawerProps) {
  const titleId = useId();
  return (
    <ModalOverlay
      aria-labelledby={titleId}
      onClose={onClose}
      pending={pending}
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
    >
      <section className="ml-auto flex h-full w-full max-w-xl flex-col bg-white shadow-xl">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h3 id={titleId} className="text-base font-semibold text-slate-900">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40"
          >
            Đóng
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">{footer}</footer>}
      </section>
    </ModalOverlay>
  );
}
