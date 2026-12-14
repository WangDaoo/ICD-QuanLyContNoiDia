import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContainerRepairStatus, WorkInstructionType } from '../../../generated/prisma/client';
import type { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { RepairWorkOrderService } from './repair-work-order.service';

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
  id: 'user-tech-1',
  icdId: 'site-1',
  sessionId: 'session-1',
  name: 'Technician',
  email: 'tech@example.com',
  roleCodes: ['YARD_STAFF'],
  permissionCodes: ['repair.read', 'repair.execute'],
  consigneeId: null,
};

function makeWorkOrder(statusOverride: ContainerRepairStatus = ContainerRepairStatus.PENDING) {
  return {
    id: 'wo-1',
    estimateId: 'est-1',
    status: statusOverride,
    assignedToId: null,
    startedAt: null,
    completedAt: null,
    technicianNotes: null,
    createdAt: new Date(),
    estimate: {
      id: 'est-1',
      siteId: 'site-1',
      containerVisitId: 'visit-1',
    },
    assignedTo: null,
  };
}

function makePrismaMock(wo: ReturnType<typeof makeWorkOrder>) {
  const tx = {
    repairWorkOrder: {
      findFirst: jest.fn().mockResolvedValue(wo),
      update: jest.fn().mockResolvedValue({ ...wo }),
    },
    containerVisit: {
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    repairWorkOrder: {
      findFirst: jest.fn().mockResolvedValue(wo),
      findMany: jest.fn().mockResolvedValue([wo]),
      count: jest.fn().mockResolvedValue(1),
    },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
  };
  return { tx, prisma };
}

describe('RepairWorkOrderService — state machine', () => {
  describe('start', () => {
    it('transitions PENDING → IN_PROGRESS', async () => {
      const wo = makeWorkOrder(ContainerRepairStatus.PENDING);
      const { prisma, tx } = makePrismaMock(wo);
      tx.repairWorkOrder.update.mockResolvedValue({ ...wo, status: ContainerRepairStatus.IN_PROGRESS, startedAt: new Date() });
      const service = new RepairWorkOrderService(prisma as unknown as PrismaService, workInstructions as never);

      await service.start('wo-1', {}, actor);

      expect(tx.repairWorkOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: ContainerRepairStatus.IN_PROGRESS }),
        }),
      );
      expect(tx.containerVisit.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ repairStatus: ContainerRepairStatus.IN_PROGRESS }),
        }),
      );
    });

    it('rejects start when not PENDING', async () => {
      const wo = makeWorkOrder(ContainerRepairStatus.IN_PROGRESS);
      const { prisma } = makePrismaMock(wo);
      const service = new RepairWorkOrderService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.start('wo-1', {}, actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('complete', () => {
    it('transitions IN_PROGRESS → COMPLETED', async () => {
      const wo = makeWorkOrder(ContainerRepairStatus.IN_PROGRESS);
      const { prisma, tx } = makePrismaMock(wo);
      tx.repairWorkOrder.update.mockResolvedValue({ ...wo, status: ContainerRepairStatus.COMPLETED, completedAt: new Date() });
      const service = new RepairWorkOrderService(prisma as unknown as PrismaService, workInstructions as never);

      await service.complete('wo-1', { technicianNotes: 'Done' }, actor);

      expect(tx.repairWorkOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: ContainerRepairStatus.COMPLETED }),
        }),
      );
      expect(tx.containerVisit.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ repairStatus: ContainerRepairStatus.COMPLETED }),
        }),
      );
      expect(workInstructions.closeOpenInstructions).toHaveBeenCalledWith(
        expect.anything(),
        'visit-1',
        WorkInstructionType.REPAIR,
        actor.id,
      );
    });

    it('rejects complete when not IN_PROGRESS', async () => {
      const wo = makeWorkOrder(ContainerRepairStatus.PENDING);
      const { prisma } = makePrismaMock(wo);
      const service = new RepairWorkOrderService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.complete('wo-1', {}, actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('findById', () => {
    it('throws NotFoundException when not found', async () => {
      const { prisma } = makePrismaMock(makeWorkOrder());
      prisma.repairWorkOrder.findFirst.mockResolvedValue(null);
      const service = new RepairWorkOrderService(prisma as unknown as PrismaService, workInstructions as never);

      await expect(service.findById('missing', actor)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
