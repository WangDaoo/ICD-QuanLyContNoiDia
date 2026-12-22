import React, { useEffect, useRef, useState } from 'react';
import { Search, X, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { YardBlock, YardSlot } from '../../types';
import {
  getSlotAppearance,
  legendForMode,
  type YardColorMode,
} from './yard-model';
import { buildBlockGrid, groupBlocksByZone } from './yard-grid-model';
import { YardBlockGrid } from './YardBlockGrid';
import { useYardDialogFocus } from './useYardDialogFocus';
import { CriticalDataNotice } from '../CriticalDataNotice';
import { areSafetyReadsReady } from '../../services/visit-safety-data';
import { yardZonesService } from '../../services/api/yard-zones.service';
import { mapZoneOptions, type YardZoneOption } from '../../services/mappers/yard-inventory.mapper';

interface Props {
  onContainer: (visitId: string) => void;
  onAssign: (slotCode?: string) => void;
  onOperation: (action: 'MOVE' | 'BOOKING' | 'INSPECTION', visitId?: string) => void;
  /** Vị trí cần làm nổi bật khi mở từ nút "Xem sơ đồ" của lưới Tồn bãi. */
  highlightSlotId?: string;
}

export function YardSiteMap({ onContainer, onAssign, onOperation, highlightSlotId }: Props) {
  const {
    yardBlocks,
    yardSlots,
    containerVisits,
    holds,
    visitSafetyStatus = {},
    inspections,
    currentUser,
    yardMovements,
    bookings,
  } = useApp();

  const [mode, setMode] = useState<YardColorMode>('STATE');
  const [blockFilter, setBlockFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<YardSlot | undefined>(undefined);
  const [zones, setZones] = useState<YardZoneOption[]>([]);
  const handledHighlight = useRef<string | undefined>(undefined);
  const pendingScroll = useRef(false);

  // Load zones (failure → empty list; all blocks go to "Chưa phân khu")
  useEffect(() => {
    let active = true;
    yardZonesService
      .list()
      .then((data) => {
        if (active) setZones(mapZoneOptions(data));
      })
      .catch(() => {
        if (active) setZones([]);
      });
    return () => { active = false; };
  }, []);

  // Highlight logic: set block filter and scroll to slot
  useEffect(() => {
    if (!highlightSlotId) {
      handledHighlight.current = undefined;
      return;
    }
    if (handledHighlight.current === highlightSlotId) return;
    const slot = yardSlots.find((s) => s.id === highlightSlotId);
    if (!slot) return;
    handledHighlight.current = highlightSlotId;

    // If the slot is MERGED (coveredBy.anchorSlotId exists), highlight anchor instead
    const targetId = slot.coveredBy?.anchorSlotId
      ? slot.coveredBy.anchorSlotId
      : slot.id;
    const targetSlot = yardSlots.find((s) => s.id === targetId) ?? slot;
    pendingScroll.current = true;
    setBlockFilter(targetSlot.blockCode);
  }, [highlightSlotId, yardSlots]);

  // Scroll after the commit that actually renders the highlighted cell
  // (the block filter change above may need one more render first).
  useEffect(() => {
    if (!pendingScroll.current) return;
    const el = document.querySelector('[data-highlighted="true"]');
    if (!el) return;
    pendingScroll.current = false;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });

  const slotDialog = useYardDialogFocus(!!selectedSlot, () => setSelectedSlot(undefined));

  const can = (permission: string) =>
    currentUser.permissionCodes?.some((p) => p === '*' || p === permission) ?? false;

  // KPI counts (occupiedByContainerId covers both anchor and partner bay after mapper)
  const occupied = yardSlots.filter((s) => s.occupiedByContainerId).length;
  const available = yardSlots.filter((s) => s.operational && !s.occupiedByContainerId).length;
  const holdsIncomplete = !areSafetyReadsReady(
    containerVisits.map((v) => v.id),
    visitSafetyStatus,
    'holds',
  );
  // Count held containers, not slots: a 40/45ft container also occupies its partner bay.
  const heldCount = new Set(
    yardSlots
      .filter((s) => {
        if (!s.occupiedByContainerId) return false;
        const a = getSlotAppearance(s, containerVisits, holds, inspections, mode,
          visitSafetyStatus[s.occupiedByContainerId]?.holds === 'ready');
        return a.hold;
      })
      .map((s) => s.occupiedByContainerId),
  ).size;
  const tasks = [...yardMovements, ...bookings, ...inspections].filter(
    (o) => o.status === 'PENDING' || o.status === 'IN_PROGRESS',
  ).length;

  // Zone grouping
  const grouped = groupBlocksByZone(yardBlocks, zones);
  const filteredGroups = blockFilter
    ? grouped
        .map((g) => ({ ...g, blocks: g.blocks.filter((b) => b.blockCode === blockFilter) }))
        .filter((g) => g.blocks.length > 0)
    : grouped;

  // Effective highlight slot id (remap merged partner to anchor)
  const effectiveHighlightId = (() => {
    if (!highlightSlotId) return undefined;
    const slot = yardSlots.find((s) => s.id === highlightSlotId);
    if (!slot) return highlightSlotId;
    return slot.coveredBy?.anchorSlotId ?? highlightSlotId;
  })();

  return (
    <div className="space-y-4">
      <CriticalDataNotice kind="holds" />

      {/* KPI tiles */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          ['Đang sử dụng', `${occupied}/${yardSlots.length}`, 'Vị trí có container'],
          ['Vị trí khả dụng', available, 'Trống và đang hoạt động'],
          ['Container Hold', holdsIncomplete ? 'Chưa kiểm tra' : heldCount, 'Lệnh giữ hoặc kết quả giám định'],
          ['Công việc đang mở', tasks, 'Đảo chuyển, booking, giám định'],
        ].map(([label, value, caption]) => (
          <div key={String(label)} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">{label}</div>
            <div className="text-2xl font-bold text-slate-900 my-1">{value}</div>
            <div className="text-caption text-slate-500">{caption}</div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
        <select
          aria-label="Lọc block"
          value={blockFilter}
          onChange={(e) => setBlockFilter(e.target.value)}
          className="border border-slate-300 rounded-lg px-2 py-2 text-xs"
        >
          <option value="">Tất cả block</option>
          {yardBlocks.map((b) => (
            <option key={b.id} value={b.blockCode}>
              Block {b.blockCode}
            </option>
          ))}
        </select>

        <label className="flex gap-2 border border-slate-300 rounded-lg items-center px-2 py-2 text-xs focus-within:ring-2 focus-within:ring-blue-600 focus-within:ring-offset-2">
          <Search size={13} />
          <input
            aria-label="Tìm vị trí hoặc container trên bản đồ"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Mã vị trí / container"
            className="outline-none w-36"
          />
        </label>

        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs ml-auto">
          <button
            aria-pressed={mode === 'STATE'}
            onClick={() => setMode('STATE')}
            className={`px-3 py-2 rounded-md ${mode === 'STATE' ? 'bg-slate-800 text-white' : 'text-slate-700'}`}
          >
            Theo trạng thái
          </button>
          <button
            aria-pressed={mode === 'SLOT'}
            onClick={() => setMode('SLOT')}
            className={`px-3 py-2 rounded-md ${mode === 'SLOT' ? 'bg-slate-800 text-white' : 'text-slate-700'}`}
          >
            Theo loại vị trí
          </button>
        </div>

        {/* Legend */}
        <div className="w-full flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Chú giải màu bản đồ">
          {legendForMode(mode).map((entry) => (
            <span key={entry.key} className="flex gap-1.5 items-center">
              <i
                className="w-3 h-3 border rounded-sm flex-shrink-0"
                style={{ background: entry.background, borderColor: entry.border }}
              />
              <span>{entry.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Zone groups */}
      {filteredGroups.map((group) => (
        <section key={group.zoneId ?? '__unzoned'} className="space-y-3">
          <h3 className="text-sm font-bold text-slate-700 flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full flex-shrink-0"
              style={{ background: group.colorHex ?? '#94A3B8' }}
            />
            {group.name}
          </h3>

          {group.blocks.map((block) => {
            const blockSlots = yardSlots.filter((s) => s.blockCode === block.blockCode);
            const grid = buildBlockGrid(blockSlots);
            const slotCount = blockSlots.length;
            const occupiedCount = blockSlots.filter((s) => s.occupiedByContainerId).length;
            const pct = slotCount > 0 ? Math.round((occupiedCount / slotCount) * 100) : 0;

            return (
              <div
                key={block.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-3">
                  <span className="font-semibold text-sm text-slate-800">Block {block.blockCode}</span>
                  <span className="text-xs text-slate-500">
                    {occupiedCount}/{slotCount} vị trí · {pct}%
                  </span>
                </div>
                {blockSlots.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">Chưa cấu hình vị trí.</p>
                ) : (
                  <div className="p-3">
                    <YardBlockGrid
                      grid={grid}
                      containerVisits={containerVisits}
                      holds={holds}
                      inspections={inspections}
                      visitSafetyStatus={visitSafetyStatus}
                      mode={mode}
                      search={search}
                      highlightSlotId={effectiveHighlightId}
                      selectedSlotId={selectedSlot?.id ?? ''}
                      onSlotClick={(s) => setSelectedSlot(s)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}

      {yardBlocks.length === 0 && (
        <p className="text-sm text-slate-600 p-5">
          Chưa có block bãi. Cấu hình trong tab Cấu hình bãi.
        </p>
      )}

      {/* Slot dialog */}
      {selectedSlot &&
        (() => {
          const slot = selectedSlot;
          const isCoveredBy = !!slot.coveredBy;
          // For covered slot, use the anchor container's visit
          const dialogVisitId = slot.coveredBy?.visitId ?? slot.occupiedByContainerId;
          const dialogContainerNumber = slot.coveredBy?.containerNumber ?? slot.occupiedByContainerNumber;
          const dialogContainerSize = slot.coveredBy?.size ?? slot.occupiedContainerSize;
          const dialogVisit = dialogVisitId ? containerVisits.find((v) => v.id === dialogVisitId) : undefined;

          const a = getSlotAppearance(slot, containerVisits, holds, inspections, mode,
            !slot.occupiedByContainerId || visitSafetyStatus[slot.occupiedByContainerId]?.holds === 'ready');

          const activeHold = holds.filter(
            (h) => h.containerVisitId === dialogVisitId && h.status === 'ACTIVE',
          );
          const holdInspections = inspections.filter(
            (i) =>
              i.containerVisitId === dialogVisitId &&
              i.status === 'COMPLETED' &&
              i.result === 'HOLD' &&
              !i.holdResolution,
          );

          return (
            <div
              className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
              onClick={() => setSelectedSlot(undefined)}
            >
              <section
                ref={slotDialog.ref}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={`Chi tiết vị trí ${slot.slotCode}`}
                className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={slotDialog.onKeyDown}
              >
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold">Vị trí {slot.slotCode}</h3>
                  <button
                    aria-label="Đóng chi tiết vị trí"
                    onClick={() => setSelectedSlot(undefined)}
                    className="p-2 rounded hover:bg-slate-100"
                  >
                    <X size={18} />
                  </button>
                </div>

                <span
                  className="text-xs px-2 py-1 rounded border"
                  style={{ background: a.background, color: a.color, borderColor: a.border }}
                >
                  {a.label}
                </span>

                {/* spanIssue warnings */}
                {slot.spanIssue === 'OVERLAP' && (
                  <div className="border border-red-200 bg-red-50 rounded-lg p-3 text-xs text-red-800 mt-4">
                    <strong>Chồng ô:</strong> vị trí này đang bị 2 container cùng chiếm. Tạo lệnh đảo chuyển để dời một container.
                  </div>
                )}
                {slot.spanIssue === 'NO_PARTNER_BAY' && (
                  <div className="border border-red-200 bg-red-50 rounded-lg p-3 text-xs text-red-800 mt-4">
                    Container 40/45ft đang ở bay cuối, thiếu bay kế tiếp. Tạo lệnh đảo chuyển để dời container.
                  </div>
                )}

                <dl className="grid grid-cols-2 gap-3 text-xs my-5">
                  {[
                    ['Block / Row / Bay / Tier', `${slot.blockCode} / ${slot.rowNo} / ${slot.bayNo} / ${slot.tierNo}`],
                    ['Hoạt động', slot.operational ? 'Đang hoạt động' : 'Ngưng dùng / bảo trì'],
                    ['Tải trọng tối đa', slot.maxWeightKg > 0 ? `${slot.maxWeightKg.toLocaleString('vi-VN')} kg` : 'Chưa cấu hình'],
                    ['Nguồn điện lạnh', slot.reeferPower ? 'Có' : 'Không'],
                    ['Loại hỗ trợ', slot.supportedType ?? 'Mọi loại'],
                    ...(isCoveredBy
                      ? [['Bay phụ', `Bị chiếm bởi container ${dialogContainerNumber ?? '—'} (${dialogContainerSize ?? '—'}') đặt tại ${slot.coveredBy!.anchorSlotCode}`]]
                      : [['Container hiện tại', a.container?.containerNumber ?? dialogContainerNumber ?? 'Trống'],
                         ['Loại / trọng lượng khai báo', a.container ? `${a.container.containerType} / ${a.container.grossWeightKg.toLocaleString('vi-VN')} kg` : '—'],
                         ['Trạng thái hệ thống', a.container?.state ?? '—']]),
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-slate-500">{label}</dt>
                      <dd className="font-semibold text-slate-800 mt-1 break-words">{value}</dd>
                    </div>
                  ))}
                </dl>

                {(activeHold.length > 0 || holdInspections.length > 0) && (
                  <div className="border border-red-200 bg-red-50 rounded-lg p-3 text-xs text-red-800 mb-4">
                    <strong>HOLD · Đang chặn ra cổng</strong>
                    {activeHold.map((h) => (
                      <p key={h.id} className="mt-1">{h.holdType}: {h.reason}</p>
                    ))}
                    {holdInspections.map((i) => (
                      <p key={i.id} className="mt-1">Giám định: {i.notes || 'Kết quả HOLD'}</p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 text-xs">
                  {dialogVisit && can('container.read') && (
                    <button
                      onClick={() => onContainer(dialogVisit.id)}
                      className="bg-slate-100 border border-slate-300 px-3 py-2 rounded-lg"
                    >
                      Hồ sơ container
                    </button>
                  )}
                  {dialogVisit?.state === 'IN_YARD' && can('yard.move') && (
                    <button
                      onClick={() => onOperation('MOVE', dialogVisit.id)}
                      className="bg-blue-600 text-white px-3 py-2 rounded-lg"
                    >
                      Tạo lệnh đảo chuyển
                    </button>
                  )}
                  {dialogVisit?.state === 'IN_YARD' && can('yard.booking') && (
                    <button
                      onClick={() => onOperation('BOOKING', dialogVisit.id)}
                      className="border border-slate-300 px-3 py-2 rounded-lg"
                    >
                      Đặt lịch trong bãi
                    </button>
                  )}
                  {dialogVisit?.state === 'IN_YARD' && can('yard.inspect') && (
                    <button
                      onClick={() => onOperation('INSPECTION', dialogVisit.id)}
                      className="border border-slate-300 px-3 py-2 rounded-lg"
                    >
                      Tạo giám định
                    </button>
                  )}
                  {!isCoveredBy && !slot.occupiedByContainerId && slot.operational && can('yard.update') && (
                    <button
                      onClick={() => onAssign(slot.slotCode)}
                      className="bg-blue-600 text-white px-3 py-2 rounded-lg"
                    >
                      Xếp container vào vị trí
                    </button>
                  )}
                </div>
                <p className="text-caption text-slate-500 mt-4">
                  Điều kiện xuất cổng được kiểm tra riêng tại Phiếu ra cổng; đã cấp phiếu chưa đồng
                  nghĩa đủ điều kiện.
                </p>
              </section>
            </div>
          );
        })()}
    </div>
  );
}
