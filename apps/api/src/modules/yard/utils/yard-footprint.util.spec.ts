// src/modules/yard/utils/yard-footprint.util.spec.ts
import {
  baySpan,
  buildOccupancyMap,
  checkFootprint,
  countOccupiedSlots,
  findPartnerSlot,
  findPreviousBaySlot,
  footprintLockSlotIds,
  type ActivePlacement,
  type FootprintSlot,
} from './yard-footprint.util';

function slot(id: string, blockId: string, row: string, bay: string, tier: string, opts: Partial<FootprintSlot> = {}): FootprintSlot {
  return { id, yardBlockId: blockId, rowNo: row, bayNo: bay, tierNo: tier, slotCode: `${blockId}-${row}-${bay}-${tier}`, operational: true, supportedContainerType: null, ...opts };
}

function placement(visitId: string, num: string, size: 'SIZE_20' | 'SIZE_40' | 'SIZE_45', slotId: string): ActivePlacement {
  return { containerVisitId: visitId, containerNumber: num, containerSize: size, yardSlotId: slotId };
}

describe('baySpan', () => {
  it('returns 1 for SIZE_20', () => expect(baySpan('SIZE_20')).toBe(1));
  it('returns 2 for SIZE_40', () => expect(baySpan('SIZE_40')).toBe(2));
  it('returns 2 for SIZE_45', () => expect(baySpan('SIZE_45')).toBe(2));
});

describe('findPartnerSlot', () => {
  const slots = [
    slot('s1', 'blk', '01', '1', '1'),
    slot('s2', 'blk', '01', '2', '1'),
    slot('s3', 'blk', '01', '3', '1'),
    slot('s4', 'blk', '02', '2', '1'), // different row
    slot('s5', 'blk2', '01', '2', '1'), // different block
    slot('s6', 'blk', '01', '2', '2'), // different tier
  ];

  it('finds bay+1 slot in same block/row/tier', () => {
    const p = findPartnerSlot(slots[0]!, slots);
    expect(p?.id).toBe('s2');
  });

  it('returns null when no next-bay slot', () => {
    expect(findPartnerSlot(slots[2]!, slots)).toBeNull();
  });

  it('ignores different row, block, tier', () => {
    expect(findPartnerSlot(slots[3]!, slots)).toBeNull();
    expect(findPartnerSlot(slots[4]!, slots)).toBeNull();
    expect(findPartnerSlot(slots[5]!, slots)).toBeNull();
  });

  it('returns null when bayNo is not an integer', () => {
    const nonInt = slot('sa', 'blk', '01', '1.5', '1');
    expect(findPartnerSlot(nonInt, [...slots, slot('sb', 'blk', '01', '2.5', '1')])).toBeNull();
  });

  it('picks slot with lexically first bayNo when duplicates exist', () => {
    // "2" < "02" lexicographically → "02" is used because we pick string-ascending first
    // Actually spec says pick slot có bayNo đứng đầu theo thứ tự chuỗi tăng dần
    const dups = [slot('sa', 'blk', '01', '1', '1'), slot('sb', 'blk', '01', '02', '1'), slot('sc', 'blk', '01', '2', '1')];
    const result = findPartnerSlot(dups[0]!, dups);
    // anchor bay=1, partner must be Number(bayNo)===2: "02" < "2" string ascending → take "sb"
    expect(result?.id).toBe('sb');
  });
});

describe('findPreviousBaySlot', () => {
  const slots = [slot('p1', 'blk', '01', '1', '1'), slot('p2', 'blk', '01', '2', '1'), slot('p3', 'blk', '01', '3', '1')];
  it('finds bay-1 slot', () => expect(findPreviousBaySlot(slots[1]!, slots)?.id).toBe('p1'));
  it('returns null for bay 1 (no bay 0)', () => expect(findPreviousBaySlot(slots[0]!, slots)).toBeNull());
});

