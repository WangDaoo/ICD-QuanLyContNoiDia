// apps/web/src/components/eir/EirDetailBody.tsx
import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import { formatVietnamDateTime } from '../../lib/time';
import type { EirDetail } from '../../services/api/eir.service';
import { ContainerDiagram, buildFaceSummaries } from '../yard/ContainerDiagram';
import { ConditionChip, EIR_TYPE_LABELS, SEAL_STATUS_LABELS, eirCode, faceLabel, severityChipClass } from './eir-labels';

const LABEL = 'text-xs font-semibold uppercase tracking-wide text-slate-400';
const COLLAPSED_DAMAGES = 3;

export interface EirDetailBodyProps {
  detail: EirDetail;
  /** Shows every EIR of this container in the table (spec §2.3). */
  onShowContainerHistory?: (containerNumber: string) => void;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={LABEL}>{label}</span>
      {children}
    </div>
  );
}

export function EirDetailBody({ detail, onShowContainerHistory }: EirDetailBodyProps) {
  const [showAll, setShowAll] = useState(false);
  const faceSummaries = buildFaceSummaries(detail.damages.map((d) => ({ face: d.face, severity: d.severity })));
  const damages = showAll ? detail.damages : detail.damages.slice(0, COLLAPSED_DAMAGES);
  const { containerNumber } = detail;

  return (
    <div className="space-y-4">
      <div className="space-y-2 text-sm">
        <Field label="Mã EIR">
          <span className="font-mono font-semibold text-slate-900">{eirCode(detail.id)}</span>
        </Field>
        <Field label="Container">
          <span className="font-mono font-semibold text-slate-900">{containerNumber ?? '—'}</span>
        </Field>
        <Field label="Loại EIR">
          <span className="text-slate-700">{EIR_TYPE_LABELS[detail.eirType]}</span>
        </Field>
        <Field label="Tình trạng">
          <ConditionChip code={detail.conditionCode} />
        </Field>
        <Field label="Trạng thái chì">
          <span className="text-slate-700">{SEAL_STATUS_LABELS[detail.sealStatus]}</span>
        </Field>
        {detail.sealNumber && (
          <Field label="Số chì">
            <span className="font-mono text-slate-700">{detail.sealNumber}</span>
          </Field>
        )}
        <Field label="Nhân viên">
          <span className="text-slate-700">{detail.createdByName ?? '—'}</span>
        </Field>
        <Field label="Thời gian">
          <span className="text-xs text-slate-700">{formatVietnamDateTime(detail.createdAt)}</span>
        </Field>
        {detail.overallNotes && (
          <div className="mt-2">
            <span className={`${LABEL} mb-1 block`}>Ghi chú</span>
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">{detail.overallNotes}</p>
          </div>
        )}
      </div>

      <div>
        <span className={`${LABEL} mb-2 block`}>{`Sơ đồ 6 mặt container (${detail.damages.length} hư hỏng)`}</span>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <ContainerDiagram damages={faceSummaries} width={336} />
        </div>
      </div>

      {detail.damages.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className={LABEL}>Danh sách hư hỏng</span>
            {detail.damages.length > COLLAPSED_DAMAGES && (
              <button
                type="button"
                className="text-xs text-blue-600 hover:underline"
                onClick={() => setShowAll((value) => !value)}
              >
                {showAll ? 'Rút gọn' : `Xem tất cả ${detail.damages.length} hư hỏng`}
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {damages.map((d) => (
              <li key={d.id} className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">{faceLabel(d.face)}</span>
                  {d.severity != null && (
                    <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${severityChipClass(d.severity)}`}>
                      {`Mức ${d.severity}`}
                    </span>
                  )}
                </div>
                {(d.cedexComponent || d.cedexDamageCode) && (
                  <div className="font-mono text-slate-500">
                    {`CEDEX: ${[d.cedexComponent, d.cedexDamageCode, d.cedexRepairCode].filter(Boolean).join(' / ')}`}
                  </div>
                )}
                {d.position && <div className="text-slate-500">{`Vị trí: ${d.position}`}</div>}
                {d.notes && <div className="italic text-slate-500">{d.notes}</div>}
                {d.photoUrl && (
                  <a href={d.photoUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                    Xem ảnh
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {detail.pdfUrl && (
        <a
          href={detail.pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
        >
          <Printer className="h-3 w-3" aria-hidden="true" />
          Tải PDF EIR
        </a>
      )}

      {onShowContainerHistory && containerNumber && (
        <div className="border-t border-slate-100 pt-2">
          <button
            type="button"
            className="text-xs text-blue-600 hover:underline"
            onClick={() => onShowContainerHistory(containerNumber)}
          >
            Xem tất cả biên bản của container này →
          </button>
        </div>
      )}
    </div>
  );
}
