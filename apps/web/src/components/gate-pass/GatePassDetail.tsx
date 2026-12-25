// apps/web/src/components/gate-pass/GatePassDetail.tsx
import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'react-qr-code';
import { gatePassStatusMessage } from '../../lib/gate-pass';
import { formatVietnamDateTime } from '../../lib/time';
import { QR_TOKEN_MISSING, fetchGatePassQrToken } from '../../services/api/gate-pass-list.service';
import { containerSpecLabel, isPastExpiry, type GatePassRow } from '../../services/mappers/gate-pass-row.mapper';
import { RowDrawer } from '../data-table/RowDrawer';
import { toTableError } from '../data-table/table-query';
import { printGatePass } from './gate-pass-print';
import { gatePassStatusLabel } from './gate-passes-table';

export interface QrErrorState {
  message: string;
  retryable: boolean;
}

export function buildQrError(reason: unknown): QrErrorState {
  const status =
    typeof reason === 'object' && reason !== null ? (reason as { status?: unknown }).status : undefined;
  const retryable = status !== 409 && status !== 404;
  const message =
    reason instanceof Error && reason.message === QR_TOKEN_MISSING
      ? QR_TOKEN_MISSING
      : toTableError(reason).message;
  return { message, retryable };
}

type QrState =
  | { kind: 'loading' }
  | { kind: 'ready'; token: string; id: string }
  | ({ kind: 'error'; id: string } & QrErrorState);

export const QR_HIDDEN_NOTICE = 'QR chỉ hiển thị với phiếu còn hiệu lực và tài khoản có quyền phát hành.';
export const PRINT_BLOCKED = 'Trình duyệt đã chặn cửa sổ in. Cho phép cửa sổ bật lên rồi bấm In lại.';

export interface GatePassDetailProps {
  row: GatePassRow;
  /** `canViewGatePassQr` (Task 19): the QR API answers 409 for any other pass. */
  canViewQr: boolean;
  /** Fixed clock for tests; the view passes its ticking `now`. */
  now?: number;
  onClose: () => void;
  /** Set only for the pass scanned in this session with `canGateOut` (spec §6.2). */
  onGateOut?: () => void;
  /** The user may let trucks out but has not scanned this pass yet; the drawer then says how. */
  needsScan?: boolean;
  /**
   * Called once when the QR fetch returns 409 or 404, so the parent can reload the table
   * to reflect a stale row (e.g. the pass was cancelled since the page last loaded).
   */
  onStale?: () => void;
}

const BUTTON =
  'inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60';
const PRIMARY =
  'inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60';

