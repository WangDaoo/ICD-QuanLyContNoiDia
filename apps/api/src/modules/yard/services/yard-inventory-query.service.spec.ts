import 'reflect-metadata';

// src/modules/yard/services/yard-inventory-query.service.spec.ts
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import {
  ContainerCategory,
  ContainerInspectionStatus,
  ContainerSize,
  ContainerType,
  ContainerVisitStatus,
  FullEmptyStatus,
  OperationalHoldType,
} from '../../../generated/prisma/client';
import { QueryYardInventoryDto } from '../dto/query-yard-inventory.dto';
import { YardInventoryQueryService } from './yard-inventory-query.service';

const NOW = new Date('2026-12-10T00:00:00.000Z');
const ACTOR = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 86_400_000);
}

type Counts = {
  operationalHolds: number;
  inspections: number;
  yardMovements: number;
  inYardBookings: number;
  workInstructions: number;
  troubleCases: number;
};

type SlotFixture = { blockCode: string; zoneId: string; bayNo: string; rowNo: string; tierNo: string };

function lightVisit(id: string, containerNumber: string, gateInDays: number, slot: SlotFixture | null, counts: Partial<Counts> = {}) {
  return {
    id,
    gateInAt: daysAgo(gateInDays),
    repairStatus: null,
    container: { containerNumber },
    locationLogs: slot
      ? [
          {
            startedAt: daysAgo(gateInDays),
            yardSlot: {
              id: `slot-${id}`,
              bayNo: slot.bayNo,
              rowNo: slot.rowNo,
              tierNo: slot.tierNo,
              slotCode: `${slot.blockCode}-${slot.bayNo}-${slot.rowNo}-${slot.tierNo}`,
              yardBlock: { blockCode: slot.blockCode, zoneId: slot.zoneId },
            },
          },
        ]
      : [],
    _count: {
      operationalHolds: 0,
      inspections: 0,
      yardMovements: 0,
      inYardBookings: 0,
      workInstructions: 0,
      troubleCases: 0,
      ...counts,
    },
  };
}

function detailVisit(id: string, containerNumber: string) {
  return {
    id,
    state: ContainerVisitStatus.IN_YARD,
    category: ContainerCategory.IMPORT,
    createdAt: daysAgo(30),
    repairStatus: null,
    priorityFlag: false,
    fullEmptyStatus: FullEmptyStatus.FULL,
    container: { containerNumber, isoCode: '22G1', size: ContainerSize.SIZE_20, type: ContainerType.DRY },
    shippingLine: { id: 'line-1', scacCode: 'MAEU', name: 'Maersk' },
    consignee: null,
    operationalHolds: [] as Array<{ id: string; holdType: OperationalHoldType; reason: string }>,
    inspections: [] as Array<{ id: string; status: ContainerInspectionStatus }>,
    yardMovements: [] as Array<{ id: string; status: string; toSlot: { slotCode: string | null } }>,
  };
}

const LIGHT_VISITS = [
  lightVisit('v1', 'MSKU0000001', 10, { blockCode: 'A', zoneId: 'zone-a', bayNo: '2', rowNo: '01', tierNo: '1' }, {
    operationalHolds: 1,
  }),
  lightVisit('v2', 'MSKU0000002', 2, null),
  lightVisit('v3', 'TGHU0000003', 3, { blockCode: 'A', zoneId: 'zone-a', bayNo: '10', rowNo: '01', tierNo: '1' }, {
    inspections: 1,
  }),
  lightVisit('v4', 'TGHU0000004', 1, { blockCode: 'B', zoneId: 'zone-b', bayNo: '1', rowNo: '01', tierNo: '1' }, {
    inYardBookings: 1,
    workInstructions: 2,
  }),
  lightVisit('v5', 'CAIU0000005', 6, { blockCode: 'B', zoneId: 'zone-b', bayNo: '1', rowNo: '02', tierNo: '1' }),
];

