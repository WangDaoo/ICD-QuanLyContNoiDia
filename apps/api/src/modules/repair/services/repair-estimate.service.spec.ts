import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  ContainerRepairStatus,
  RepairEstimateStatus,
  RepairStandard,
  DamageFace,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import type { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { RepairEstimateService } from './repair-estimate.service';

const workInstructions = {
  openSystemInstruction: jest.fn(),
  closeOpenInstructions: jest.fn(),
};

beforeEach(() => {
  workInstructions.openSystemInstruction.mockReset();
  workInstructions.closeOpenInstructions.mockReset();
  workInstructions.openSystemInstruction.mockResolvedValue(null);
  workInstructions.closeOpenInstructions.mockResolvedValue(0);
});

const actor: AuthenticatedUser = {
  id: 'user-1',
  icdId: 'site-1',
  sessionId: 'session-1',
  name: 'Test User',
  email: 'test@example.com',
  roleCodes: ['MANAGER'],
  permissionCodes: ['repair.read', 'repair.create', 'repair.approve'],
  consigneeId: null,
};

function makeEstimate(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'est-1',
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    status: RepairEstimateStatus.DRAFT,
    repairStandard: RepairStandard.IICL,
    totalCost: 100,
    currency: 'VND',
    submittedAt: null,
    approvedAt: null,
    approvedById: null,
    rejectionReason: null,
    createdAt: new Date(),
    createdById: 'user-1',
    items: [
      {
        id: 'item-1',
        estimateId: 'est-1',
        face: DamageFace.ROOF,
        quantity: 1,
        unitCost: 100,
        totalCost: 100,
        containerDamage: null,
      },
    ],
    ...overrides,
  };
}

function makePrismaMock(estimate: ReturnType<typeof makeEstimate>) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    repairEstimate: {
      findFirst: jest.fn().mockResolvedValue(estimate),
      update: jest.fn().mockResolvedValue({ ...estimate, status: RepairEstimateStatus.SUBMITTED }),
      create: jest.fn().mockResolvedValue(estimate),
    },
    repairWorkOrder: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'wo-1', estimateId: 'est-1', status: ContainerRepairStatus.PENDING }),
    },
    containerVisit: {
      findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', icdId: 'site-1' }),
      update: jest.fn().mockResolvedValue({}),
    },
  };

  const prisma = {
    containerVisit: { findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', icdId: 'site-1' }) },
    repairEstimate: {
      findFirst: jest.fn().mockResolvedValue(estimate),
      findMany: jest.fn().mockResolvedValue([estimate]),
      count: jest.fn().mockResolvedValue(1),
      create: jest.fn().mockResolvedValue(estimate),
    },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
  };

  return { tx, prisma };
}

