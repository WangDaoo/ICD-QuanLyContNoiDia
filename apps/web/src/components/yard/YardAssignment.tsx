import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { yardService, type YardAssignmentCheck } from '../../services/api/yard.service';
import { baysSpanned, getSlotsAt, resolvePlacement } from './yard-model';

type Feedback = { success: boolean; message: string };

/** Success names what was placed where, followed by the command's save note; failures pass through. */
export function placementFeedback(
  result: Feedback,
  containerNumber: string,
  slotCode: string,
): Feedback {
  return result.success
    ? { success: true, message: `Đã xếp ${containerNumber} vào ${slotCode}. ${result.message}`.trim() }
    : result;
}

export function YardAssignment({
  targetVisitId,
  initialSlotCode,
}: {
  targetVisitId?: string;
  initialSlotCode?: string;
}) {
  const {
    containerVisits,
    yardBlocks,
    yardSlots,
    assignYardSlot,
    currentUser,
    isLoading,
    apiReady,
  } = useApp();
  const [visitId, setVisitId] = useState(
    targetVisitId ??
      containerVisits.find((v) => v.state === 'IN_YARD' && !v.currentLocation)?.id ??
      '',
  );
  // Coordinates the user picked; '' means "not picked", resolved below once the yard has loaded.
  // Picking a level also pins the levels above it as shown, so a set block marks a user choice.
  const [block, setBlock] = useState('');
  const [row, setRow] = useState('');
  const [bay, setBay] = useState('');
  const [tier, setTier] = useState('');
  const [result, setResult] = useState<YardAssignmentCheck>();
  const [checkedKey, setCheckedKey] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string }>();
  const requestSequence = useRef(0);
  const canAssign =
    currentUser.permissionCodes?.some((p) => p === '*' || p === 'yard.update') ?? false;
  const busy = pending || isLoading || !apiReady;
  const visit = containerVisits.find((v) => v.id === visitId);
  // Until the user picks, start on the requested slot, else on a free one rather than one to step past.
  const requested =
    block || !initialSlotCode ? undefined : yardSlots.find((s) => s.slotCode === initialSlotCode);
  const placement = resolvePlacement(
    yardBlocks.map((b) => b.blockCode),
    yardSlots,
    requested
      ? {
          block: requested.blockCode,
          row: String(requested.rowNo),
          bay: String(requested.bayNo),
          tier: String(requested.tierNo),
        }
      : { block, row, bay, tier },
    visit ? baysSpanned(visit.containerType) : 1,
  );
  const { rows, bays, tiers } = placement;
  const resolvedBlock = placement.block;
  const resolvedRow = placement.row;
  const resolvedBay = placement.bay;
  const resolvedTier = placement.tier;
  const slot = getSlotsAt(
    yardSlots.filter((s) => s.blockCode === resolvedBlock),
    resolvedRow,
    resolvedBay,
    resolvedTier,
  )[0];
  const key = `${visitId}:${slot?.id ?? ''}`;
  // Changing selection invalidates a previous check, including an in-flight response.
  useEffect(() => {
    requestSequence.current++;
    setResult(undefined);
    setCheckedKey('');
    setFeedback(undefined);
  }, [key]);
  const localBlocker = !visit
    ? 'Chọn container cần xếp vị trí.'
    : visit.state !== 'IN_YARD'
      ? 'Container chưa ở trong bãi.'
      : visit.currentLocation
        ? `Container đã có vị trí ${visit.currentLocation}. Dùng lệnh đảo chuyển để di dời.`
        : !slot
          ? 'Chưa có vị trí tại tọa độ này.'
          : !slot.operational
            ? 'Vị trí đang ngưng dùng hoặc bảo trì.'
            : slot.occupiedByContainerId
              ? 'Vị trí đang có container.'
              : '';
  const check = async () => {
    if (!visit || !slot || busy || !canAssign) return;
    const sequence = ++requestSequence.current;
    // Hold the checked slot, so the refresh after placing it cannot move the form to another one.
    setBlock(resolvedBlock);
    setRow(resolvedRow);
    setBay(resolvedBay);
    setTier(resolvedTier);
    setPending(true);
    setFeedback(undefined);
    setResult(undefined);
    setCheckedKey('');
    try {
      const checked = await yardService.checkSlot(visit.id, slot.id);
      if (sequence === requestSequence.current) {
        setResult(checked);
        setCheckedKey(key);
      }
    } catch (error) {
      if (sequence === requestSequence.current)
        setFeedback({
          success: false,
          message: error instanceof Error ? error.message : 'Không kiểm tra được vị trí.',
        });
    } finally {
      setPending(false);
    }
  };
  const assign = async () => {
    if (
      !visit ||
      !slot ||
      !result?.eligible ||
      checkedKey !== key ||
      localBlocker ||
      !canAssign ||
      busy
    )
      return;
    setPending(true);
    try {
      setFeedback(
        placementFeedback(
          await assignYardSlot(visit.id, slot.slotCode),
          visit.containerNumber,
          slot.slotCode,
        ),
      );
      setResult(undefined);
      setCheckedKey('');
    } catch (error) {
      setFeedback({
        success: false,
        message: error instanceof Error ? error.message : 'Không xếp được vị trí.',
      });
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="border border-amber-200 bg-amber-50 rounded-xl p-4">
        <h3 className="font-bold text-sm text-amber-900">Thuật toán đề xuất vị trí</h3>
        <p className="text-sm text-amber-800 mt-1">Đang trong quá trình phát triển</p>
        <p className="text-xs text-amber-800 mt-2">
          Chọn vị trí thủ công theo nghiệp vụ; hệ thống kiểm tra điều kiện trước khi ghi nhận.
        </p>
      </div>
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold">Xếp vị trí thủ công</h3>
        {!canAssign && (
          <p className="text-xs text-slate-500">
            Tài khoản chỉ có quyền xem bãi, không được xếp vị trí.
          </p>
        )}
        <label className="block text-xs font-semibold">
          Container cần xếp vị trí
          <select
            disabled={busy || !canAssign}
            aria-label="Container cần xếp vị trí"
            value={visitId}
            onChange={(e) => setVisitId(e.target.value)}
            className="block w-full border border-slate-300 rounded-lg p-2 mt-1 bg-white"
          >
            <option value="">— Chọn container —</option>
            {containerVisits
              .filter((v) => v.state === 'IN_YARD' || v.id === targetVisitId)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.containerNumber} · {v.containerType}
                  {v.currentLocation ? ` · Đã có vị trí ${v.currentLocation}` : ' · Chờ xếp vị trí'}
                </option>
              ))}
          </select>
        </label>
        {visit && (
          <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3">
            {visit.containerNumber} · {visit.containerType} ·{' '}
            {visit.grossWeightKg.toLocaleString('vi-VN')} kg · {visit.state}
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <label>
            Block
            <select
              aria-label="Block xếp vị trí"
              disabled={busy || !canAssign}
              value={resolvedBlock}
              onChange={(e) => {
                setBlock(e.target.value);
                setRow('');
                setBay('');
                setTier('');
              }}
              className="block w-full border border-slate-300 rounded-lg p-2 mt-1"
            >
              {yardBlocks.map((b) => (
                <option key={b.id} value={b.blockCode}>
                  {b.blockCode}
                </option>
              ))}
            </select>
          </label>
          <label>
            Row
            <select
              aria-label="Row xếp vị trí"
              disabled={busy || !canAssign}
              value={resolvedRow}
              onChange={(e) => {
                setBlock(resolvedBlock);
                setRow(e.target.value);
                setBay('');
                setTier('');
              }}
              className="block w-full border border-slate-300 rounded-lg p-2 mt-1"
            >
              {rows.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label>
            Bay
            <select
              aria-label="Bay xếp vị trí"
              disabled={busy || !canAssign}
              value={resolvedBay}
              onChange={(e) => {
                setBlock(resolvedBlock);
                setRow(resolvedRow);
                setBay(e.target.value);
                setTier('');
              }}
              className="block w-full border border-slate-300 rounded-lg p-2 mt-1"
            >
              {bays.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tier
            <select
              aria-label="Tier xếp vị trí"
              disabled={busy || !canAssign}
              value={resolvedTier}
              onChange={(e) => {
                setBlock(resolvedBlock);
                setRow(resolvedRow);
                setBay(resolvedBay);
                setTier(e.target.value);
              }}
              className="block w-full border border-slate-300 rounded-lg p-2 mt-1"
            >
              {tiers.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        {slot && (
          <p className="text-xs text-slate-600">
            {slot.slotCode} · Tải tối đa{' '}
            {slot.maxWeightKg > 0
              ? `${slot.maxWeightKg.toLocaleString('vi-VN')} kg`
              : 'chưa cấu hình'}{' '}
            · {slot.reeferPower ? 'Có điện lạnh' : 'Không điện lạnh'}
          </p>
        )}
        {localBlocker && !feedback?.success && (
          <p role="status" className="text-xs text-amber-800 bg-amber-50 rounded-lg p-3">
            {localBlocker}
          </p>
        )}
        {result && (
          <div
            role="status"
            className={`rounded-lg p-3 text-xs ${result.eligible ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}
          >
            <strong>
              {result.eligible ? 'Hệ thống xác nhận vị trí phù hợp.' : 'Hệ thống từ chối vị trí.'}
            </strong>
            {result.blockers.map((b) => (
              <p key={b.code} className="mt-1">
                {b.message}
              </p>
            ))}
            {result.warnings.map((w) => (
              <p key={w.code} className="mt-1">
                Lưu ý: {w.message}
              </p>
            ))}
          </div>
        )}
        {feedback && (
          <p
            role={feedback.success ? 'status' : 'alert'}
            className={`rounded-lg p-3 text-xs ${feedback.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}
          >
            {feedback.message}
          </p>
        )}
        {canAssign && (
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              disabled={!visit || !slot || !!localBlocker || busy}
              onClick={check}
              className="px-4 py-2 border border-blue-300 rounded-lg text-blue-700 disabled:opacity-40"
            >
              {pending ? 'Đang xử lý…' : 'Kiểm tra vị trí'}
            </button>
            <button
              disabled={!result?.eligible || checkedKey !== key || !!localBlocker || busy}
              onClick={assign}
              className="px-4 py-2 bg-blue-600 rounded-lg text-white disabled:opacity-40"
            >
              Xác nhận xếp vị trí
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
