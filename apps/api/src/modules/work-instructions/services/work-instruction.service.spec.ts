import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WorkInstructionStatus, WorkInstructionType } from '../../../generated/prisma/enums';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { WorkInstructionService } from './work-instruction.service';

const actor = { id: 'user-1', icdId: 'site-1' } as never;

const settingsStub = { get: jest.fn() };

beforeEach(() => {
  settingsStub.get.mockReset();
  settingsStub.get.mockResolvedValue({ autoWorkInstructions: true });
});

function makeWI(overrides: Partial<{ id: string; status: WorkInstructionStatus; siteId: string }> = {}) {
  return {
    id: 'wi-1',
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    wiType: WorkInstructionType.MOVE,
    status: WorkInstructionStatus.PENDING,
    priority: 0,
    assignedToId: null,
    targetSlotId: null,
    notes: null,
    startedAt: null,
    completedAt: null,
    createdAt: new Date(),
    createdById: 'user-1',
    ...overrides,
  };
}

function makeContainerEventTx() {
  return { containerEvent: { create: jest.fn().mockResolvedValue({}) } };
}

describe('WorkInstructionService', () => {
  describe('start', () => {
    it('transitions PENDING → IN_PROGRESS using atomic updateMany', async () => {
      const wi = makeWI();
      const updated = { ...wi, status: WorkInstructionStatus.IN_PROGRESS, startedAt: new Date() };
      const tx = {
        workInstruction: {
          findFirst: jest.fn()
            .mockResolvedValueOnce(wi)       // existence check
            .mockResolvedValueOnce(updated), // return after updateMany
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        ...makeContainerEventTx(),
      };
      const prisma = {
        $transaction: async (cb: (tx: unknown) => unknown) => cb(tx),
      };
      const service = new WorkInstructionService(prisma as never, settingsStub as never);
      const result = await service.start('wi-1', actor);
      expect(result?.status).toBe(WorkInstructionStatus.IN_PROGRESS);
      expect(tx.workInstruction.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: 'wi-1', status: WorkInstructionStatus.PENDING }),
        data: expect.objectContaining({ status: WorkInstructionStatus.IN_PROGRESS }),
      }));
      expect(tx.containerEvent.create).toHaveBeenCalled();
    });

    it('rejects if updateMany count is 0 (not PENDING)', async () => {
      const wi = makeWI({ status: WorkInstructionStatus.IN_PROGRESS });
      const tx = {
        workInstruction: {
          findFirst: jest.fn().mockResolvedValue(wi),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        ...makeContainerEventTx(),
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new WorkInstructionService(prisma as never, settingsStub as never);
      await expect(service.start('wi-1', actor)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.workInstruction.updateMany).toHaveBeenCalled();
    });

    it('throws NOT_FOUND when WI does not belong to site', async () => {
      const tx = {
        workInstruction: { findFirst: jest.fn().mockResolvedValue(null) },
        ...makeContainerEventTx(),
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new WorkInstructionService(prisma as never, settingsStub as never);
      await expect(service.start('wi-999', actor)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('complete', () => {
    it('transitions IN_PROGRESS → COMPLETED', async () => {
      const wi = makeWI({ status: WorkInstructionStatus.IN_PROGRESS });
      const updated = { ...wi, status: WorkInstructionStatus.COMPLETED, completedAt: new Date() };
      const tx = {
        workInstruction: {
          findFirst: jest.fn().mockResolvedValue(wi),
          update: jest.fn().mockResolvedValue(updated),
        },
        ...makeContainerEventTx(),
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new WorkInstructionService(prisma as never, settingsStub as never);
      const result = await service.complete('wi-1', { notes: 'Xong' }, actor);
      expect(result.status).toBe(WorkInstructionStatus.COMPLETED);
    });

    it('rejects if not IN_PROGRESS', async () => {
      const wi = makeWI({ status: WorkInstructionStatus.PENDING });
      const tx = {
        workInstruction: {
          findFirst: jest.fn().mockResolvedValue(wi),
          update: jest.fn(),
        },
        ...makeContainerEventTx(),
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new WorkInstructionService(prisma as never, settingsStub as never);
      await expect(service.complete('wi-1', {}, actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('cancel', () => {
    it('cancels a PENDING WI and emits a container event', async () => {
      const wi = makeWI({ status: WorkInstructionStatus.PENDING });
      const updated = { ...wi, status: WorkInstructionStatus.CANCELLED };
      const tx = {
        workInstruction: {
          findFirst: jest.fn().mockResolvedValue(wi),
          update: jest.fn().mockResolvedValue(updated),
        },
        ...makeContainerEventTx(),
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new WorkInstructionService(prisma as never, settingsStub as never);
      const result = await service.cancel('wi-1', actor);
      expect(result.status).toBe(WorkInstructionStatus.CANCELLED);
      expect(tx.containerEvent.create).toHaveBeenCalled();
    });

    it('rejects if already COMPLETED', async () => {
      const wi = makeWI({ status: WorkInstructionStatus.COMPLETED });
      const tx = {
        workInstruction: {
          findFirst: jest.fn().mockResolvedValue(wi),
          update: jest.fn(),
        },
        ...makeContainerEventTx(),
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new WorkInstructionService(prisma as never, settingsStub as never);
      await expect(service.cancel('wi-1', actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('WorkInstructionService – system instructions', () => {
  const makeSystemTx = () => ({
    workInstruction: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    containerEvent: { create: jest.fn() },
  });

  const input = {
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    wiType: WorkInstructionType.MOVE,
    notes: 'Di chuyển vào bãi sau gate-in',
    actorId: 'user-1',
  };

  it('creates a PENDING instruction and records WORK_INSTRUCTION_CREATED', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findFirst.mockResolvedValue(null);
    tx.workInstruction.create.mockResolvedValue(makeWI({ id: 'wi-new' }));
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const result = await service.openSystemInstruction(tx as never, input);

    expect(result?.id).toBe('wi-new');
    expect(settingsStub.get).toHaveBeenCalledWith(tx, 'site-1');
    expect(tx.workInstruction.create).toHaveBeenCalledWith({
      data: {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        wiType: WorkInstructionType.MOVE,
        priority: 0,
        notes: 'Di chuyển vào bãi sau gate-in',
        createdById: 'user-1',
      },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: {
        visitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CREATED,
        actorId: 'user-1',
        metadata: { workInstructionId: 'wi-new', wiType: WorkInstructionType.MOVE, source: 'SYSTEM' },
      },
    });
  });

  it('returns the existing open instruction instead of creating a duplicate', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findFirst.mockResolvedValue(makeWI({ id: 'wi-open' }));
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const result = await service.openSystemInstruction(tx as never, input);

    expect(result?.id).toBe('wi-open');
    expect(tx.workInstruction.findFirst).toHaveBeenCalledWith({
      where: {
        containerVisitId: 'visit-1',
        wiType: WorkInstructionType.MOVE,
        status: { in: [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS] },
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(tx.workInstruction.create).not.toHaveBeenCalled();
    expect(tx.containerEvent.create).not.toHaveBeenCalled();
  });

  it('does nothing when WORKFLOW_AUTO_WORK_INSTRUCTIONS is off', async () => {
    settingsStub.get.mockResolvedValue({ autoWorkInstructions: false });
    const tx = makeSystemTx();
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const result = await service.openSystemInstruction(tx as never, input);

    expect(result).toBeNull();
    expect(tx.workInstruction.findFirst).not.toHaveBeenCalled();
    expect(tx.workInstruction.create).not.toHaveBeenCalled();
  });

  it('closes every open instruction of the type as COMPLETED with one event each', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([
      { id: 'wi-1', siteId: 'site-1' },
      { id: 'wi-2', siteId: 'site-1' },
    ]);
    tx.workInstruction.updateMany.mockResolvedValue({ count: 2 });
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const closed = await service.closeOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );

    expect(closed).toBe(2);
    expect(tx.workInstruction.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['wi-1', 'wi-2'] } },
      data: { status: WorkInstructionStatus.COMPLETED, completedAt: expect.any(Date) },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledTimes(2);
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: {
        visitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_COMPLETED,
        actorId: 'user-1',
        metadata: { workInstructionId: 'wi-1', wiType: WorkInstructionType.MOVE, source: 'SYSTEM' },
      },
    });
  });

  it('cancels open instructions as CANCELLED', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([{ id: 'wi-1', siteId: 'site-1' }]);
    tx.workInstruction.updateMany.mockResolvedValue({ count: 1 });
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const cancelled = await service.cancelOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );

    expect(cancelled).toBe(1);
    expect(tx.workInstruction.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['wi-1'] } },
      data: { status: WorkInstructionStatus.CANCELLED },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CANCELLED,
      }),
    });
  });

  it('returns 0 without reading settings when nothing is open', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([]);
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const closed = await service.closeOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.SURVEY,
      'user-1',
    );

    expect(closed).toBe(0);
    expect(settingsStub.get).not.toHaveBeenCalled();
    expect(tx.workInstruction.updateMany).not.toHaveBeenCalled();
  });

  it('leaves open instructions untouched when automation is off', async () => {
    settingsStub.get.mockResolvedValue({ autoWorkInstructions: false });
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([{ id: 'wi-1', siteId: 'site-1' }]);
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const closed = await service.closeOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );

    expect(closed).toBe(0);
    expect(tx.workInstruction.updateMany).not.toHaveBeenCalled();
  });
});