describe('RepairEstimateService — state machine', () => {
  describe('submit', () => {
    it('transitions DRAFT → SUBMITTED', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.DRAFT });
      const { prisma, tx } = makePrismaMock(estimate);
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await service.submit('est-1', actor);

      expect(tx.repairEstimate.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'est-1' },
          data: expect.objectContaining({ status: RepairEstimateStatus.SUBMITTED }),
        }),
      );
    });

    it('rejects submission when not DRAFT', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.SUBMITTED });
      const { prisma } = makePrismaMock(estimate);
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.submit('est-1', actor)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects submission with no items', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.DRAFT, items: [] });
      const { prisma } = makePrismaMock(estimate);
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.submit('est-1', actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('approve', () => {
    it('transitions SUBMITTED → APPROVED and creates work order', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.SUBMITTED });
      const { prisma, tx } = makePrismaMock(estimate);
      tx.repairEstimate.update.mockResolvedValue({ ...estimate, status: RepairEstimateStatus.APPROVED });
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await service.approve('est-1', actor);

      expect(tx.repairEstimate.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: RepairEstimateStatus.APPROVED }),
        }),
      );
      expect(tx.repairWorkOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            estimateId: 'est-1',
            status: ContainerRepairStatus.PENDING,
          }),
        }),
      );
    });

    it('rejects approval when not SUBMITTED', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.DRAFT });
      const { prisma } = makePrismaMock(estimate);
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.approve('est-1', actor)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects approval when work order already exists (race condition guard)', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.SUBMITTED });
      const { prisma, tx } = makePrismaMock(estimate);
      tx.repairWorkOrder.findUnique.mockResolvedValue({ id: 'wo-existing', estimateId: 'est-1' });
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.approve('est-1', actor)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.repairWorkOrder.create).not.toHaveBeenCalled();
    });
  });

  describe('reject', () => {
    it('transitions SUBMITTED → REJECTED with reason', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.SUBMITTED });
      const { prisma, tx } = makePrismaMock(estimate);
      tx.repairEstimate.update.mockResolvedValue({ ...estimate, status: RepairEstimateStatus.REJECTED, rejectionReason: 'Too costly' });
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await service.reject('est-1', { reason: 'Too costly' }, actor);

      expect(tx.repairEstimate.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: RepairEstimateStatus.REJECTED,
            rejectionReason: 'Too costly',
          }),
        }),
      );
    });

    it('rejects when estimate is not SUBMITTED', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.DRAFT });
      const { prisma } = makePrismaMock(estimate);
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.reject('est-1', { reason: 'x' }, actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('revise', () => {
    it('transitions REJECTED → DRAFT', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.REJECTED, rejectionReason: 'Too costly' });
      const { prisma, tx } = makePrismaMock(estimate);
      tx.repairEstimate.update.mockResolvedValue({ ...estimate, status: RepairEstimateStatus.DRAFT, rejectionReason: null });
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await service.revise('est-1', actor);

      expect(tx.repairEstimate.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: RepairEstimateStatus.DRAFT }),
        }),
      );
    });

    it('rejects revise when not REJECTED', async () => {
      const estimate = makeEstimate({ status: RepairEstimateStatus.DRAFT });
      const { prisma } = makePrismaMock(estimate);
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.revise('est-1', actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('findById', () => {
    it('throws NotFoundException when not found', async () => {
      const { prisma } = makePrismaMock(makeEstimate());
      prisma.repairEstimate.findFirst.mockResolvedValue(null);
      const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.findById('missing', actor)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

describe('RepairEstimateService – workflow automation', () => {
  const wfActor = { id: 'user-1', icdId: 'site-1' } as never;

  it('createDraftInTx builds a DRAFT estimate from recorded damages and marks repair PENDING', async () => {
    const tx = {
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'est-draft', status: RepairEstimateStatus.DRAFT }),
      },
      containerDamage: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'dmg-1',
            face: DamageFace.ROOF,
            damageType: null,
            repairMethod: null,
            cedexComponent: null,
            cedexDamageCode: null,
            cedexRepairCode: null,
            notes: 'Thủng mái',
          },
        ]),
      },
      containerVisit: { update: jest.fn().mockResolvedValue({}) },
    };
    const service = new RepairEstimateService({} as unknown as PrismaService, workInstructions as never);

    const result = await service.createDraftInTx(tx as never, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      eirRecordId: 'eir-1',
      actorId: 'user-1',
    });

    expect(result.id).toBe('est-draft');
    expect(tx.containerDamage.findMany).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', eirRecordId: 'eir-1' },
    });
    expect(tx.repairEstimate.create).toHaveBeenCalledWith({
      data: {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        repairStandard: RepairStandard.IICL,
        currency: 'VND',
        totalCost: 0,
        createdById: 'user-1',
        items: {
          create: [
            {
              face: DamageFace.ROOF,
              damageType: null,
              repairMethod: null,
              cedexComponent: null,
              cedexDamageCode: null,
              cedexRepairCode: null,
              containerDamageId: 'dmg-1',
              quantity: 1,
              unitCost: 0,
              totalCost: 0,
              notes: 'Thủng mái',
            },
          ],
        },
      },
    });
    expect(tx.containerVisit.update).toHaveBeenCalledWith({
      where: { id: 'visit-1' },
      data: { repairStatus: ContainerRepairStatus.PENDING },
    });
  });

  it('createDraftInTx returns the existing DRAFT without creating another', async () => {
    const tx = {
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({ id: 'est-old', status: RepairEstimateStatus.DRAFT }),
        create: jest.fn(),
      },
      containerDamage: { findMany: jest.fn() },
      containerVisit: { update: jest.fn() },
    };
    const service = new RepairEstimateService({} as unknown as PrismaService, workInstructions as never);

    const result = await service.createDraftInTx(tx as never, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      actorId: 'user-1',
    });

    expect(result.id).toBe('est-old');
    expect(tx.repairEstimate.create).not.toHaveBeenCalled();
    expect(tx.containerVisit.update).not.toHaveBeenCalled();
  });

  it('create reuses the visit DRAFT estimate and replaces its items', async () => {
    const tx = {
      repairEstimateItem: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      repairEstimate: { update: jest.fn().mockResolvedValue({ id: 'est-draft' }) },
    };
    const prisma = {
      containerVisit: { findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', icdId: 'site-1' }) },
      containerDamage: { findMany: jest.fn().mockResolvedValue([]) },
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'est-draft',
          currency: 'VND',
          status: RepairEstimateStatus.DRAFT,
        }),
        create: jest.fn(),
      },
      $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    };
    const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

    await service.create(
      { containerVisitId: 'visit-1', items: [{ face: DamageFace.ROOF, unitCost: 500000 }] } as never,
      wfActor,
    );

    expect(prisma.repairEstimate.create).not.toHaveBeenCalled();
    expect(tx.repairEstimateItem.deleteMany).toHaveBeenCalledWith({ where: { estimateId: 'est-draft' } });
    expect(tx.repairEstimate.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'est-draft' },
        data: expect.objectContaining({ totalCost: 500000, currency: 'VND' }),
      }),
    );
  });

  it('submit closes the open SURVEY instruction of the visit', async () => {
    const tx = {
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'est-1',
          siteId: 'site-1',
          containerVisitId: 'visit-1',
          status: RepairEstimateStatus.DRAFT,
          items: [{ id: 'item-1' }],
        }),
        update: jest.fn().mockResolvedValue({ id: 'est-1', status: RepairEstimateStatus.SUBMITTED }),
      },
    };
    const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
    const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

    await service.submit('est-1', wfActor);

    expect(workInstructions.closeOpenInstructions).toHaveBeenCalledWith(
      tx,
      'visit-1',
      WorkInstructionType.SURVEY,
      'user-1',
    );
  });

  it('approve opens a REPAIR instruction for the visit', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'est-1',
          siteId: 'site-1',
          containerVisitId: 'visit-1',
          status: RepairEstimateStatus.SUBMITTED,
        }),
        update: jest.fn().mockResolvedValue({ id: 'est-1', status: RepairEstimateStatus.APPROVED }),
      },
      repairWorkOrder: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'wo-1' }),
      },
      containerVisit: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
    const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

    await service.approve('est-1', wfActor);

    expect(workInstructions.openSystemInstruction).toHaveBeenCalledWith(tx, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      wiType: WorkInstructionType.REPAIR,
      notes: 'Sửa chữa theo báo giá est-1',
      actorId: 'user-1',
    });
  });
});
