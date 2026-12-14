// src/modules/yard/utils/yard-footprint.util.ts

export type FootprintContainerSize = 'SIZE_20' | 'SIZE_40' | 'SIZE_45';

export interface FootprintSlot {
  id: string;
  yardBlockId: string;
  rowNo: string;
  bayNo: string;
  tierNo: string;
  slotCode: string | null;
  operational: boolean;
  supportedContainerType: string | null;
}

export interface ActivePlacement {
  containerVisitId: string;
  containerNumber: string;
  containerSize: FootprintContainerSize;
  yardSlotId: string;
}

export interface SlotOccupant {
  role: 'ANCHOR' | 'COVERED';
  containerVisitId: string;
  containerNumber: string;
  containerSize: FootprintContainerSize;
  anchorSlotId: string;
}

export type SpanIssue = 'OVERLAP' | 'NO_PARTNER_BAY';

export interface OccupancyMap {
  occupantsBySlotId: Map<string, SlotOccupant[]>;
  spanIssueBySlotId: Map<string, SpanIssue>;
}

export type PartnerBayStatus = 'NOT_NEEDED' | 'OK' | 'MISSING' | 'OCCUPIED' | 'NOT_OPERATIONAL' | 'TYPE_UNSUPPORTED';

export interface FootprintCheck {
  occupiedBy: SlotOccupant | null;
  coveredBy: SlotOccupant | null;
  partnerStatus: PartnerBayStatus;
  partnerSlot: FootprintSlot | null;
}

export function baySpan(size: FootprintContainerSize): 1 | 2 {
  // Chỉ 40/45ft trải 2 bay. Giá trị lạ/thiếu (fixture test cũ không có `size`) coi như 20ft.
  return size === 'SIZE_40' || size === 'SIZE_45' ? 2 : 1;
}

export function findPartnerSlot(anchor: FootprintSlot, slots: readonly FootprintSlot[]): FootprintSlot | null {
  const anchorBayNum = Number(anchor.bayNo);
  if (!Number.isInteger(anchorBayNum)) return null;
  const targetBay = anchorBayNum + 1;
  const candidates = slots
    .filter(
      (s) =>
        s.id !== anchor.id &&
        s.yardBlockId === anchor.yardBlockId &&
        s.rowNo === anchor.rowNo &&
        s.tierNo === anchor.tierNo &&
        Number(s.bayNo) === targetBay,
    )
    .sort((a, b) => (a.bayNo < b.bayNo ? -1 : a.bayNo > b.bayNo ? 1 : 0));
  return candidates[0] ?? null;
}

export function findPreviousBaySlot(target: FootprintSlot, slots: readonly FootprintSlot[]): FootprintSlot | null {
  const targetBayNum = Number(target.bayNo);
  if (!Number.isInteger(targetBayNum) || targetBayNum <= 1) return null;
  const prevBay = targetBayNum - 1;
  const candidates = slots.filter(
    (s) =>
      s.id !== target.id &&
      s.yardBlockId === target.yardBlockId &&
      s.rowNo === target.rowNo &&
      s.tierNo === target.tierNo &&
      Number(s.bayNo) === prevBay,
  );
  return candidates[0] ?? null;
}

