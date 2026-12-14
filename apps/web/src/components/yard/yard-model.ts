import type { ContainerInspection, ContainerVisit, OperationalHold, YardSlot } from '../../types';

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