function makeDetails() {
  const v1 = detailVisit('v1', 'MSKU0000001');
  v1.operationalHolds = [{ id: 'hold-1', holdType: OperationalHoldType.CUSTOMS, reason: 'Ch\u1edd th\u00f4ng quan' }];
  const v3 = detailVisit('v3', 'TGHU0000003');
  v3.inspections = [{ id: 'insp-3', status: ContainerInspectionStatus.PENDING }];
  return [v1, detailVisit('v2', 'MSKU0000002'), v3, detailVisit('v4', 'TGHU0000004'), detailVisit('v5', 'CAIU0000005')];
}

type VisitFindManyArgs = { where: { id?: { in: string[] } } };

const DEFAULT_SNAPSHOT = {
  slots: [
    { id: 'slot-v1', yardBlockId: 'blk-a', rowNo: '01', bayNo: '2', tierNo: '1', slotCode: 'A-2-01-1', operational: true, supportedContainerType: null },
    { id: 'slot-v3', yardBlockId: 'blk-a', rowNo: '01', bayNo: '10', tierNo: '1', slotCode: 'A-10-01-1', operational: true, supportedContainerType: null },
    { id: 'slot-v4', yardBlockId: 'blk-b', rowNo: '01', bayNo: '1', tierNo: '1', slotCode: 'B-1-01-1', operational: true, supportedContainerType: null },
    { id: 'slot-v5', yardBlockId: 'blk-b', rowNo: '02', bayNo: '1', tierNo: '1', slotCode: 'B-1-02-1', operational: true, supportedContainerType: null },
  ],
  placements: [
    { containerVisitId: 'v1', containerNumber: 'MSKU0000001', containerSize: 'SIZE_20', yardSlotId: 'slot-v1' },
    { containerVisitId: 'v3', containerNumber: 'TGHU0000003', containerSize: 'SIZE_20', yardSlotId: 'slot-v3' },
    { containerVisitId: 'v4', containerNumber: 'TGHU0000004', containerSize: 'SIZE_20', yardSlotId: 'slot-v4' },
    { containerVisitId: 'v5', containerNumber: 'CAIU0000005', containerSize: 'SIZE_20', yardSlotId: 'slot-v5' },
  ],
};

function setup(lightVisits = LIGHT_VISITS) {
  const details = makeDetails();
  const prisma = {
    containerVisit: {
      findMany: jest.fn(async (args: VisitFindManyArgs) => {
        const ids = args.where.id?.in;
        return ids ? details.filter((detail) => ids.includes(detail.id)) : lightVisits;
      }),
    },
    containerInspection: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'insp-5', containerVisitId: 'v5', notes: 'Ni\u00eam ch\u00ec kh\u00f4ng kh\u1edbp' },
        { id: 'insp-4', containerVisitId: 'v4', notes: null },
      ]),
    },
    containerEvent: {
      findMany: jest.fn().mockResolvedValue([
        {
          createdAt: daysAgo(0),
          metadata: { inspectionId: 'insp-4', reason: '\u0110\u00e3 ki\u1ec3m tra l\u1ea1i', resolvedById: 'user-9' },
        },
      ]),
    },
    yardSlot: { count: jest.fn().mockResolvedValue(20) },
    icdSetting: { findUnique: jest.fn().mockResolvedValue({ value: '5' }) },
  };
  const workflowStageService = {
    annotateVisits: jest.fn(async (_icdId: string, visits: Array<{ id: string }>) =>
      visits.map((visit) => ({ ...visit, workflowStage: 'IN_YARD' as const, hasOpenTroubleCase: false })),
    ),
  };
  const footprintService = {
    loadSnapshot: jest.fn().mockResolvedValue(DEFAULT_SNAPSHOT),
  };
  const service = new YardInventoryQueryService(prisma as never, workflowStageService as never, footprintService as never);
  return { prisma, workflowStageService, footprintService, service };
}

function query(overrides: Partial<QueryYardInventoryDto> = {}): QueryYardInventoryDto {
  return Object.assign(new QueryYardInventoryDto(), overrides);
}