export function buildOccupancyMap(slots: readonly FootprintSlot[], placements: readonly ActivePlacement[]): OccupancyMap {
  const occupantsBySlotId = new Map<string, SlotOccupant[]>();
  const spanIssueBySlotId = new Map<string, SpanIssue>();

  function addOccupant(slotId: string, occupant: SlotOccupant) {
    const list = occupantsBySlotId.get(slotId) ?? [];
    list.push(occupant);
    occupantsBySlotId.set(slotId, list);
  }

  for (const p of placements) {
    const anchorSlot = slots.find((s) => s.id === p.yardSlotId);
    if (!anchorSlot) continue;

    addOccupant(anchorSlot.id, {
      role: 'ANCHOR',
      containerVisitId: p.containerVisitId,
      containerNumber: p.containerNumber,
      containerSize: p.containerSize,
      anchorSlotId: anchorSlot.id,
    });

    if (baySpan(p.containerSize) === 2) {
      const partner = findPartnerSlot(anchorSlot, slots);
      if (partner) {
        addOccupant(partner.id, {
          role: 'COVERED',
          containerVisitId: p.containerVisitId,
          containerNumber: p.containerNumber,
          containerSize: p.containerSize,
          anchorSlotId: anchorSlot.id,
        });
      } else {
        spanIssueBySlotId.set(anchorSlot.id, 'NO_PARTNER_BAY');
      }
    }
  }

  // Compute OVERLAP: slots with >=2 occupants
  for (const [slotId, occupants] of occupantsBySlotId) {
    if (occupants.length >= 2) {
      spanIssueBySlotId.set(slotId, 'OVERLAP');
      // Also flag the anchor slots whose partner is overlapping
      for (const occ of occupants) {
        if (occ.role === 'COVERED') {
          spanIssueBySlotId.set(occ.anchorSlotId, 'OVERLAP');
        }
      }
    }
  }

  return { occupantsBySlotId, spanIssueBySlotId };
}

export function countOccupiedSlots(occupancy: OccupancyMap): number {
  return occupancy.occupantsBySlotId.size;
}

export function footprintLockSlotIds(target: FootprintSlot, size: FootprintContainerSize, slots: readonly FootprintSlot[]): string[] {
  const ids = new Set<string>();
  ids.add(target.id);
  const prev = findPreviousBaySlot(target, slots);
  if (prev) ids.add(prev.id);
  if (baySpan(size) === 2) {
    const partner = findPartnerSlot(target, slots);
    if (partner) ids.add(partner.id);
  }
  return [...ids].sort();
}

export function checkFootprint(params: {
  target: FootprintSlot;
  containerSize: FootprintContainerSize;
  containerType: string;
  slots: readonly FootprintSlot[];
  occupancy: OccupancyMap;
  ignoreVisitId?: string;
}): FootprintCheck {
  const { target, containerSize, containerType, slots, occupancy, ignoreVisitId } = params;

  const occupants = occupancy.occupantsBySlotId.get(target.id) ?? [];
  const relevantOccupants = ignoreVisitId
    ? occupants.filter((o) => o.containerVisitId !== ignoreVisitId)
    : occupants;

  const occupiedBy = relevantOccupants.find((o) => o.role === 'ANCHOR') ?? null;
  const coveredBy = relevantOccupants.find((o) => o.role === 'COVERED') ?? null;

  if (baySpan(containerSize) === 1) {
    return { occupiedBy, coveredBy, partnerStatus: 'NOT_NEEDED', partnerSlot: null };
  }

  const partner = findPartnerSlot(target, slots);
  if (!partner) {
    return { occupiedBy, coveredBy, partnerStatus: 'MISSING', partnerSlot: null };
  }

  const partnerOccupants = occupancy.occupantsBySlotId.get(partner.id) ?? [];
  const relevantPartnerOccupants = ignoreVisitId
    ? partnerOccupants.filter((o) => o.containerVisitId !== ignoreVisitId)
    : partnerOccupants;

  if (relevantPartnerOccupants.length > 0) {
    return { occupiedBy, coveredBy, partnerStatus: 'OCCUPIED', partnerSlot: partner };
  }
  if (!partner.operational) {
    return { occupiedBy, coveredBy, partnerStatus: 'NOT_OPERATIONAL', partnerSlot: partner };
  }
  if (partner.supportedContainerType !== null && partner.supportedContainerType !== containerType) {
    return { occupiedBy, coveredBy, partnerStatus: 'TYPE_UNSUPPORTED', partnerSlot: partner };
  }

  return { occupiedBy, coveredBy, partnerStatus: 'OK', partnerSlot: partner };
}
