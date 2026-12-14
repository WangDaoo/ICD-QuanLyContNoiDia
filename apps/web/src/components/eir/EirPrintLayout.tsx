// apps/web/src/components/eir/EirPrintLayout.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import type { EirDetail } from '../../services/api/eir.service';
import { ContainerDiagram, buildFaceSummaries } from '../yard/ContainerDiagram';
import { CONDITION_LABELS, EIR_TYPE_LABELS, SEAL_STATUS_LABELS, eirCode, faceLabel } from './eir-labels';

const CELL = 'border border-slate-300 p-2';

export function eirPrintTitle(eirType: EirDetail['eirType']): string {
  return eirType === 'SURVEY' ? 'BIÊN BẢN GIÁM ĐỊNH CONTAINER' : 'BIÊN BẢN TIẾP NHẬN CONTAINER (EIR)';
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="font-semibold">{`${label}:`}</span> {children}
    </div>
  );
}

export function EirPrintLayout({ detail }: { detail: EirDetail }) {
  const faceSummaries = buildFaceSummaries(detail.damages.map((d) => ({ face: d.face, severity: d.severity })));

  return (
    <div className="mx-auto max-w-2xl p-8 font-sans text-sm">
      <div className="mb-6 text-center">
        <h1 className="text-xl font-bold uppercase tracking-wide">{eirPrintTitle(detail.eirType)}</h1>
        <p className="mt-1 text-slate-500">Equipment Interchange Receipt</p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-x-8 gap-y-2 rounded-lg border border-slate-300 p-4">
        <Item label="Mã biên bản">
          <span className="font-mono">{eirCode(detail.id)}</span>
        </Item>
        <Item label="Container">
          <span className="font-mono">{detail.containerNumber ?? '—'}</span>
        </Item>
        <Item label="Loại EIR">{EIR_TYPE_LABELS[detail.eirType]}</Item>
        <Item label="Tình trạng">{CONDITION_LABELS[detail.conditionCode]}</Item>
        <Item label="Trạng thái chì">{SEAL_STATUS_LABELS[detail.sealStatus]}</Item>
        {detail.sealNumber && (
          <Item label="Số chì">
            <span className="font-mono">{detail.sealNumber}</span>
          </Item>
        )}
        <Item label="Nhân viên">{detail.createdByName ?? '—'}</Item>
        <Item label="Thời gian">{formatVietnamDateTime(detail.createdAt)}</Item>
      </div>

      {detail.overallNotes && (
        <div className="mb-4 rounded-lg border border-slate-300 p-3">
          <span className="font-semibold">Ghi chú: </span>
          {detail.overallNotes}
        </div>
      )}

      <div className="mb-6">
        <p className="mb-2 font-semibold">Sơ đồ 6 mặt container:</p>
        <ContainerDiagram damages={faceSummaries} width={420} />
      </div>

      {detail.damages.length > 0 && (
        <div>
          <p className="mb-2 font-semibold">{`Danh sách hư hỏng (${detail.damages.length}):`}</p>
          <table className="w-full border border-slate-300 text-xs">
            <thead className="bg-slate-100">
              <tr>
                <th className={`${CELL} text-left`}>Mặt</th>
                <th className={`${CELL} text-left`}>CEDEX</th>
                <th className={`${CELL} text-left`}>Vị trí</th>
                <th className={`${CELL} text-left`}>Mức độ</th>
                <th className={`${CELL} text-left`}>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {detail.damages.map((d) => (
                <tr key={d.id}>
                  <td className={CELL}>{faceLabel(d.face)}</td>
                  <td className={`${CELL} font-mono`}>
                    {[d.cedexComponent, d.cedexDamageCode, d.cedexRepairCode].filter(Boolean).join('/')}
                  </td>
                  <td className={CELL}>{d.position ?? '—'}</td>
                  <td className={CELL}>{d.severity ?? '—'}</td>
                  <td className={CELL}>{d.notes ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-12 grid grid-cols-2 gap-8 text-center">
        <div className="mt-8 border-t border-slate-400 pt-2">Nhân viên tiếp nhận</div>
        <div className="mt-8 border-t border-slate-400 pt-2">Đại diện chủ hàng / hãng tàu</div>
      </div>
    </div>
  );
}