export function GatePassDetail({ row, canViewQr, now = Date.now(), onClose, onGateOut, needsScan = false, onStale }: GatePassDetailProps) {
  const [qr, setQr] = useState<QrState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [printError, setPrintError] = useState('');
  const qrBox = useRef<HTMLDivElement>(null);
  const qrRegion = useRef<HTMLDivElement>(null);
  // Keep latest onStale in a ref so the effect does not re-run when the callback changes.
  const onStaleRef = useRef(onStale);
  useEffect(() => {
    onStaleRef.current = onStale;
  });

  // Reset print error when the displayed row changes.
  useEffect(() => {
    setPrintError('');
  }, [row.id]);

  useEffect(() => {
    if (!canViewQr) return;
    let current = true;
    setQr({ kind: 'loading' });
    fetchGatePassQrToken(row.id).then(
      (token) => {
        if (current) setQr({ kind: 'ready', token, id: row.id });
      },
      (reason: unknown) => {
        if (!current) return;
        const err = buildQrError(reason);
        setQr({ kind: 'error', id: row.id, ...err });
        if (!err.retryable) onStaleRef.current?.();
      },
    );
    return () => {
      current = false;
    };
  }, [row.id, canViewQr, attempt]);

  const pastExpiry = isPastExpiry(row, now);

  // Treat a ready QR from a different row as still loading (never show another row's QR).
  const qrDisplay: QrState =
    qr.kind === 'ready' && qr.id !== row.id ? { kind: 'loading' } : qr;

  const print = () => {
    if (qr.kind !== 'ready' || qr.id !== row.id) {
      setPrintError(PRINT_BLOCKED);
      return;
    }
    const svg = qrBox.current?.innerHTML ?? '';
    setPrintError(svg && printGatePass(row, svg) ? '' : PRINT_BLOCKED);
  };

  const spec = containerSpecLabel(row.containerSize, row.containerType);
  const fields: Array<[string, React.ReactNode]> = [
    ['Mã phiếu', <span className="font-mono">{row.code || '—'}</span>],
    [
      'Trạng thái',
      <>
        <span className={pastExpiry ? 'font-semibold text-rose-600' : 'font-semibold'}>
          {gatePassStatusLabel(row, now)}
        </span>
        <span className="block text-slate-500">{gatePassStatusMessage(pastExpiry ? 'EXPIRED' : row.status)}</span>
      </>,
    ],
    [
      'Container',
      <>
        <span className="font-mono">{row.containerNumber || '—'}</span>
        {spec && <span className="ml-2 text-slate-500">{spec}</span>}
      </>,
    ],
    ['Biển số', row.vehiclePlate || '—'],
    ['Người nhận', row.receiverName || '—'],
    ['CMND / CCCD', row.receiverIdNumber || '—'],
    ['Người cấp', row.issuedByName || '—'],
    ['Cấp lúc', formatVietnamDateTime(row.issuedAt)],
    ['Hết hạn', formatVietnamDateTime(row.expiresAt)],
    ['Dùng lúc', formatVietnamDateTime(row.usedAt)],
  ];

  return (
    <RowDrawer
      title={`Phiếu ${row.code}`}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          {needsScan && !onGateOut && row.status === 'ACTIVE' && !pastExpiry && (
            <p className="mr-auto text-xs text-slate-600">
              Muốn cho xe ra: đóng ngăn này rồi quét mã QR của phiếu ở ô &quot;Tra cứu phiếu ra cổng&quot;.
            </p>
          )}
          {canViewQr && !pastExpiry && (
            <button type="button" onClick={print} disabled={qrDisplay.kind !== 'ready'} className={BUTTON}>
              In
            </button>
          )}
          {onGateOut && row.status === 'ACTIVE' && !pastExpiry && (
            <button type="button" onClick={onGateOut} className={PRIMARY}>
              Xác nhận ra cổng
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <div
          ref={qrRegion}
          tabIndex={-1}
          className="flex min-h-[176px] items-center justify-center rounded border border-slate-200 bg-slate-50 p-2"
        >
          {!canViewQr ? (
            <p className="text-center text-slate-500">{QR_HIDDEN_NOTICE}</p>
          ) : qrDisplay.kind === 'loading' ? (
            <p role="status" className="text-slate-500">
              Đang tải mã QR…
            </p>
          ) : qrDisplay.kind === 'error' ? (
            <div role="alert" className="text-center text-rose-700">
              <p>{qrDisplay.message}</p>
              {qrDisplay.retryable && (
                <button
                  type="button"
                  onClick={() => {
                    setAttempt((value) => value + 1);
                    qrRegion.current?.focus();
                  }}
                  className="mt-2 font-semibold underline"
                >
                  Thử lại
                </button>
              )}
            </div>
          ) : (
            <div ref={qrBox} className="bg-white p-2">
              <QRCode value={qrDisplay.token} size={160} title="Mã QR phiếu ra cổng" />
            </div>
          )}
        </div>
        {printError && (
          <p role="alert" className="text-rose-700">
            {printError}
          </p>
        )}
        <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2">
          {fields.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="font-semibold text-slate-600">{label}</dt>
              <dd className="text-slate-800">{value}</dd>
            </React.Fragment>
          ))}
        </dl>
      </div>
    </RowDrawer>
  );
}
