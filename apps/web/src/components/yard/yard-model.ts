import type { ContainerInspection, ContainerType, ContainerVisit, OperationalHold, YardSlot } from '../../types';

export type YardColorMode = 'SLOT' | 'STATE';
export interface YardLegendEntry {
  key: string;
  label: string;
  background: string;
  color: string;
  border: string;
}
export interface YardSlotAppearance extends YardLegendEntry {
  hold: boolean;
  container?: ContainerVisit;
}

export const YARD_PALETTE: Record<YardColorMode, readonly YardLegendEntry[]> = {
  SLOT: [
    { key: 'empty', label: 'Slot trống', background: '#86EFAC', color: '#14532D', border: '#4ADE80' },
    { key: 'reefer', label: 'Slot lạnh trống (Reefer)', background: '#5EEAD4', color: '#134E4A', border: '#2DD4BF' },
    { key: 'maintenance', label: 'Bảo trì / Ngưng dùng', background: '#94A3B8', color: '#0F172A', border: '#64748B' },
    { key: 'occupied', label: 'Có container', background: '#3B82F6', color: '#FFFFFF', border: '#2563EB' },
  ],
  STATE: [
    { key: 'empty', label: 'Slot trống', background: '#86EFAC', color: '#14532D', border: '#4ADE80' },
    { key: 'reefer', label: 'Trống – có điện lạnh', background: '#86EFAC', color: '#14532D', border: '#4ADE80' },
    { key: 'maintenance', label: 'Bảo trì / Ngưng dùng', background: '#94A3B8', color: '#0F172A', border: '#64748B' },
    { key: 'occupied', label: 'Có container (chưa rõ trạng thái)', background: '#93C5FD', color: '#1E3A8A', border: '#60A5FA' },
    { key: 'in-yard', label: 'Trong bãi', background: '#3B82F6', color: '#FFFFFF', border: '#2563EB' },
    { key: 'hold', label: 'Đang giữ (Hold)', background: '#EF4444', color: '#FFFFFF', border: '#DC2626' },
    { key: 'unverified', label: 'Holds chưa kiểm tra', background: '#E2E8F0', color: '#334155', border: '#94A3B8' },
    { key: 'inspection', label: 'Đang kiểm định', background: '#FACC15', color: '#713F12', border: '#EAB308' },
    { key: 'gate-pass', label: 'Đã cấp Phiếu ra cổng', background: '#8B5CF6', color: '#FFFFFF', border: '#7C3AED' },
    { key: 'stripped', label: 'Rút hàng xong', background: '#F97316', color: '#FFFFFF', border: '#EA580C' },
  ],
};

export const legendForMode = (mode: YardColorMode): readonly YardLegendEntry[] =>
  YARD_PALETTE[mode];

export function getSlotAppearance(
  slot: YardSlot,
  visits: readonly ContainerVisit[],
  holds: readonly OperationalHold[],
  inspections: readonly ContainerInspection[],
  mode: YardColorMode,
  holdsKnown = true,
): YardSlotAppearance {
  // Occupancy stores the visit ID; physical container IDs cannot identify a visit's lifecycle.
  const visitId = slot.occupiedByContainerId;
  const container = visitId ? visits.find((visit) => visit.id === visitId) : undefined;
  const hold = Boolean(
    visitId &&
    (holds.some((item) => item.containerVisitId === visitId && item.status === 'ACTIVE') ||
      inspections.some(
        (item) =>
          item.containerVisitId === visitId &&
          item.status === 'COMPLETED' &&
          item.result === 'HOLD' && !item.holdResolution,
      )),
  );
  const occupied = Boolean(visitId || slot.occupiedByContainerNumber);

  let key = 'occupied';
  if (!slot.operational) {
    key = 'maintenance';
  } else if (!occupied) {
    key = slot.reeferPower ? 'reefer' : 'empty';
  } else if (mode === 'STATE') {
    if (!holdsKnown) key = 'unverified';
    else if (hold) key = 'hold';
    else if (
      container?.state === 'UNDER_INSPECTION' ||
      (visitId &&
        inspections.some(
          (item) => item.containerVisitId === visitId && item.status === 'IN_PROGRESS',
        ))
    )
      key = 'inspection';
    else if (container?.state === 'GATE_PASS_ISSUED') key = 'gate-pass';
    else if (container?.state === 'STRIPPED') key = 'stripped';
    else if (container?.state === 'IN_YARD') key = 'in-yard';
  }

  const appearance = YARD_PALETTE[mode].find((entry) => entry.key === key)!;
  return { ...appearance, hold, container };
}

const coordinateCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const compareCoordinates = (left: string, right: string): number =>
  coordinateCollator.compare(left, right) || left.localeCompare(right, 'en');

