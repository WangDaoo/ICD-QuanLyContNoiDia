import { Zap } from 'lucide-react';
import type { ContainerInspection, ContainerVisit, OperationalHold, YardSlot } from '../../types';
import { getSlotAppearance, type YardColorMode } from './yard-model';
import type { BlockGrid } from './yard-grid-model';

export interface YardBlockGridProps {
  grid: BlockGrid;
  containerVisits: readonly ContainerVisit[];
  holds: readonly OperationalHold[];
  inspections: readonly ContainerInspection[];
  visitSafetyStatus: Record<string, { holds: string }>;
  mode: YardColorMode;
  search: string;
  highlightSlotId?: string;
  selectedSlotId: string;
  onSlotClick: (slot: YardSlot) => void;
}

function matchSearch(slot: YardSlot, search: string): boolean {
  if (!search.trim()) return true;
  const q = search.trim().toLowerCase().replace(/\s+/g, '');
  const haystack = `${slot.slotCode ?? ''} ${slot.occupiedByContainerNumber ?? ''} ${slot.coveredBy?.containerNumber ?? ''}`
    .toLowerCase()
    .replace(/\s+/g, '');
  return haystack.includes(q);
}

function buildAriaLabel(slot: YardSlot, colorLabel: string, displaySize?: string): string {
  const parts: string[] = [`Vị trí ${slot.slotCode}`, colorLabel];
  if (slot.occupiedByContainerNumber && !slot.coveredBy) {
    parts.push(`container ${slot.occupiedByContainerNumber}${displaySize ? ` ${displaySize}'` : ''}`);
  }
  if (slot.coveredBy) {
    parts.push(`bị chiếm bởi container ở ${slot.coveredBy.anchorSlotCode}`);
  }
  if (slot.spanIssue === 'OVERLAP') parts.push('chồng ô');
  return parts.join(', ');
}

export function YardBlockGrid({
  grid,
  containerVisits,
  holds,
  inspections,
  visitSafetyStatus,
  mode,
  search,
  highlightSlotId,
  selectedSlotId,
  onSlotClick,
}: YardBlockGridProps) {
  return (
    <div className="overflow-x-auto">
      <div
        className="grid gap-px min-w-fit text-xs"
        style={{ gridTemplateColumns: `56px repeat(${grid.bays.length}, minmax(64px, 1fr))` }}
      >
        {/* Header row */}
        <span className="px-1 py-1 text-slate-500 font-semibold text-center">Tầng</span>
        {grid.bays.map((bay) => (
          <span key={bay} className="px-1 py-1 text-slate-500 font-semibold text-center font-mono">
            Bay {bay}
          </span>
        ))}

        {grid.rows.map((row) => (
          <div key={row.rowNo} className="contents">
            {/* Row label spans all columns */}
            <div
              className="bg-slate-100 text-slate-600 font-semibold px-2 py-1 text-xs"
              style={{ gridColumn: '1 / -1' }}
            >
              Row {row.rowNo}
            </div>
            {row.tiers.map((tier) => (
              <div key={tier.tierNo} className="contents">
                <span className="px-1 py-1 text-slate-500 font-mono self-center text-center">
                  {tier.tierNo}
                </span>
                {tier.cells.map((cell) => {
                  if (cell.kind === 'MERGED') return null;
                  if (cell.kind === 'MISSING') {
                    return (
                      <span
                        key={`missing-${cell.bayNo}`}
                        className="border border-dashed border-slate-300 rounded text-slate-400 text-center py-2"
                        aria-hidden="true"
                      >
                        —
                      </span>
                    );
                  }

                  const { slot, colSpan } = cell;
                  const holdsKnown =
                    !slot.occupiedByContainerId ||
                    visitSafetyStatus[slot.occupiedByContainerId]?.holds === 'ready';
                  const a = getSlotAppearance(slot, containerVisits, holds, inspections, mode, holdsKnown);
                  const isHighlighted = slot.id === highlightSlotId;
                  const isSelected = slot.id === selectedSlotId;
                  const displaySize = slot.occupiedContainerSize ?? slot.coveredBy?.size;
                  // A partner bay rendered on its own (not merged) may also hold a container of its own (overlap).
                  const ownContainerNumber =
                    slot.occupiedByContainerNumber &&
                    slot.occupiedByContainerNumber !== slot.coveredBy?.containerNumber
                      ? slot.occupiedByContainerNumber
                      : undefined;
                  const dimmed = !matchSearch(slot, search);

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      data-slot-id={slot.id}
                      data-color-key={a.key}
                      data-span={colSpan}
                      data-highlighted={isHighlighted ? 'true' : undefined}
                      aria-label={buildAriaLabel(slot, a.label, displaySize)}
                      onClick={() => onSlotClick(slot)}
                      style={{
                        gridColumn: `span ${colSpan}`,
                        background: a.background,
                        color: a.color,
                        borderColor: isSelected ? 'var(--icd-yard-selection, #1e40af)' : slot.spanIssue ? '#DC2626' : a.border,
                        borderWidth: slot.spanIssue ? '2px' : '1px',
                        opacity: dimmed ? 0.28 : 1,
                      }}
                      className={`rounded border text-left transition min-h-[52px] p-1.5 hover:ring-2 hover:ring-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600${isSelected ? ' ring-2 ring-slate-900' : ''}${isHighlighted && !isSelected ? ' ring-2 ring-amber-500 ring-offset-2' : ''}`}
                    >
                      {slot.spanIssue === 'OVERLAP' && (
                        <span className="font-bold text-red-700 block text-[11px]">⚠ Chồng ô</span>
                      )}
                      {slot.spanIssue === 'NO_PARTNER_BAY' && (
                        <span className="font-bold text-red-700 block text-[11px]">⚠ Thiếu bay</span>
                      )}
                      {slot.coveredBy ? (
                        // partner bay that could not be merged with its anchor (spec §4: ghi ↤ anchorSlotCode)
                        <>
                          {ownContainerNumber && (
                            <span className="font-mono font-bold block truncate">{ownContainerNumber}</span>
                          )}
                          <span className="font-mono text-xs block">↤ {slot.coveredBy.anchorSlotCode}</span>
                        </>
                      ) : slot.occupiedByContainerNumber ? (
                        <>
                          <span className="font-mono font-bold block truncate">{slot.occupiedByContainerNumber}</span>
                          {displaySize && <span className="text-xs opacity-80">{displaySize}'</span>}
                          {slot.occupiedByContainerId &&
                            visitSafetyStatus[slot.occupiedByContainerId]?.holds !== 'ready' && (
                              <span className="block font-semibold text-xs mt-0.5">Chưa kiểm tra lệnh giữ</span>
                            )}
                        </>
                      ) : !slot.operational ? (
                        <span className="text-xs opacity-70">Ngưng dùng</span>
                      ) : slot.reeferPower ? (
                        <Zap size={12} aria-label="Có nguồn điện lạnh" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
