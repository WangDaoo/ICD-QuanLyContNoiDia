// src/modules/yard/services/yard-catalog.service.spec.ts
import type { PrismaService } from '../../../database/prisma.service';
import type { YardFootprintService } from './yard-footprint.service';
import { YardCatalogService } from './yard-catalog.service';

function makeSlot(id: string, blockId: string, blockCode: string, bay: string, row = '01', tier = '1') {
  return {
    id,
    yardBlockId: blockId,
    rowNo: row,
    bayNo: bay,
    tierNo: tier,
    slotCode: `${blockCode}-${bay}-${row}-${tier}`,
    supportedContainerType: null,
    reeferPower: false,
    maxWeight: null,
    operational: true,
    yardBlock: { id: blockId, blockCode, icdId: 'icd-1', operational: true, zoneId: null, name: null, createdAt: new Date(), updatedAt: new Date() },
    locationLogs: [],
  };
}

describe('YardCatalogService.findSlots — footprint fields', () => {
  it('status = OCCUPIED and coveredBy set for partner bay (anchor outside page)', async () => {
    const anchorSlot = makeSlot('s1', 'blk-1', 'A', '1');
    const partnerSlot = makeSlot('s2', 'blk-1', 'A', '2');

    const prisma = {
      yardSlot: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([partnerSlot]),
      },
      $transaction: jest.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    };

    const footprintService: Partial<YardFootprintService> = {
      loadSnapshot: jest.fn().mockResolvedValue({
        slots: [
          { id: 's1', yardBlockId: 'blk-1', rowNo: '01', bayNo: '1', tierNo: '1', slotCode: 'A-1-01-1', operational: true, supportedContainerType: null },
          { id: 's2', yardBlockId: 'blk-1', rowNo: '01', bayNo: '2', tierNo: '1', slotCode: 'A-2-01-1', operational: true, supportedContainerType: null },
        ],
        placements: [
          { containerVisitId: 'v1', containerNumber: 'BIG1234567', containerSize: 'SIZE_40', yardSlotId: 's1' },
        ],
      }),
    };

    const service = new YardCatalogService(prisma as unknown as PrismaService, footprintService as unknown as YardFootprintService);
    const actor = { id: 'u1', icdId: 'icd-1' } as never;
    const query = { page: 1, pageSize: 50, yardBlockId: 'blk-1' } as never;
    const result = await service.findSlots(query, actor);

    const partner = result.data.find((s) => s.id === 's2');
    expect(partner?.status).toBe('OCCUPIED');
    expect(partner?.coveredBy?.containerNumber).toBe('BIG1234567');
    expect(partner?.coveredBy?.anchorSlotId).toBe('s1');
    expect(partner?.currentContainer).toBeNull(); // covered không có currentContainer
  });

  it('spanIssue = NO_PARTNER_BAY and status = OCCUPIED for 40ft anchored at the last bay of a row', async () => {
    // The anchor is at the last bay — no bay+1 exists in the snapshot.
    const anchorSlot = {
      ...makeSlot('s-last', 'blk-3', 'C', '05'),
      locationLogs: [{
        containerVisitId: 'v-last',
        startedAt: new Date(),
        containerVisit: { container: { containerNumber: 'BIG4000001', size: 'SIZE_40' } },
      }],
    };
    const prisma = {
      yardSlot: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([anchorSlot]),
      },
      $transaction: jest.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    // Snapshot has only the anchor slot — no bay 06 partner exists.
    const footprintService: Partial<YardFootprintService> = {
      loadSnapshot: jest.fn().mockResolvedValue({
        slots: [
          { id: 's-last', yardBlockId: 'blk-3', rowNo: '01', bayNo: '05', tierNo: '1', slotCode: 'C-05-01-1', operational: true, supportedContainerType: null },
        ],
        placements: [
          { containerVisitId: 'v-last', containerNumber: 'BIG4000001', containerSize: 'SIZE_40', yardSlotId: 's-last' },
        ],
      }),
    };
    const service = new YardCatalogService(prisma as unknown as PrismaService, footprintService as unknown as YardFootprintService);
    const result = await service.findSlots({ page: 1, pageSize: 50 } as never, { id: 'u1', icdId: 'icd-1' } as never);
    const slot = result.data.find((s) => s.id === 's-last');
    expect(slot?.spanIssue).toBe('NO_PARTNER_BAY');
    expect(slot?.status).toBe('OCCUPIED');
  });

  it('spanIssue = OVERLAP when a 40ft partner bay is already occupied by another container', async () => {
    // Container A (40ft) anchored at bay 01 → covers bay 02.
    // Container B (20ft) also anchored at bay 02 → OVERLAP on bay 02 and back-flagged onto bay 01.
    const anchorSlot = makeSlot('s-anchor', 'blk-4', 'D', '01');
    const partnerSlot = {
      ...makeSlot('s-partner', 'blk-4', 'D', '02'),
      locationLogs: [{
        containerVisitId: 'v-b',
        startedAt: new Date(),
        containerVisit: { container: { containerNumber: 'SML9999999', size: 'SIZE_20' } },
      }],
    };
    const prisma = {
      yardSlot: {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue([anchorSlot, partnerSlot]),
      },
      $transaction: jest.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    const footprintService: Partial<YardFootprintService> = {
      loadSnapshot: jest.fn().mockResolvedValue({
        slots: [
          { id: 's-anchor', yardBlockId: 'blk-4', rowNo: '01', bayNo: '01', tierNo: '1', slotCode: 'D-01-01-1', operational: true, supportedContainerType: null },
          { id: 's-partner', yardBlockId: 'blk-4', rowNo: '01', bayNo: '02', tierNo: '1', slotCode: 'D-02-01-1', operational: true, supportedContainerType: null },
        ],
        placements: [
          { containerVisitId: 'v-a', containerNumber: 'BIG4000002', containerSize: 'SIZE_40', yardSlotId: 's-anchor' },
          { containerVisitId: 'v-b', containerNumber: 'SML9999999', containerSize: 'SIZE_20', yardSlotId: 's-partner' },
        ],
      }),
    };
    const service = new YardCatalogService(prisma as unknown as PrismaService, footprintService as unknown as YardFootprintService);
    const result = await service.findSlots({ page: 1, pageSize: 50 } as never, { id: 'u1', icdId: 'icd-1' } as never);
    const anchor = result.data.find((s) => s.id === 's-anchor');
    const partner = result.data.find((s) => s.id === 's-partner');
    expect(anchor?.spanIssue).toBe('OVERLAP');
    expect(anchor?.status).toBe('OCCUPIED');
    expect(partner?.spanIssue).toBe('OVERLAP');
    expect(partner?.status).toBe('OCCUPIED');
  });

  it('currentContainer includes containerSize for anchor slot', async () => {
    const anchor = {
      ...makeSlot('s3', 'blk-2', 'B', '1'),
      locationLogs: [{
        containerVisitId: 'v2',
        startedAt: new Date(),
        containerVisit: { container: { containerNumber: 'SML1234567', size: 'SIZE_20' } },
      }],
    };
    const prisma = {
      yardSlot: { count: jest.fn().mockResolvedValue(1), findMany: jest.fn().mockResolvedValue([anchor]) },
      $transaction: jest.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    const footprintService: Partial<YardFootprintService> = {
      loadSnapshot: jest.fn().mockResolvedValue({
        slots: [{ id: 's3', yardBlockId: 'blk-2', rowNo: '01', bayNo: '1', tierNo: '1', slotCode: 'B-1-01-1', operational: true, supportedContainerType: null }],
        placements: [{ containerVisitId: 'v2', containerNumber: 'SML1234567', containerSize: 'SIZE_20', yardSlotId: 's3' }],
      }),
    };
    const service = new YardCatalogService(prisma as unknown as PrismaService, footprintService as unknown as YardFootprintService);
    const result = await service.findSlots({ page: 1, pageSize: 50 } as never, { id: 'u1', icdId: 'icd-1' } as never);
    const slot = result.data.find((s) => s.id === 's3');
    expect(slot?.currentContainer?.containerSize).toBe('SIZE_20');
    expect(slot?.coveredBy).toBeNull();
    expect(slot?.spanIssue).toBeNull();
  });
});
