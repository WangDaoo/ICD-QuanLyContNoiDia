// apps/web/src/components/truck-visits/GateInDrawer.tsx
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatVietnamDateTime } from '../../lib/time';
import { gateInService } from '../../services/api/gate-in.service';
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';
import { canAccessWebTab } from '../../services/permissions';
import { parseCheckpointFailure, type CheckpointFailure } from '../../services/workflow';
import { CheckpointFailureBanner } from '../CheckpointFailureBanner';
import { ConfirmDialog } from '../data-table/ConfirmDialog';
import { RowDrawer } from '../data-table/RowDrawer';
import { toTableError } from '../data-table/table-query';
import {
  gateInBlockFromContext,
  initialDraft,
  isDraftDirty,
  sealDiffers,
  toGateInPayload,
  validateGateInDraft,
  type GateInBlockInfo,
  type GateInDraft,
  type GateInPayload,
} from './gate-in-form';

export type GateInBlock =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready';
      info: GateInBlockInfo;
      draft: GateInDraft;
      error: string;
      failure: CheckpointFailure | null;
      pending: boolean;
      lastPayload: GateInPayload | null;
    }
  | { kind: 'received'; info: GateInBlockInfo; justReceived: boolean };

export type ReadyBlock = Extract<GateInBlock, { kind: 'ready' }>;
type GateInResult = Awaited<ReturnType<ReturnType<typeof useApp>['gateInContainer']>>;

export interface GateInDrawerProps {
  /** Pass a stable object (kept in the parent's drawer state), not a row from the live table. */
  truckVisit: TruckVisitRow;
  onClose: () => void;
  /** After each successful gate-in: the parent shows a notice and reloads the table. */
  onReceived: (containerNumber: string, containerVisitId: string) => void;
  /** Omit when the user cannot open the yard tab. The parent closes the drawer before navigating. */
  onOpenYard?: (containerVisitId: string) => void;
}

export interface GateInBlockViewProps {
  containerNumber: string;
  block: GateInBlock;
  showTroubleGateLink: boolean;
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
  onEdit?: (patch: Partial<GateInDraft>) => void;
  onRetry?: () => void;
  onOpenYard?: () => void;
}

const LOADING: GateInBlock = { kind: 'loading' };
const FIELD = 'mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm';
const UNKNOWN_RESULT = 'Chưa xác định kết quả gate-in. Kiểm tra container trước khi gửi lại.';