export function getBlockGeometry(slots: readonly YardSlot[]): {
  rows: string[];
  bays: string[];
  tiers: string[];
} {
  const labels = (property: 'rowNo' | 'bayNo' | 'tierNo') =>
    [...new Set(slots.map((slot) => String(slot[property])))].sort(compareCoordinates);
  return { rows: labels('rowNo'), bays: labels('bayNo'), tiers: labels('tierNo') };
}

/**
 * Bays a container takes on a yard row: 40/45ft also covers the next bay, as the backend footprint does.
 * A missing or unknown type counts as 20ft, the same fallback the backend uses.
 */
export function baysSpanned(containerType: ContainerType): 1 | 2 {
  return containerType?.startsWith('40') || containerType?.startsWith('45') ? 2 : 1;
}

/** The slot a 40/45ft container anchored at `slot` also covers: the next bay, same block, row and tier. */
export function nextBaySlot(yard: readonly YardSlot[], slot: YardSlot): YardSlot | undefined {
  return yard.find(
    (other) =>
      other.blockCode === slot.blockCode &&
      String(other.rowNo) === String(slot.rowNo) &&
      String(other.tierNo) === String(slot.tierNo) &&
      Number(other.bayNo) === Number(slot.bayNo) + 1,
  );
}

/**
 * Where a placement starts when none is given: the lowest free tier of the first stack
 * (block → row → bay) that still has room. A closed slot at that tier rules the stack out, and so
 * does, for a 2-bay container, a next bay (same row and tier) that is missing, closed or taken.
 * `yard` is where next bays are looked up, when `slots` is only part of it.
 */
export function firstOpenSlot(
  slots: readonly YardSlot[],
  span: 1 | 2 = 1,
  yard: readonly YardSlot[] = slots,
): YardSlot | undefined {
  const free = (slot: YardSlot | undefined) =>
    !!slot && slot.operational && !slot.occupiedByContainerId && !slot.coveredBy;
  const byPosition = [...slots].sort(
    (left, right) =>
      compareCoordinates(left.blockCode, right.blockCode) ||
      compareCoordinates(String(left.rowNo), String(right.rowNo)) ||
      compareCoordinates(String(left.bayNo), String(right.bayNo)) ||
      compareCoordinates(String(left.tierNo), String(right.tierNo)),
  );
  const decided = new Set<string>();
  for (const slot of byPosition) {
    const stack = `${slot.blockCode}|${slot.rowNo}|${slot.bayNo}`;
    if (decided.has(stack) || slot.occupiedByContainerId || slot.coveredBy) continue;
    decided.add(stack);
    if (slot.operational && (span === 1 || free(nextBaySlot(yard, slot)))) return slot;
  }
  return undefined;
}

export interface PlacementCoordinates {
  block: string;
  row: string;
  bay: string;
  tier: string;
}

/**
 * What the placement form shows. Each level keeps the user's pick while it still exists; an unset
 * or stale level aims at the first open slot under the levels above, or the first coordinate when
 * that part of the yard is full.
 */
export function resolvePlacement(
  blockCodes: readonly string[],
  slots: readonly YardSlot[],
  picked: PlacementCoordinates,
  span: 1 | 2 = 1,
): PlacementCoordinates & { rows: string[]; bays: string[]; tiers: string[] } {
  const keep = (options: readonly string[], pick: string, open: string | number | undefined) =>
    options.includes(pick) ? pick : open !== undefined ? String(open) : (options[0] ?? '');
  const inYard = slots.filter((s) => blockCodes.includes(s.blockCode));
  const block = keep(blockCodes, picked.block, firstOpenSlot(inYard, span)?.blockCode);
  const inBlock = inYard.filter((s) => s.blockCode === block);
  const { rows } = getBlockGeometry(inBlock);
  const row = keep(rows, picked.row, firstOpenSlot(inBlock, span)?.rowNo);
  const inRow = inBlock.filter((s) => String(s.rowNo) === row);
  const { bays } = getBlockGeometry(inRow);
  const bay = keep(bays, picked.bay, firstOpenSlot(inRow, span, inBlock)?.bayNo);
  const inStack = getSlotsAt(inRow, row, bay);
  const { tiers } = getBlockGeometry(inStack);
  const tier = keep(tiers, picked.tier, firstOpenSlot(inStack, span, inBlock)?.tierNo);
  return { block, row, bay, tier, rows, bays, tiers };
}

export function getSlotsAt(
  slots: readonly YardSlot[],
  row: string | number,
  bay: string | number,
  tier?: string | number,
): YardSlot[] {
  return slots
    .filter(
      (slot) =>
        String(slot.rowNo) === String(row) &&
        String(slot.bayNo) === String(bay) &&
        (tier === undefined || String(slot.tierNo) === String(tier)),
    )
    .sort(
      (left, right) =>
        compareCoordinates(String(left.tierNo), String(right.tierNo)) ||
        compareCoordinates(left.slotCode, right.slotCode),
    );
}