const FULL_SUMMARY = {
  inYard: 5,
  capacity: 20,
  occupied: 4,
  utilizationPct: 20,
  onHold: 2,
  overstay: 2,
  awaitingSlot: 1,
  pendingTasks: 4,
};

describe('YardInventoryQueryService.listInventory', () => {
  it('loads only IN_YARD visits of the actor ICD and counts capacity from operational slots', async () => {
    const { prisma, service } = setup();
    await service.listInventory(query(), ACTOR, NOW);

    expect(prisma.containerVisit.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { icdId: 'icd-1', state: ContainerVisitStatus.IN_YARD } }),
    );
    expect(prisma.yardSlot.count).toHaveBeenCalledWith({
      where: { operational: true, yardBlock: { icdId: 'icd-1', operational: true } },
    });
    expect(prisma.icdSetting.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { icdId_key: { icdId: 'icd-1', key: 'BILLING_FREE_STORAGE_DAYS' } } }),
    );
  });

  it('sorts by dwell days descending by default and returns page details in that order', async () => {
    const { service } = setup();
    const result = await service.listInventory(query(), ACTOR, NOW);

    expect(result.items.map((item) => item.containerNumber)).toEqual([
      'MSKU0000001',
      'CAIU0000005',
      'TGHU0000003',
      'MSKU0000002',
      'TGHU0000004',
    ]);
    expect(result.items.map((item) => item.rowStatus)).toEqual(['HOLD', 'HOLD', 'ATTENTION', 'AWAITING_SLOT', 'READY']);
    expect(result.meta).toEqual({ page: 1, pageSize: 50, total: 5, totalPages: 1 });
    expect(result.summary).toEqual(FULL_SUMMARY);
  });

  it('keeps the summary independent of filters', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ status: 'READY' }), ACTOR, NOW);

    expect(result.items.map((item) => item.visitId)).toEqual(['v4']);
    expect(result.meta.total).toBe(1);
    expect(result.summary).toEqual(FULL_SUMMARY);
  });

  const filterCases: Array<[string, Partial<QueryYardInventoryDto>, string[]]> = [
    ['status HOLD', { status: 'HOLD' }, ['v1', 'v5']],
    ['overstay', { overstay: true }, ['v1', 'v5']],
    ['blockCode B', { blockCode: 'B' }, ['v5', 'v4']],
    ['zoneId zone-a', { zoneId: 'zone-a' }, ['v1', 'v3']],
    ['search with spaces and lower case', { search: ' tghu 0000 ' }, ['v3', 'v4']],
  ];

  it.each(filterCases)('filters by %s', async (_label, overrides, expectedIds) => {
    const { service } = setup();
    const result = await service.listInventory(query(overrides), ACTOR, NOW);
    expect(result.items.map((item) => item.visitId)).toEqual(expectedIds);
  });

  it('paginates and loads details and workflow stages only for the page', async () => {
    const { prisma, workflowStageService, service } = setup();
    const result = await service.listInventory(
      query({ page: 2, pageSize: 2, sortBy: 'containerNumber', sortOrder: 'asc' }),
      ACTOR,
      NOW,
    );

    expect(result.items.map((item) => item.visitId)).toEqual(['v2', 'v3']);
    expect(result.meta).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(prisma.containerVisit.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: { in: ['v2', 'v3'] }, icdId: 'icd-1' } }),
    );
    expect(workflowStageService.annotateVisits).toHaveBeenCalledTimes(1);
    expect(workflowStageService.annotateVisits).toHaveBeenCalledWith('icd-1', [
      expect.objectContaining({ id: 'v2' }),
      expect.objectContaining({ id: 'v3' }),
    ]);
  });

  it('sorts by location with awaiting rows last', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ sortBy: 'location', sortOrder: 'asc' }), ACTOR, NOW);
    expect(result.items.map((item) => item.visitId)).toEqual(['v1', 'v3', 'v4', 'v5', 'v2']);
  });

  it('maps a row with operational and inspection holds, location and overstay', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ status: 'HOLD' }), ACTOR, NOW);
    const [v1, v5] = result.items;

    expect(v1).toMatchObject({
      visitId: 'v1',
      isoCode: '22G1',
      size: ContainerSize.SIZE_20,
      type: ContainerType.DRY,
      shippingLine: { id: 'line-1', scacCode: 'MAEU', name: 'Maersk' },
      location: { slotId: 'slot-v1', blockCode: 'A', zoneId: 'zone-a', bayNo: '2', rowNo: '01', tierNo: '1' },
      dwellDays: 10,
      freeDaysLimit: 5,
      isOverstay: true,
      holds: [{ id: 'hold-1', source: 'OPERATIONAL', holdType: OperationalHoldType.CUSTOMS, reason: 'Ch\u1edd th\u00f4ng quan' }],
      workflowStage: 'IN_YARD',
      hasOpenTroubleCase: false,
      pendingWorkCount: 0,
    });
    expect(v5).toMatchObject({
      visitId: 'v5',
      dwellDays: 6,
      isOverstay: true,
      holds: [{ id: 'insp-5', source: 'INSPECTION', holdType: 'INSPECTION', reason: 'Ni\u00eam ch\u00ec kh\u00f4ng kh\u1edbp' }],
    });
  });

  it('maps the open inspection and the pending work count', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ search: 'TGHU' }), ACTOR, NOW);
    const [v3, v4] = result.items;

    expect(v3).toMatchObject({ visitId: 'v3', openInspection: { id: 'insp-3', status: 'PENDING' }, pendingWorkCount: 1 });
    expect(v4).toMatchObject({ visitId: 'v4', rowStatus: 'READY', holds: [], pendingWorkCount: 3, pendingMovement: null });
  });

  it('returns zeros and skips the detail query for an empty ICD', async () => {
    const { prisma, workflowStageService, footprintService, service } = setup([]);
    footprintService.loadSnapshot.mockResolvedValue({ slots: [], placements: [] });
    prisma.yardSlot.count.mockResolvedValue(0);
    prisma.containerInspection.findMany.mockResolvedValue([]);

    const result = await service.listInventory(query(), ACTOR, NOW);

    expect(result).toEqual({
      items: [],
      meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
      summary: {
        inYard: 0,
        capacity: 0,
        occupied: 0,
        utilizationPct: 0,
        onHold: 0,
        overstay: 0,
        awaitingSlot: 0,
        pendingTasks: 0,
      },
    });
    expect(prisma.containerVisit.findMany).toHaveBeenCalledTimes(1);
    expect(workflowStageService.annotateVisits).not.toHaveBeenCalled();
  });

  it('counts occupied slots from the footprint snapshot, so one 40ft container counts 2', async () => {
    const { footprintService, service } = setup();
    footprintService.loadSnapshot.mockResolvedValue({
      slots: [
        { id: 'slot-v3', yardBlockId: 'blk-a', rowNo: '01', bayNo: '10', tierNo: '1', slotCode: 'A-10-01-1', operational: true, supportedContainerType: null },
        { id: 'slot-v3-partner', yardBlockId: 'blk-a', rowNo: '01', bayNo: '11', tierNo: '1', slotCode: 'A-11-01-1', operational: true, supportedContainerType: null },
      ],
      placements: [
        { containerVisitId: 'v3', containerNumber: 'TGHU0000003', containerSize: 'SIZE_40', yardSlotId: 'slot-v3' },
      ],
    });

    const result = await service.listInventory(query(), ACTOR, NOW);

    expect(footprintService.loadSnapshot).toHaveBeenCalledWith(expect.anything(), 'icd-1');
    expect(result.summary.occupied).toBe(2);
    // capacity = 20 (yardSlot.count mock trong setup) → 2/20 = 10%
    expect(result.summary.utilizationPct).toBe(10);
  });
});
