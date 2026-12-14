import {
  ContainerVisitStatus,
  Prisma,
  WorkInstructionType,
  YardLocationSource,
} from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import type { ContainerEventService } from '../../containers/services/container-event.service';
import type { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { YardAssignmentPolicy } from '../policies/yard-assignment.policy';
import type { YardRecommendationService } from '../recommendation/yard-recommendation.service';
import { YardAssignmentService } from './yard-assignment.service';
import type { YardLocationService } from './yard-location.service';
import type { YardFootprintService } from './yard-footprint.service';

describe('YardAssignmentService', () => {
  let service: YardAssignmentService;
  let mockPrisma: {
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
    containerVisit: { findFirst: jest.Mock };
    yardSlot: { findFirst: jest.Mock };
    containerLocationLog: { findFirst: jest.Mock; create: jest.Mock };
  };
  let mockPolicy: YardAssignmentPolicy;
  let mockLocationService: { findCurrentForVisit: jest.Mock };
  let mockEventService: { record: jest.Mock };
  let mockRecommendationService: { getRecommendations: jest.Mock; recordFeedback: jest.Mock };
  const mockWorkInstructions = { closeOpenInstructions: jest.fn() };
  let mockFootprintService: { loadSnapshot: jest.Mock; lockSlots: jest.Mock };

  const sampleActor: AuthenticatedUser = {
    id: 'user-1',
    sessionId: 'session-1',
    name: 'Yard Operator',
    email: 'yard@icd.local',
    roleCodes: ['YARD_OPERATOR'],
    icdId: 'icd-1',
    permissionCodes: ['YARD_UPDATE', 'YARD_READ'],
    consigneeId: null,
  };

  const sampleVisit = {
    id: 'visit-1',
    icdId: 'icd-1',
    state: ContainerVisitStatus.IN_YARD,
    category: 'IMPORT',
    grossWeight: new Prisma.Decimal(20000),
    container: {
      containerNumber: 'TCKU1234567',
      type: 'DRY_40',
    },
    reception: {
      actualWeight: new Prisma.Decimal(20000),
    },
  };

  const sampleSlot = {
    id: 'slot-1',
    slotCode: 'A-01-01-1',
    yardBlockId: 'block-1',
    rowNo: '01',
    bayNo: '01',
    tierNo: '1',
    reeferPower: false,
    maxWeight: new Prisma.Decimal(30000),
    operational: true,
    supportedContainerType: null,
    yardBlock: {
      id: 'block-1',
      blockCode: 'A',
      operational: true,
    },
  };

  beforeEach(() => {
    mockPrisma = {
      $transaction: jest.fn(async (cb) => cb(mockPrisma)),
      $queryRaw: jest.fn().mockResolvedValue([]),
      containerVisit: {
        findFirst: jest.fn().mockResolvedValue(sampleVisit),
      },
      yardSlot: {
        findFirst: jest.fn().mockResolvedValue(sampleSlot),
      },
      containerLocationLog: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'loc-1',
          containerVisitId: 'visit-1',
          yardSlotId: 'slot-1',
          source: YardLocationSource.ML,
          recommendationId: 'rec-1',
          startedAt: new Date(),
          endedAt: null,
          yardSlot: sampleSlot,
        }),
      },
    };

    mockPolicy = new YardAssignmentPolicy();
    mockLocationService = {
      findCurrentForVisit: jest.fn().mockResolvedValue(null),
    };
    mockEventService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    mockRecommendationService = {
      getRecommendations: jest.fn().mockResolvedValue({ algorithm: 'ML_RERANK', data: [] }),
      recordFeedback: jest.fn().mockResolvedValue(undefined),
    };
    mockWorkInstructions.closeOpenInstructions.mockReset().mockResolvedValue(1);

    mockFootprintService = {
      // Mặc định snapshot rỗng: fixture cũ không có size → coi như 20ft → không bị chặn → 2 test cũ giữ nguyên.
      loadSnapshot: jest.fn().mockResolvedValue({ slots: [], placements: [] }),
      lockSlots: jest.fn().mockResolvedValue(undefined),
    };

    service = new YardAssignmentService(
      mockPrisma as unknown as PrismaService,
      mockPolicy,
      mockLocationService as unknown as YardLocationService,
      mockEventService as unknown as ContainerEventService,
      mockRecommendationService as unknown as YardRecommendationService,
      mockWorkInstructions as unknown as WorkInstructionService,
      mockFootprintService as unknown as YardFootprintService,
    );
  });

  it('delegates getRecommendations to recommendation service', async () => {
    await service.getRecommendations('visit-1', sampleActor);
    expect(mockRecommendationService.getRecommendations).toHaveBeenCalledWith('visit-1', sampleActor);
  });

  it('assigns slot with ML source, links recommendationId and triggers feedback recording', async () => {
    mockPrisma.containerLocationLog.findFirst
      .mockResolvedValueOnce({
        id: 'loc-1',
        containerVisitId: 'visit-1',
        yardSlotId: 'slot-1',
        source: YardLocationSource.ML,
        recommendationId: 'rec-1',
        startedAt: new Date(),
        endedAt: null,
        yardSlot: sampleSlot,
      });

    await service.assign(
      'visit-1',
      {
        yardSlotId: 'slot-1',
        source: 'ML',
        recommendationId: 'rec-1',
      },
      sampleActor,
    );

    expect(mockPrisma.containerLocationLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        containerVisitId: 'visit-1',
        yardSlotId: 'slot-1',
        source: YardLocationSource.ML,
        recommendationId: 'rec-1',
      }),
    });

    expect(mockRecommendationService.recordFeedback).toHaveBeenCalledWith(
      mockPrisma,
      'rec-1',
      'slot-1',
    );

    expect(mockEventService.record).toHaveBeenCalledWith(
      mockPrisma,
      expect.objectContaining({
        containerVisitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.YARD_ASSIGNED,
        metadataJson: expect.objectContaining({
          source: 'ML',
          recommendationId: 'rec-1',
        }),
      }),
    );
    expect(mockWorkInstructions.closeOpenInstructions).toHaveBeenCalledWith(
      mockPrisma,
      'visit-1',
      WorkInstructionType.MOVE,
      sampleActor.id,
    );
  });

  describe('checkSlot với footprint', () => {
    it('returns YARD_SLOT_COVERED when target slot is covered by 40ft container', async () => {
      // 40ft at slot-1 → covers slot-2
      mockFootprintService.loadSnapshot.mockResolvedValue({
        slots: [
          { id: 'slot-1', yardBlockId: 'block-1', rowNo: '01', bayNo: '01', tierNo: '1', slotCode: 'A-01-01-1', operational: true, supportedContainerType: null },
          { id: 'slot-2', yardBlockId: 'block-1', rowNo: '01', bayNo: '02', tierNo: '1', slotCode: 'A-01-02-1', operational: true, supportedContainerType: null },
        ],
        placements: [
          { containerVisitId: 'other-visit', containerNumber: 'COVU1234567', containerSize: 'SIZE_40', yardSlotId: 'slot-1' },
        ],
      });
      // checkSlot for slot-2 (bay 02) with a 20ft container
      mockPrisma.yardSlot.findFirst.mockResolvedValue({ ...sampleSlot, id: 'slot-2', bayNo: '02', slotCode: 'A-01-02-1' });
      const result = await service.checkSlot('visit-1', 'slot-2', sampleActor);
      expect(result.blockers.some((b: { code: string }) => b.code === 'YARD_SLOT_COVERED')).toBe(true);
    });

    it('returns YARD_PARTNER_BAY_MISSING when 40ft is at last bay', async () => {
      mockFootprintService.loadSnapshot.mockResolvedValue({
        slots: [{ id: 'slot-3', yardBlockId: 'block-1', rowNo: '01', bayNo: '03', tierNo: '1', slotCode: 'A-01-03-1', operational: true, supportedContainerType: null }],
        placements: [],
      });
      mockPrisma.yardSlot.findFirst.mockResolvedValue({ ...sampleSlot, id: 'slot-3', bayNo: '03', slotCode: 'A-01-03-1' });
      // Container size 40 from visit
      mockPrisma.containerVisit.findFirst.mockResolvedValue({ ...sampleVisit, container: { ...sampleVisit.container, size: 'SIZE_40' } });
      const result = await service.checkSlot('visit-1', 'slot-3', sampleActor);
      expect(result.blockers.some((b: { code: string }) => b.code === 'YARD_PARTNER_BAY_MISSING')).toBe(true);
    });

    it('assign rejects with YARD_SLOT_COVERED when second loadSnapshot shows target covered by 40ft container', async () => {
      const anchorSlot = { id: 'anchor-slot', yardBlockId: 'block-1', rowNo: '01', bayNo: '01', tierNo: '1', slotCode: 'A-01-01-1', operational: true, supportedContainerType: null };
      const targetSlotGeom = { id: 'target-slot', yardBlockId: 'block-1', rowNo: '01', bayNo: '02', tierNo: '1', slotCode: 'A-01-02-1', operational: true, supportedContainerType: null };

      mockPrisma.yardSlot.findFirst.mockResolvedValue({
        ...sampleSlot,
        id: 'target-slot',
        bayNo: '02',
        slotCode: 'A-01-02-1',
        yardBlockId: 'block-1',
      });

      // First loadSnapshot: empty placements (before lock – geometry only)
      // Second loadSnapshot: a 40ft container anchored at bay 01 covers bay 02 (target)
      mockFootprintService.loadSnapshot
        .mockResolvedValueOnce({ slots: [anchorSlot, targetSlotGeom], placements: [] })
        .mockResolvedValueOnce({
          slots: [anchorSlot, targetSlotGeom],
          placements: [
            { containerVisitId: 'other-visit', containerNumber: 'COVU1234567', containerSize: 'SIZE_40', yardSlotId: 'anchor-slot' },
          ],
        });

      await expect(
        service.assign('visit-1', { yardSlotId: 'target-slot', source: 'MANUAL' } as never, sampleActor),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          blockers: expect.arrayContaining([
            expect.objectContaining({ code: 'YARD_SLOT_COVERED' }),
          ]),
        }),
      });
    });

    it('assign locks target, previous bay and partner bay in ascending id order', async () => {
      mockPrisma.containerVisit.findFirst.mockResolvedValue({
        ...sampleVisit,
        container: { ...sampleVisit.container, size: 'SIZE_40' },
      });
      mockFootprintService.loadSnapshot.mockResolvedValue({
        slots: [
          { id: 'id-3', yardBlockId: 'block-1', rowNo: '01', bayNo: '03', tierNo: '1', slotCode: 'A-01-03-1', operational: true, supportedContainerType: null },
          { id: 'id-1', yardBlockId: 'block-1', rowNo: '01', bayNo: '01', tierNo: '1', slotCode: 'A-01-01-1', operational: true, supportedContainerType: null },
          { id: 'id-2', yardBlockId: 'block-1', rowNo: '01', bayNo: '02', tierNo: '1', slotCode: 'A-01-02-1', operational: true, supportedContainerType: null },
        ],
        placements: [],
      });
      mockPrisma.yardSlot.findFirst.mockResolvedValue({ ...sampleSlot, id: 'id-2', bayNo: '02', slotCode: 'A-01-02-1' });

      // Test này chỉ kiểm tra bước khoá; phần ghi log sau đó đã có test "assigns slot with ML source" lo.
      await service.assign('visit-1', { yardSlotId: 'id-2', source: 'MANUAL' } as never, sampleActor).catch(() => undefined);

      // bay 01 (ô trước, có thể đang neo cont 40ft che sang) + bay 02 (đích) + bay 03 (ô thứ 2 của cont 40ft)
      expect(mockFootprintService.lockSlots).toHaveBeenCalledWith(mockPrisma, 'icd-1', ['id-1', 'id-2', 'id-3']);
    });
  });
});
