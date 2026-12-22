import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';
import { REQUIRED_PERMISSIONS_KEY } from '../../../common/constants/auth-metadata.constants';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import { ContainerEventService } from '../../containers/services/container-event.service';
import type { NotificationTriggerService } from '../../notifications/services/notification-trigger.service';
import { ContainerInspectionPolicy } from '../policies/container-inspection.policy';
import { ResolveInspectionHoldDto } from '../dto/resolve-inspection-hold.dto';
import { YardController } from '../yard.controller';
import { ContainerInspectionService } from './container-inspection.service';
import { YardOperationReadService } from './yard-operation-read.service';
import { YardReadinessService } from './yard-readiness.service';

const actor = { id: 'operator', icdId: 'site-a', name: 'Operator One' } as AuthenticatedUser;
function fixture() {
  const history: {
    visitId: string;
    eventType: string;
    metadata: Record<string, unknown>;
    actorId: string;
    createdAt: Date;
  }[] = [];
  const inspection = {
    id: 'hold-1',
    containerVisitId: 'visit',
    status: 'COMPLETED',
    result: 'HOLD',
    notes: 'Original finding',
    completedById: 'inspector',
    completedAt: new Date(0),
  };
  const tx = {
    $queryRaw: jest.fn(async () => []),
    containerVisit: { findFirst: jest.fn(async () => ({ id: 'visit' })) },
    containerEvent: {
      // Simulates the Prisma relation: the resolver name is only present when selected.
      findMany: jest.fn(async (args?: { select?: { actor?: unknown } }) =>
        args?.select?.actor
          ? history.map((event) => ({
              ...event,
              actor: event.actorId === actor.id ? { name: actor.name } : null,
            }))
          : history,
      ),
      create: jest.fn(async ({ data }) => {
        const event = { ...data, createdAt: new Date('2026-12-03T02:00:00Z') };
        history.push(event);
        return event;
      }),
    },
    containerInspection: {
      findFirst: jest.fn(async () => ({ ...inspection })),
      findMany: jest.fn(async ({ where }) =>
        where.status === 'COMPLETED' && !(where.id?.notIn ?? []).includes(inspection.id)
          ? [inspection]
          : [],
      ),
      update: jest.fn(),
      count: jest.fn(async ({ where }) =>
        where.result === 'HOLD' && !(where.id?.notIn ?? []).includes(inspection.id) ? 1 : 0,
      ),
    },
    containerLocationLog: { findFirst: jest.fn(async () => ({ id: 'loc', yardSlotId: 'slot' })) },
    yardMovement: { count: jest.fn(async () => 0), findMany: jest.fn(async () => []) },
    inYardBooking: { count: jest.fn(async () => 0), findMany: jest.fn(async () => []) },
  };
  const prisma = {
    ...tx,
    $transaction: jest.fn(async (callback) => callback(tx)),
  } as unknown as PrismaService;
  const service = new ContainerInspectionService(
    prisma,
    new ContainerInspectionPolicy(),
    new ContainerEventService(prisma),
    {} as NotificationTriggerService,
  );
  const resolve = (reason = 'Evidence verified') =>
    service.resolveInspectionHold(inspection.id, { reason }, actor);
  const summary = () => new YardOperationReadService(prisma).getActiveSummary('visit', actor);
  return { tx, prisma, service, resolve, summary, history, inspection };
}