export function GateInBlockView({
  containerNumber,
  block,
  showTroubleGateLink,
  onSubmit,
  onEdit,
  onRetry,
  onOpenYard,
}: GateInBlockViewProps) {
  if (block.kind === 'loading') return <p className="text-sm text-slate-500">{`Đang tải ${containerNumber}…`}</p>;
  if (block.kind === 'error')
    return (
      <p role="alert" className="text-sm text-rose-700">
        {`${containerNumber}: ${block.message}`}
      </p>
    );
  const { info } = block;
  const facts = [info.sizeLabel, info.consigneeName, info.hblNumber && `HBL ${info.hblNumber}`].filter(Boolean);
  const header = (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <span className="font-mono text-sm font-semibold text-slate-900">{info.containerNumber}</span>
      <span className="text-xs text-slate-500">{facts.join(' · ')}</span>
    </div>
  );
  if (block.kind === 'received')
    return (
      <>
        {header}
        <p role="status" className="mt-2 text-sm text-emerald-700">
          {block.justReceived
            ? `Đã gate-in ${info.containerNumber}.`
            : `Đã nhận lúc ${formatVietnamDateTime(info.receivedAt)}.`}
        </p>
        {block.justReceived && onOpenYard && (
          <button
            type="button"
            onClick={onOpenYard}
            className="mt-2 rounded border border-blue-600 px-3 py-1 text-xs font-semibold text-blue-700"
          >
            Xếp vị trí bãi
          </button>
        )}
      </>
    );
  const id = info.containerVisitId;
  const sealId = `gate-in-${id}-seal`;
  const weightId = `gate-in-${id}-weight`;
  const notesId = `gate-in-${id}-notes`;
  const needsNote = sealDiffers(block.draft.seal, info.expectedSeal);
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-2">
      {header}
      <p className="text-xs text-slate-600">
        {`Seal khai báo: ${info.expectedSeal || '—'} · Trọng lượng khai báo: ${info.declaredWeightKg ? `${info.declaredWeightKg} kg` : '—'}`}
      </p>
      {block.failure && (
        <CheckpointFailureBanner
          failure={block.failure}
          visitId={id}
          showTroubleGateLink={showTroubleGateLink}
          retrying={block.pending}
          onRetry={onRetry}
        />
      )}
      <fieldset disabled={block.pending} className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={sealId} className="block text-xs font-semibold text-slate-600">
            Seal thực tế*
          </label>
          <input
            id={sealId}
            value={block.draft.seal}
            onChange={(event) => onEdit?.({ seal: event.target.value })}
            className={`${FIELD} font-mono uppercase`}
          />
        </div>
        <div>
          <label htmlFor={weightId} className="block text-xs font-semibold text-slate-600">
            Trọng lượng thực tế (kg)*
          </label>
          <input
            id={weightId}
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={block.draft.weight}
            onChange={(event) => onEdit?.({ weight: event.target.value })}
            className={FIELD}
          />
        </div>
        <div className="col-span-2">
          <label htmlFor={notesId} className="block text-xs font-semibold text-slate-600">
            {needsNote ? 'Ghi chú (bắt buộc vì seal khác khai báo)*' : 'Ghi chú'}
          </label>
          <textarea
            id={notesId}
            rows={2}
            value={block.draft.notes}
            onChange={(event) => onEdit?.({ notes: event.target.value })}
            className={FIELD}
          />
        </div>
      </fieldset>
      {block.error && (
        <p role="alert" className="text-sm text-rose-700">
          {block.error}
        </p>
      )}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={block.pending}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {block.pending ? 'Đang gửi…' : 'Xác nhận'}
        </button>
      </div>
    </form>
  );
}

