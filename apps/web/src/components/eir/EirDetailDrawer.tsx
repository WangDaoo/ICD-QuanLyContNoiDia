// apps/web/src/components/eir/EirDetailDrawer.tsx
import React, { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { eirService, type EirDetail } from '../../services/api/eir.service';
import { RowDrawer } from '../data-table/RowDrawer';
import { toTableError } from '../data-table/table-query';
import { EirDetailBody } from './EirDetailBody';
import { eirCode } from './eir-labels';

export interface EirDetailDrawerProps {
  eirId: string;
  /** Skips the fetch (e.g. right after the record was created). Mount with `key={eirId}`. */
  initialDetail?: EirDetail;
  onClose: () => void;
  onPrint: (detail: EirDetail) => void;
  onShowContainerHistory?: (containerNumber: string) => void;
}

export function EirDetailDrawer({ eirId, initialDetail, onClose, onPrint, onShowContainerHistory }: EirDetailDrawerProps) {
  const [detail, setDetail] = useState<EirDetail | null>(initialDetail ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDetail) return;
    let cancelled = false;
    eirService.getEir(eirId).then(
      (result) => {
        if (!cancelled) setDetail(result);
      },
      (reason: unknown) => {
        if (!cancelled) setError(toTableError(reason).message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [eirId, initialDetail]);

  const footer = detail ? (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={() => onPrint(detail)}
        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        <Printer className="h-4 w-4" aria-hidden="true" />
        In biên bản
      </button>
    </div>
  ) : undefined;

  return (
    <RowDrawer title={detail ? `Biên bản ${eirCode(detail.id)}` : 'Biên bản EIR'} onClose={onClose} footer={footer}>
      {error ? (
        <p role="alert" className="rounded border border-rose-200 bg-rose-50 p-2 text-sm text-rose-700">
          {error}
        </p>
      ) : detail ? (
        <EirDetailBody detail={detail} onShowContainerHistory={onShowContainerHistory} />
      ) : (
        <p className="text-sm text-slate-500">Đang tải…</p>
      )}
    </RowDrawer>
  );
}