describe('buildOccupancyMap', () => {
  const allSlots = [
    slot('s1', 'blk', '01', '1', '1'),
    slot('s2', 'blk', '01', '2', '1'),
    slot('s3', 'blk', '01', '3', '1'),
  ];

  it('marks SIZE_20 as ANCHOR at its slot only', () => {
    const { occupantsBySlotId } = buildOccupancyMap(allSlots, [placement('v1', 'C1', 'SIZE_20', 's1')]);
    expect(occupantsBySlotId.get('s1')?.length).toBe(1);
    expect(occupantsBySlotId.get('s1')?.[0]?.role).toBe('ANCHOR');
    expect(occupantsBySlotId.has('s2')).toBe(false);
  });

  it('marks SIZE_40 as ANCHOR at anchor and COVERED at partner', () => {
    const { occupantsBySlotId } = buildOccupancyMap(allSlots, [placement('v2', 'C2', 'SIZE_40', 's1')]);
    expect(occupantsBySlotId.get('s1')?.[0]?.role).toBe('ANCHOR');
    expect(occupantsBySlotId.get('s2')?.[0]?.role).toBe('COVERED');
  });

  it('sets NO_PARTNER_BAY when 40ft is at last bay', () => {
    const { spanIssueBySlotId } = buildOccupancyMap(allSlots, [placement('v3', 'C3', 'SIZE_40', 's3')]);
    expect(spanIssueBySlotId.get('s3')).toBe('NO_PARTNER_BAY');
  });

  it('sets OVERLAP when two containers share a slot, marks both anchor and partner', () => {
    const placements = [
      placement('v1', 'C1', 'SIZE_20', 's2'), // anchor at s2
      placement('v2', 'C2', 'SIZE_40', 's1'), // anchor s1, partner s2
    ];
    const { spanIssueBySlotId } = buildOccupancyMap(allSlots, placements);
    // s2 has two occupants
    expect(spanIssueBySlotId.get('s2')).toBe('OVERLAP');
    // anchor s1 also flagged OVERLAP because its partner s2 overlaps
    expect(spanIssueBySlotId.get('s1')).toBe('OVERLAP');
  });
});

describe('countOccupiedSlots', () => {
  it('counts slots with at least 1 occupant', () => {
    const slots2 = [slot('a', 'blk', '01', '1', '1'), slot('b', 'blk', '01', '2', '1')];
    const occ = buildOccupancyMap(slots2, [placement('v1', 'C1', 'SIZE_40', 'a')]);
    expect(countOccupiedSlots(occ)).toBe(2);
  });
  it('returns 0 when no placements', () => {
    expect(countOccupiedSlots(buildOccupancyMap([], []))).toBe(0);
  });
});

describe('footprintLockSlotIds', () => {
  const lockSlots = [
    slot('id-1', 'blk', '01', '1', '1'),
    slot('id-2', 'blk', '01', '2', '1'),
    slot('id-3', 'blk', '01', '3', '1'),
  ];

  it('for SIZE_20 at bay 2: locks [bay1, bay2] sorted by id', () => {
    const ids = footprintLockSlotIds(lockSlots[1]!, 'SIZE_20', lockSlots);
    expect(ids).toEqual(['id-1', 'id-2']);
  });

  it('for SIZE_40 at bay 1: locks [bay1, bay2] sorted by id (no previous bay)', () => {
    const ids = footprintLockSlotIds(lockSlots[0]!, 'SIZE_40', lockSlots);
    expect(ids).toEqual(['id-1', 'id-2']);
  });

  it('for SIZE_40 at bay 2: locks [bay1, bay2, bay3] sorted by id', () => {
    const ids = footprintLockSlotIds(lockSlots[1]!, 'SIZE_40', lockSlots);
    expect(ids).toEqual(['id-1', 'id-2', 'id-3']);
  });

  it('sorts by id ascending regardless of discovery order', () => {
    const reversed = [
      slot('z-prev', 'blk', '01', '1', '1'),
      slot('a-target', 'blk', '01', '2', '1'),
      slot('m-partner', 'blk', '01', '3', '1'),
    ];
    const ids = footprintLockSlotIds(reversed[1]!, 'SIZE_40', reversed);
    expect(ids).toEqual(['a-target', 'm-partner', 'z-prev']);
  });
});

