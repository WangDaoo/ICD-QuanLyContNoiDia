import { WorkQueueService } from './work-queue.service';
import { WorkQueueUrgencyService } from './work-queue-urgency.service';
import type { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';

describe('WorkQueueService yard projections', () => {
  const now = new Date();
  const visit = { id: 'visit-1', container: { containerNumber: 'TEST1234567' } };
  function setup(permissions: string[], bookingType = 'STUFFING') {
    const row = {
      id: 'op-1',
      containerVisitId: visit.id,
      containerVisit: visit,
      status: 'PENDING',
      createdAt: now,
      scheduledAt: now,
      bookingType,
    };
    const prisma = {
      icdSetting: { findUnique: jest.fn().mockResolvedValue(null) },
      yardMovement: { findMany: jest.fn().mockResolvedValue([row]) },
      containerInspection: { findMany: jest.fn().mockResolvedValue([row]) },
      inYardBooking: { findMany: jest.fn().mockResolvedValue([row]) },
    };
    const service = new WorkQueueService(
      prisma as unknown as PrismaService,
      new WorkQueueUrgencyService(),
    );
    const actor = {
      icdId: 'icd-1',
      roleCodes: ['YARD_STAFF'],
      permissionCodes: permissions,
    } as AuthenticatedUser;
    return { prisma, service, actor };
  }
  it.each([
    ['INSPECTION', 'Kiểm tra tại bãi'],
    ['STRIPPING', 'Rút hàng tại bãi'],
    ['STUFFING', 'Đóng hàng tại bãi'],
  ])(
    'projects open %s bookings with the correct task title and visit identifier',
    async (bookingType, title) => {
      const { prisma, service, actor } = setup(['yard.booking'], bookingType);
      const queue = await service.getWorkQueue(actor, {
        type: 'YARD_OPERATIONS',
        page: 1,
        pageSize: 20,
        sortOrder: 'desc',
      });
      expect(queue.data).toEqual([
        expect.objectContaining({
          assignedRoles: ['OPERATOR','YARD_STAFF'],
          entityType: 'IN_YARD_BOOKING',
          entityId: 'op-1',
          title: `${title}: ${visit.container.containerNumber}`,
          metadata: expect.objectContaining({ containerVisitId: 'visit-1' }),
        }),
      ]);
      expect(prisma.inYardBooking.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { containerVisit: { icdId: 'icd-1' }, status: { in: ['PENDING', 'IN_PROGRESS'] } },
        }),
      );
      expect(prisma.yardMovement.findMany).not.toHaveBeenCalled();
    },
  );
  it('includes visit metadata for movements and inspections without querying unauthorized bookings', async () => {
    const { prisma, service, actor } = setup(['yard.move', 'yard.inspect']);
    const queue = await service.getWorkQueue(actor, {
      type: 'YARD_OPERATIONS',
      page: 1,
      pageSize: 20,
      sortOrder: 'desc',
    });
    expect(queue.data).toHaveLength(2);
    expect(queue.data.every((row) => row.metadata?.containerVisitId === 'visit-1')).toBe(true);
    expect(prisma.inYardBooking.findMany).not.toHaveBeenCalled();
  });

  it.each(['CONSIGNEE', 'AGENT'])(
    'rejects ICD-wide work queue access for an unbound %s with custom yard grants',
    async (role) => {
      const { prisma, service, actor } = setup(['yard.booking']);
      actor.roleCodes = [role];
      await expect(
        service.getWorkQueue(actor, {
          type: 'YARD_OPERATIONS',
          page: 1,
          pageSize: 20,
          sortOrder: 'desc',
        }),
      ).rejects.toMatchObject({
        status: 403,
        response: { code: 'CUSTOMER_SCOPE_NOT_CONFIGURED' },
      });
      expect(prisma.inYardBooking.findMany).not.toHaveBeenCalled();
    },
  );

  it.each(['CONSIGNEE', 'AGENT'])(
    'rejects ICD-wide work queue statistics for an unbound %s',
    async (role) => {
      const { prisma, service, actor } = setup(['yard.booking']);
      actor.roleCodes = [role];
      await expect(service.getStats(actor)).rejects.toMatchObject({
        status: 403,
        response: { code: 'CUSTOMER_SCOPE_NOT_CONFIGURED' },
      });
      expect(prisma.inYardBooking.findMany).not.toHaveBeenCalled();
    },
  );

  it('sorts eligible tasks beyond the old source limit before paging with stable ties', async () => {
    const { prisma, service, actor } = setup(['yard.booking']);
    const records = Array.from({ length: 262 }, (_, i) => ({
      id: String(1000 + i), containerVisitId: visit.id, containerVisit: visit, status: 'PENDING',
      createdAt: now, scheduledAt: new Date(now.getTime() + (i === 261 ? -86_400_000 : 86_400_000)),
      bookingType: 'STUFFING',
    }));
    prisma.inYardBooking.findMany.mockImplementation(async ({ take, cursor }) => {
      const start = cursor ? records.findIndex(record => record.id === cursor.id) + 1 : 0;
      return records.slice(start, start + (take ?? records.length));
    });
    const query = { type: 'YARD_OPERATIONS' as const, page: 1, pageSize: 2, sortOrder: 'desc' as const };
    const first = await service.getWorkQueue(actor, query);
    expect(first.summary.total).toBe(262);
    expect(first.data.map(row => row.entityId)).toEqual(['1261', '1000']);
    expect((await service.getWorkQueue(actor, { ...query, page: 2 })).data.map(row => row.entityId)).toEqual(['1001', '1002']);
    expect((await service.getWorkQueue(actor, { ...query, urgency: 'OVERDUE' })).summary.total).toBe(1);
  });

  it('keeps mixed internal staff accounts permission-controlled', async () => {
    const { service, actor } = setup(['yard.booking']);
    actor.roleCodes = ['AGENT', 'YARD_STAFF'];
    const queue = await service.getWorkQueue(actor, {
      type: 'YARD_OPERATIONS',
      page: 1,
      pageSize: 20,
      sortOrder: 'desc',
    });
    expect(queue.data).toHaveLength(1);
  });
});