describe('Inspection HOLD resolution', () => {
  it('requires yard.inspect permission on the resolution endpoint', () => {
    expect(
      Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, YardController.prototype.resolveInspectionHold),
    ).toEqual(['yard.inspect']);
  });

  it.each(['', '   ', 'a'.repeat(2001)])('rejects invalid DTO reason length %s', async (reason) => {
    expect(
      await validate(Object.assign(new ResolveInspectionHoldDto(), { reason })),
    ).not.toHaveLength(0);
  });

  it('preserves the original result and creates an audited resolution under the scoped visit lock', async () => {
    const f = fixture();
    const original = { ...f.inspection };
    await f.resolve('  Evidence verified  ');
    expect(f.inspection).toEqual(original);
    expect(f.tx.containerInspection.update).not.toHaveBeenCalled();
    expect(f.tx.$queryRaw).toHaveBeenCalledWith(
      expect.objectContaining({ values: ['visit', 'site-a'] }),
    );
    expect(f.history).toEqual([
      expect.objectContaining({
        eventType: 'INSPECTION_HOLD_RESOLVED',
        actorId: actor.id,
        visitId: 'visit',
        metadata: expect.objectContaining({
          inspectionId: 'hold-1',
          reason: 'Evidence verified',
          resolvedById: actor.id,
        }),
      }),
    ]);
  });

  it('removes only the resolved HOLD from readiness and the active operations summary', async () => {
    const f = fixture();
    const readiness = new YardReadinessService();
    expect(
      (await readiness.checkWithDb(f.tx as unknown as Prisma.TransactionClient, 'visit'))
        .inspectionHoldCount,
    ).toBe(1);
    await f.resolve();
    expect(
      (await readiness.checkWithDb(f.tx as unknown as Prisma.TransactionClient, 'visit'))
        .inspectionHoldCount,
    ).toBe(0);
    expect(await f.summary()).toMatchObject({ hasHoldInspection: false, holdInspections: [] });
    const detail = await f.service.getInspectionById('hold-1', actor);
    expect(detail).toMatchObject({
      status: 'COMPLETED',
      result: 'HOLD',
      holdResolution: {
        reason: 'Evidence verified',
        resolvedById: actor.id,
        resolvedByName: 'Operator One',
        resolvedAt: new Date('2026-12-03T02:00:00Z'),
      },
    });
    f.inspection.id = 'hold-2';
    expect(
      (await readiness.checkWithDb(f.tx as unknown as Prisma.TransactionClient, 'visit'))
        .inspectionHoldCount,
    ).toBe(1);
  });

  it('returns the resolver name so clients never show the raw user id', async () => {
    const f = fixture();
    const result = await f.resolve();
    expect(result.holdResolution).toEqual({
      resolvedAt: new Date('2026-12-03T02:00:00Z'),
      resolvedById: actor.id,
      resolvedByName: 'Operator One',
      reason: 'Evidence verified',
    });
  });

  it('reports a null resolver name when the resolving user no longer exists', async () => {
    const f = fixture();
    f.history.push({
      visitId: 'visit',
      eventType: 'INSPECTION_HOLD_RESOLVED',
      actorId: 'removed-user',
      createdAt: new Date('2026-12-03T02:00:00Z'),
      metadata: { inspectionId: 'hold-1', reason: 'Checked', resolvedById: 'removed-user' },
    });
    const detail = await f.service.getInspectionById('hold-1', actor);
    expect(detail.holdResolution).toMatchObject({ resolvedById: 'removed-user', resolvedByName: null });
  });

  it('rejects repeated resolution without a second audit event', async () => {
    const f = fixture();
    await f.resolve();
    await expect(f.resolve()).rejects.toThrow(ConflictException);
    expect(f.history).toHaveLength(1);
  });

  it('keeps HOLD active if the audit event cannot be persisted', async () => {
    const f = fixture();
    f.tx.containerEvent.create.mockRejectedValueOnce(new Error('Audit unavailable'));
    await expect(f.resolve()).rejects.toThrow('Audit unavailable');
    expect(f.history).toHaveLength(0);
    expect(f.inspection.result).toBe('HOLD');
    expect(
      (
        await new YardReadinessService().checkWithDb(
          f.tx as unknown as Prisma.TransactionClient,
          'visit',
        )
      ).inspectionHoldCount,
    ).toBe(1);
  });

  it('rechecks the resolution after acquiring the visit lock', async () => {
    const f = fixture();
    f.tx.$queryRaw.mockImplementationOnce(async () => {
      f.history.push({
        visitId: 'visit',
        eventType: 'INSPECTION_HOLD_RESOLVED',
        actorId: 'other',
        createdAt: new Date(),
        metadata: {
          inspectionId: 'hold-1',
          reason: 'Other inspector verified',
          resolvedById: 'other',
        },
      });
      return [];
    });
    await expect(f.resolve()).rejects.toThrow(ConflictException);
    expect(f.tx.containerEvent.create).not.toHaveBeenCalled();
  });

  it('requires a reason before opening a transaction', async () => {
    const f = fixture();
    await expect(f.resolve('  ')).rejects.toThrow(BadRequestException);
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(['PASS', 'FAIL'])('rejects resolution of a completed %s inspection', async (result) => {
    const f = fixture();
    f.inspection.result = result;
    await expect(f.resolve()).rejects.toThrow(ConflictException);
    expect(f.history).toHaveLength(0);
  });

  it('rejects cross-site inspection resolution before locking or reading history', async () => {
    const f = fixture();
    f.tx.containerInspection.findFirst.mockResolvedValue(null!);
    await expect(f.resolve()).rejects.toThrow(NotFoundException);
    expect(f.tx.containerInspection.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'hold-1', containerVisit: { icdId: 'site-a' } },
      }),
    );
    expect(f.tx.$queryRaw).not.toHaveBeenCalled();
    expect(f.tx.containerEvent.findMany).not.toHaveBeenCalled();
  });

  it('rejects a cross-site active summary before any operation queries', async () => {
    const f = fixture();
    f.tx.containerVisit.findFirst.mockResolvedValue(null!);
    await expect(f.summary()).rejects.toThrow(NotFoundException);
    expect(f.tx.containerVisit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'visit', icdId: actor.icdId } }),
    );
    expect(f.tx.yardMovement.findMany).not.toHaveBeenCalled();
  });
});