export function GateInDrawer({ truckVisit, onClose, onReceived, onOpenYard }: GateInDrawerProps) {
  const { currentUser, gateInContainer } = useApp();
  const [blocks, setBlocks] = useState<Record<string, GateInBlock>>({});
  const [leaving, setLeaving] = useState<{ next: () => void } | null>(null);
  const inFlight = useRef(new Set<string>());
  const containerKey = truckVisit.containers.map((container) => container.containerVisitId).join(',');

  // Load one gate-in context per container. Re-runs only when the container list changes.
  useEffect(() => {
    let cancelled = false;
    setBlocks({});
    for (const container of truckVisit.containers) {
      const id = container.containerVisitId;
      gateInService.getContext(id).then(
        (context) => {
          if (cancelled) return;
          const info = gateInBlockFromContext(id, container.containerNumber, context);
          const block: GateInBlock = info.alreadyReceived
            ? { kind: 'received', info, justReceived: false }
            : { kind: 'ready', info, draft: initialDraft(info), error: '', failure: null, pending: false, lastPayload: null };
          setBlocks((current) => ({ ...current, [id]: block }));
        },
        (reason: unknown) => {
          if (cancelled) return;
          setBlocks((current) => ({ ...current, [id]: { kind: 'error', message: toTableError(reason).message } }));
        },
      );
    }
    return () => {
      cancelled = true;
    };
  }, [containerKey]);

  const updateReady = (id: string, update: (block: ReadyBlock) => GateInBlock) =>
    setBlocks((current) => {
      const block = current[id];
      return block?.kind === 'ready' ? { ...current, [id]: update(block) } : current;
    });

  const send = async (info: GateInBlockInfo, payload: GateInPayload) => {
    const id = info.containerVisitId;
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    updateReady(id, (block) => ({ ...block, pending: true, error: '' }));
    let result: GateInResult;
    try {
      result = await gateInContainer(payload);
    } catch (error) {
      result = { success: false, message: `${error instanceof Error ? error.message : 'Mất kết nối.'} ${UNKNOWN_RESULT}` };
    } finally {
      inFlight.current.delete(id);
    }
    if (result.success) {
      updateReady(id, (block) => ({ kind: 'received', info: block.info, justReceived: true }));
      onReceived(info.containerNumber, id);
      return;
    }
    const failure = parseCheckpointFailure(result.error);
    const message = failure ? '' : result.message;
    updateReady(id, (block) => ({
      ...block,
      pending: false,
      failure,
      lastPayload: failure ? payload : null,
      error: message,
    }));
  };

  const submit = (block: ReadyBlock) => (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (block.pending) return;
    const error = validateGateInDraft(block.info, block.draft);
    if (error) {
      updateReady(block.info.containerVisitId, (current) => ({ ...current, error }));
      return;
    }
    void send(block.info, toGateInPayload(block.info, truckVisit, block.draft));
  };

  const edit = (id: string, patch: Partial<GateInDraft>) =>
    updateReady(id, (block) => ({ ...block, draft: { ...block.draft, ...patch }, error: '' }));

  const states = truckVisit.containers.map((container) => blocks[container.containerVisitId] ?? LOADING);
  const pending = states.some((block) => block.kind === 'ready' && block.pending);
  const dirty = states.some((block) => block.kind === 'ready' && isDraftDirty(block.info, block.draft));
  const showTroubleGateLink = canAccessWebTab(currentUser, 'trouble-gate');

  const leave = (next: () => void) => {
    if (pending) return;
    if (dirty) setLeaving({ next });
    else next();
  };

  return (
    <>
      <RowDrawer title={`Gate-in chuyến ${truckVisit.visitCode}`} onClose={() => leave(onClose)} pending={pending}>
        <p className="text-sm text-slate-700">
          {[
            `Xe ${truckVisit.vehiclePlate}`,
            truckVisit.trailerPlate && `rơ-moóc ${truckVisit.trailerPlate}`,
            truckVisit.driverName,
            truckVisit.gateLane && `làn ${truckVisit.gateLane}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <ol className="mt-3 space-y-3">
          {truckVisit.containers.map((container, index) => {
            const id = container.containerVisitId;
            const block = states[index];

            let onRetry: (() => void) | undefined;
            if (block.kind === 'ready' && block.lastPayload !== null) {
              const { info, lastPayload } = block;
              onRetry = () => void send(info, lastPayload);
            }

            const onYard: (() => void) | undefined =
              block.kind === 'received' && block.justReceived && onOpenYard
                ? () => leave(() => onOpenYard(id))
                : undefined;

            return (
              <li key={id} className="rounded-lg border border-slate-200 p-3">
                <GateInBlockView
                  containerNumber={container.containerNumber}
                  block={block}
                  showTroubleGateLink={showTroubleGateLink}
                  onSubmit={block.kind === 'ready' ? submit(block) : undefined}
                  onEdit={(patch) => edit(id, patch)}
                  onRetry={onRetry}
                  onOpenYard={onYard}
                />
              </li>
            );
          })}
        </ol>
      </RowDrawer>
      {leaving && (
        <ConfirmDialog
          title="Bỏ thay đổi chưa gửi?"
          message="Có container đã sửa seal, trọng lượng hoặc ghi chú nhưng chưa xác nhận gate-in."
          confirmLabel="Bỏ thay đổi"
          tone="danger"
          onConfirm={() => {
            const { next } = leaving;
            setLeaving(null);
            next();
          }}
          onCancel={() => setLeaving(null)}
        />
      )}
    </>
  );
}