describe('WorkQueueService gate-in projections', () => {
  const now = new Date();
  function setup(truckStatus: 'ARRIVED' | 'IN_PROGRESS') {
    const makeVisit = (id: string, state: string, reception: { id: string } | null = null) => ({
      id,
      icdId: 'icd-1',
      state,
      reception,
      container: { containerNumber: `TEST-${id}` },
    });
    const truck = {
      id: 'truck-1',
      icdId: 'icd-1',
      status: truckStatus,
      visitCode: 'TRUCK-1',
      vehiclePlate: '51C-12345',
      arrivedAt: now,
      createdAt: now,
      containers: [
        { containerVisit: makeVisit('received-1', 'IN_YARD', { id: 'reception-1' }) },
        { containerVisit: makeVisit('authorized-2', 'AUTHORIZED') },
        { containerVisit: makeVisit('pending-3', 'PENDING') },
        { containerVisit: makeVisit('received-4', 'AUTHORIZED', { id: 'reception-4' }) },
      ],
    };
    const prisma = {
      icdSetting: { findUnique: jest.fn().mockResolvedValue(null) },
      truckVisit: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          const statuses = typeof where.status === 'string' ? [where.status] : where.status.in;
          return Promise.resolve(
            [truck, { ...truck, id: 'other-truck', icdId: 'icd-2' }].filter(
              (row) => row.icdId === where.icdId && statuses.includes(row.status),
            ),
          );
        }),
      },
    };
    const service = new WorkQueueService(
      prisma as unknown as PrismaService,
      new WorkQueueUrgencyService(),
    );
    const actor = {
      icdId: 'icd-1',
      roleCodes: ['GATE_STAFF'],
      permissionCodes: ['gate_in.create'],
    } as AuthenticatedUser;
    return { prisma, service, actor };
  }

  it.each(['ARRIVED', 'IN_PROGRESS'] as const)(
    'lists only an authorized unreceived container on an %s truck in the actor ICD',
    async (status) => {
      const { prisma, service, actor } = setup(status);
      const queue = await service.getWorkQueue(actor, {
        type: 'GATE_IN',
        page: 1,
        pageSize: 20,
        sortOrder: 'desc',
      });
      expect(queue.data).toEqual([
        expect.objectContaining({
          entityType: 'TRUCK_VISIT',
          entityId: 'truck-1',
          metadata: expect.objectContaining({ containerVisitId: 'authorized-2' }),
        }),
      ]);
      expect(prisma.truckVisit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { icdId: actor.icdId, status: { in: ['ARRIVED', 'IN_PROGRESS'] } },
          include: {
            containers: {
              where: { containerVisit: { icdId: actor.icdId } },
              include: { containerVisit: { include: { container: true, reception: true } } },
            },
          },
        }),
      );
    },
  );
});

describe('WorkQueueService trouble-case projections', () => {
  const now = new Date();
  const containerVisit = { id: 'visit-1', container: { containerNumber: 'TEMU1234567' } };

  function setup() {
    const tcRow = {
      id: 'tc-1',
      containerVisitId: 'visit-1',
      containerVisit,
      stage: 'GATE_PASS',
      checkpointCode: 'REPAIR_PENDING',
      overridable: true,
      status: 'OPEN',
      openedAt: now,
    };
    const prisma = {
      icdSetting: { findUnique: jest.fn().mockResolvedValue(null) },
      troubleCase: { findMany: jest.fn().mockResolvedValue([tcRow]) },
    };
    const service = new WorkQueueService(
      prisma as unknown as PrismaService,
      new WorkQueueUrgencyService(),
    );
    const actor = {
      icdId: 'icd-1',
      roleCodes: ['MANAGER'],
      permissionCodes: ['trouble_gate.override'],
    } as AuthenticatedUser;
    return { prisma, service, actor };
  }

  it('projects open trouble cases with correct entityType and metadata', async () => {
    const { service, actor } = setup();
    const queue = await service.getWorkQueue(actor, {
      type: 'TROUBLE_CASE',
      page: 1,
      pageSize: 20,
      sortOrder: 'desc',
    });
    expect(queue.data).toHaveLength(1);
    expect(queue.data[0]).toMatchObject({
      entityType: 'TROUBLE_CASE',
      entityId: 'tc-1',
      type: 'TROUBLE_CASE',
      assignedRoles: ['MANAGER', 'OPERATOR'],
      metadata: expect.objectContaining({ stage: 'GATE_PASS', checkpointCode: 'REPAIR_PENDING' }),
    });
  });
});
