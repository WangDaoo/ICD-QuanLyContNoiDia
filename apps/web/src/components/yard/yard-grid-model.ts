import type { YardBlock, YardSlot } from '../../types';
import { getBlockGeometry, getSlotsAt } from './yard-model';

export type GridCell =
  | { kind: 'SLOT'; slot: YardSlot; colSpan: 1 | 2 }
  | { kind: 'MISSING'; bayNo: string }
  | { kind: 'MERGED' };

export interface BlockGrid {
  /** Bay labels sorted ascending by numeric collation. */
  bays: string[];
  /** Rows sorted ascending; within each row, tiers sorted descending (top first). */
  rows: Array<{ rowNo: string; tiers: Array<{ tierNo: string; cells: GridCell[] }> }>;
}

/** Fill numeric gaps between bays (e.g. ['01','03'] → ['01','02','03']). */
function fillBayGaps(bayNos: string[]): string[] {
  if (bayNos.length < 2) return bayNos;
  const nums = bayNos.map((b) => parseInt(b, 10));
  if (nums.some(Number.isNaN)) return bayNos;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const width = Math.max(...bayNos.map((b) => b.length));
  const result: string[] = [];
  for (let n = min; n <= max; n++) {
    result.push(String(n).padStart(width, '0'));
  }
  return result;
}

export function buildBlockGrid(slots: YardSlot[]): BlockGrid {
  const { rows: rowNos, bays: rawBayNos, tiers: tierNos } = getBlockGeometry(slots);
  const bayNos = fillBayGaps(rawBayNos);
  // Tiers descending: high tier first (spec §4.2: tầng cao ở trên)
  const tiersDesc = [...tierNos].reverse();

  const rows = rowNos.map((rowNo) => ({
    rowNo,
    tiers: tiersDesc.map((tierNo) => {
      const cells: GridCell[] = [];

      for (let i = 0; i < bayNos.length; i++) {
        const bay = bayNos[i];
        const slotsHere = getSlotsAt(slots, rowNo, bay, tierNo);

        if (slotsHere.length === 0) {
          cells.push({ kind: 'MISSING', bayNo: bay });
          continue;
        }

        // Multiple slots at same coordinate (error data): take first by slotCode ascending
        const slot = [...slotsHere].sort((a, b) =>
          String(a.slotCode).localeCompare(String(b.slotCode), 'en'),
        )[0];

        // Try to merge 40/45ft anchor with partner bay
        const size = slot.occupiedContainerSize;
        if ((size === '40' || size === '45') && !slot.spanIssue && i + 1 < bayNos.length) {
          const nextBay = bayNos[i + 1];
          const nextSlots = getSlotsAt(slots, rowNo, nextBay, tierNo);
          if (nextSlots.length > 0) {
            const nextSlot = [...nextSlots].sort((a, b) =>
              String(a.slotCode).localeCompare(String(b.slotCode), 'en'),
            )[0];
            if (nextSlot.coveredBy?.anchorSlotId === slot.id) {
              cells.push({ kind: 'SLOT', slot, colSpan: 2 });
              cells.push({ kind: 'MERGED' });
              i++; // skip partner bay
              continue;
            }
          }
        }

        cells.push({ kind: 'SLOT', slot, colSpan: 1 });
      }

      return { tierNo, cells };
    }),
  }));

  return { bays: bayNos, rows };
}

export function groupBlocksByZone(
  blocks: YardBlock[],
  zones: Array<{ id: string; name: string; colorHex?: string | null }>,
): Array<{ zoneId: string | null; name: string; colorHex: string | null; blocks: YardBlock[] }> {
  const zoneMap = new Map(zones.map((z) => [z.id, z]));
  const named = new Map<string, { zoneId: string; name: string; colorHex: string | null; blocks: YardBlock[] }>();
  const unzoned: YardBlock[] = [];

  for (const block of [...blocks].sort((a, b) => a.blockCode.localeCompare(b.blockCode, 'en'))) {
    const zoneId = block.zoneId;
    const zone = zoneId ? zoneMap.get(zoneId) : undefined;
    if (!zoneId || !zone) {
      unzoned.push(block);
    } else {
      if (!named.has(zoneId)) {
        named.set(zoneId, { zoneId, name: zone.name, colorHex: zone.colorHex ?? null, blocks: [] });
      }
      named.get(zoneId)!.blocks.push(block);
    }
  }

  const sortedNamed = [...named.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  if (unzoned.length === 0) return sortedNamed;
  return [...sortedNamed, { zoneId: null, name: 'Chưa phân khu', colorHex: null, blocks: unzoned }];
}