describe('checkFootprint', () => {
  const cfSlots = [
    slot('t', 'blk', '01', '2', '1'),   // target (bay 2)
    slot('prev', 'blk', '01', '1', '1'), // bay 1
    slot('partner', 'blk', '01', '3', '1'), // bay 3
  ];

  const emptyOcc = buildOccupancyMap(cfSlots, []);

  it('returns all null/NOT_NEEDED for 20ft into empty slot', () => {
    const r = checkFootprint({ target: cfSlots[0]!, containerSize: 'SIZE_20', containerType: 'DRY', slots: cfSlots, occupancy: emptyOcc });
    expect(r.occupiedBy).toBeNull();
    expect(r.coveredBy).toBeNull();
    expect(r.partnerStatus).toBe('NOT_NEEDED');
    expect(r.partnerSlot).toBeNull();
  });

  it('Rule 1: occupiedBy when ANCHOR occupant at target (excluding ignoreVisitId)', () => {
    const occ = buildOccupancyMap(cfSlots, [placement('v1', 'C1', 'SIZE_20', 't')]);
    const r = checkFootprint({ target: cfSlots[0]!, containerSize: 'SIZE_20', containerType: 'DRY', slots: cfSlots, occupancy: occ });
    expect(r.occupiedBy?.containerVisitId).toBe('v1');
    // ignored when same visit
    const r2 = checkFootprint({ target: cfSlots[0]!, containerSize: 'SIZE_20', containerType: 'DRY', slots: cfSlots, occupancy: occ, ignoreVisitId: 'v1' });
    expect(r2.occupiedBy).toBeNull();
  });

  it('Rule 2: coveredBy when COVERED occupant at target', () => {
    const occ = buildOccupancyMap(cfSlots, [placement('v2', 'C2', 'SIZE_40', 'prev')]);
    const r = checkFootprint({ target: cfSlots[0]!, containerSize: 'SIZE_20', containerType: 'DRY', slots: cfSlots, occupancy: occ });
    expect(r.coveredBy?.containerVisitId).toBe('v2');
  });

  it('Rule 3: MISSING when 40ft has no partner bay', () => {
    const noPartnerSlots = [slot('lone', 'blk', '01', '3', '1')];
    const r = checkFootprint({ target: noPartnerSlots[0]!, containerSize: 'SIZE_40', containerType: 'DRY', slots: noPartnerSlots, occupancy: buildOccupancyMap(noPartnerSlots, []) });
    expect(r.partnerStatus).toBe('MISSING');
  });

  it('Rule 4: OCCUPIED when partner has occupant (excluding ignoreVisitId)', () => {
    const occ = buildOccupancyMap(cfSlots, [placement('v3', 'C3', 'SIZE_20', 'partner')]);
    const r = checkFootprint({ target: cfSlots[0]!, containerSize: 'SIZE_40', containerType: 'DRY', slots: cfSlots, occupancy: occ });
    expect(r.partnerStatus).toBe('OCCUPIED');
    // 40ft dịch 1 bay (partner is itself): same visit is ignored
    const occ2 = buildOccupancyMap(cfSlots, [placement('v4', 'C4', 'SIZE_40', 't')]);
    const r2 = checkFootprint({ target: cfSlots[0]!, containerSize: 'SIZE_40', containerType: 'DRY', slots: cfSlots, occupancy: occ2, ignoreVisitId: 'v4' });
    expect(r2.partnerStatus).toBe('OK');
  });

  it('Rule 5: NOT_OPERATIONAL when partner slot is not operational', () => {
    const inopSlots = [
      slot('t2', 'blk', '01', '2', '1'),
      slot('p2', 'blk', '01', '3', '1', { operational: false }),
    ];
    const r = checkFootprint({ target: inopSlots[0]!, containerSize: 'SIZE_40', containerType: 'DRY', slots: inopSlots, occupancy: buildOccupancyMap(inopSlots, []) });
    expect(r.partnerStatus).toBe('NOT_OPERATIONAL');
  });

  it('Rule 6: TYPE_UNSUPPORTED when partner supportedContainerType mismatches', () => {
    const typedSlots = [
      slot('t3', 'blk', '01', '2', '1'),
      slot('p3', 'blk', '01', '3', '1', { supportedContainerType: 'REEFER' }),
    ];
    const r = checkFootprint({ target: typedSlots[0]!, containerSize: 'SIZE_40', containerType: 'DRY', slots: typedSlots, occupancy: buildOccupancyMap(typedSlots, []) });
    expect(r.partnerStatus).toBe('TYPE_UNSUPPORTED');
  });

  it('Rule 6 passes when containerType matches supportedContainerType', () => {
    const typedSlots2 = [
      slot('t4', 'blk', '01', '2', '1'),
      slot('p4', 'blk', '01', '3', '1', { supportedContainerType: 'REEFER' }),
    ];
    const r = checkFootprint({ target: typedSlots2[0]!, containerSize: 'SIZE_40', containerType: 'REEFER', slots: typedSlots2, occupancy: buildOccupancyMap(typedSlots2, []) });
    expect(r.partnerStatus).toBe('OK');
  });

  it('partnerStatus priority: MISSING beats OCCUPIED', () => {
    const noPartner2 = [slot('t5', 'blk', '01', '3', '1')];
    const occ = buildOccupancyMap(noPartner2, [placement('v5', 'C5', 'SIZE_20', 't5')]);
    const r = checkFootprint({ target: noPartner2[0]!, containerSize: 'SIZE_40', containerType: 'DRY', slots: noPartner2, occupancy: occ });
    expect(r.partnerStatus).toBe('MISSING');
  });
});
