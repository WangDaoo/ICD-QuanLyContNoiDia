import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  GatePassStatus,
  Prisma,
  ReleaseOrderStatus,
  ReleaseOrderItemStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { ReleaseOrderService } from './release-order.service';

const SITE_ID = 'site-001';
const USER_ID = 'user-001';
const ORDER_ID = 'order-001';

const mockActor = { id: USER_ID, icdId: SITE_ID } as unknown as AuthenticatedUser;

interface MockPrisma {
  releaseOrder: {
    findFirst: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    groupBy: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  releaseOrderItem: { findFirst: jest.Mock; update: jest.Mock; count: jest.Mock };
  consignee: { findFirst: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
  [key: string]: unknown;
}

function makePrisma(overrides: Record<string, unknown> = {}): MockPrisma {
  const p: MockPrisma = {
    releaseOrder: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      groupBy: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    releaseOrderItem: {
      findFirst: jest.fn(),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    consignee: {
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
  p.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(p));
  return p;
}

describe('ReleaseOrderService', () => {
  let service: ReleaseOrderService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(async () => {
    prisma = makePrisma();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReleaseOrderService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get<ReleaseOrderService>(ReleaseOrderService);
  });

  describe('create', () => {
    it('throws NotFoundException when consignee not found', async () => {
      prisma.consignee.findFirst.mockResolvedValue(null);
      await expect(
        service.create({ consigneeId: 'missing-id' }, mockActor),
      ).rejects.toThrow(NotFoundException);
    });

    it('creates a release order', async () => {
      prisma.consignee.findFirst.mockResolvedValue({ id: 'cons-001' });
      const txMock = {
        releaseOrder: { create: jest.fn().mockResolvedValue({ id: ORDER_ID }) },
        $queryRaw: jest.fn(),
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      const result = await service.create({ consigneeId: 'cons-001', items: [] }, mockActor);
      expect(txMock.releaseOrder.create).toHaveBeenCalled();
      expect(txMock.releaseOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ createdByPortal: false }) }),
      );
      expect(result).toMatchObject({ id: ORDER_ID });
    });

    it('marks an order submitted through the portal as createdByPortal', async () => {
      prisma.consignee.findFirst.mockResolvedValue({ id: 'cons-001' });
      const txMock = {
        releaseOrder: { create: jest.fn().mockResolvedValue({ id: ORDER_ID }) },
        $queryRaw: jest.fn(),
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      await service.create({ consigneeId: 'cons-001', items: [] }, mockActor, { createdByPortal: true });

      expect(txMock.releaseOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ createdByPortal: true }) }),
      );
    });
  });

  describe('authorize', () => {
    it('transitions PENDING → AUTHORIZED', async () => {
      const order = {
        id: ORDER_ID,
        siteId: SITE_ID,
        status: ReleaseOrderStatus.PENDING,
        items: [],
      };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.AUTHORIZED }),
        },
        releaseOrderItem: {
          count: jest.fn().mockResolvedValue(0),
        },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      const result = await service.authorize(ORDER_ID, mockActor);
      expect(txMock.releaseOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: ReleaseOrderStatus.AUTHORIZED }) }),
      );
      expect(result).toMatchObject({ status: ReleaseOrderStatus.AUTHORIZED });
    });

    it('throws BadRequestException when any item has no containerNumber or containerVisitId', async () => {
      const order = {
        id: ORDER_ID,
        siteId: SITE_ID,
        status: ReleaseOrderStatus.PENDING,
        items: [{ id: 'item-001', containerNumber: null, containerVisitId: null }],
      };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        releaseOrder: { findFirst: jest.fn().mockResolvedValue(order) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(service.authorize(ORDER_ID, mockActor)).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException when order is not PENDING', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.FULFILLED, items: [] };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        releaseOrder: { findFirst: jest.fn().mockResolvedValue(order) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(service.authorize(ORDER_ID, mockActor)).rejects.toThrow(ConflictException);
    });

    it('throws NotFoundException when order does not exist', async () => {
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        releaseOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(service.authorize('nonexistent', mockActor)).rejects.toThrow(NotFoundException);
    });
  });

  describe('cancel', () => {
    const sqlText = (call: unknown[]) => (call[0] as Prisma.Sql).sql;
    const sqlValues = (call: unknown[]) => (call[0] as Prisma.Sql).values;

    it('locks the release order row before its first plain read', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.PENDING };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([{ status: ReleaseOrderStatus.PENDING }]),
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.CANCELLED }),
        },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      await service.cancel(ORDER_ID, mockActor);

      const firstCall = txMock.$queryRaw.mock.calls[0] ?? [];
      expect(sqlText(firstCall)).toMatch(/FROM release_order\s+WHERE id = \? AND site_id = \? FOR UPDATE/);
      expect(sqlValues(firstCall)).toEqual([ORDER_ID, SITE_ID]);
      expect(txMock.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        txMock.releaseOrder.findFirst.mock.invocationCallOrder[0] ?? 0,
      );
      // PENDING order: no gate pass can exist yet, so no container lock is taken
      expect(txMock.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('locks the container visits of an AUTHORIZED order before reading anything', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.AUTHORIZED };
      const txMock = {
        $queryRaw: jest
          .fn()
          .mockResolvedValueOnce([{ status: ReleaseOrderStatus.AUTHORIZED }])
          .mockResolvedValueOnce([
            { containerVisitId: 'visit-1', containerNumber: null },
            { containerVisitId: null, containerNumber: 'MSCU1234565' },
          ])
          .mockResolvedValue([]),
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.CANCELLED }),
        },
        releaseOrderItem: { findMany: jest.fn().mockResolvedValue([]) },
        gatePass: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      await service.cancel(ORDER_ID, mockActor);

      const calls = txMock.$queryRaw.mock.calls;
      expect(calls).toHaveLength(4);
      expect(sqlText(calls[1] ?? [])).toMatch(/FROM release_order_item[\s\S]*FOR SHARE/);
      expect(sqlValues(calls[1] ?? [])).toEqual([ORDER_ID, ReleaseOrderItemStatus.PENDING]);
      expect(sqlText(calls[2] ?? [])).toMatch(/FROM container_visit[\s\S]*id IN \(\?\)[\s\S]*FOR SHARE/);
      expect(sqlValues(calls[2] ?? [])).toEqual([SITE_ID, 'visit-1']);
      expect(sqlText(calls[3] ?? [])).toMatch(/JOIN container c[\s\S]*container_number IN \(\?\)[\s\S]*FOR SHARE/);
      expect(sqlValues(calls[3] ?? [])).toEqual([SITE_ID, 'MSCU1234565']);
      const lastLock = txMock.$queryRaw.mock.invocationCallOrder[3] ?? Infinity;
      expect(lastLock).toBeLessThan(txMock.releaseOrder.findFirst.mock.invocationCallOrder[0] ?? 0);
    });

    it('cancels a PENDING order', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.PENDING };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([{ status: ReleaseOrderStatus.PENDING }]),
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.CANCELLED }),
        },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      const result = await service.cancel(ORDER_ID, mockActor);
      expect(result).toMatchObject({ status: ReleaseOrderStatus.CANCELLED });
    });

    it('throws ConflictException when order already cancelled', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.CANCELLED };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([{ status: ReleaseOrderStatus.CANCELLED }]),
        releaseOrder: { findFirst: jest.fn().mockResolvedValue(order) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(service.cancel(ORDER_ID, mockActor)).rejects.toThrow(ConflictException);
    });

    it('rejects cancelling an AUTHORIZED order whose container holds an active gate pass', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.AUTHORIZED };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([{ status: ReleaseOrderStatus.AUTHORIZED }]),
        releaseOrder: { findFirst: jest.fn().mockResolvedValue(order), update: jest.fn() },
        releaseOrderItem: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ containerVisitId: 'visit-1', containerNumber: 'MSCU1234565' }]),
        },
        gatePass: { findFirst: jest.fn().mockResolvedValue({ id: 'gp-1', code: 'GP-0001' }) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      const error = await service.cancel(ORDER_ID, mockActor).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toEqual({
        code: 'RELEASE_ORDER_IN_USE',
        message: 'Lệnh xuất hàng đang gắn với Gate Pass còn hiệu lực.',
        details: { gatePassId: 'gp-1', gatePassCode: 'GP-0001' },
      });
      expect(txMock.releaseOrderItem.findMany).toHaveBeenCalledWith({
        where: { releaseOrderId: ORDER_ID, status: ReleaseOrderItemStatus.PENDING },
        select: { containerVisitId: true, containerNumber: true },
      });
      expect(txMock.gatePass.findFirst).toHaveBeenCalledWith({
        where: {
          status: GatePassStatus.ACTIVE,
          expiresAt: { gt: expect.any(Date) },
          containerVisit: {
            icdId: SITE_ID,
            OR: [
              { id: { in: ['visit-1'] } },
              { container: { containerNumber: { in: ['MSCU1234565'] } } },
            ],
          },
        },
        select: { id: true, code: true },
      });
      expect(txMock.releaseOrder.update).not.toHaveBeenCalled();
    });

    it('cancels an AUTHORIZED order when no active gate pass uses its containers', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.AUTHORIZED };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([{ status: ReleaseOrderStatus.AUTHORIZED }]),
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.CANCELLED }),
        },
        releaseOrderItem: {
          findMany: jest.fn().mockResolvedValue([{ containerVisitId: null, containerNumber: 'MSCU1234565' }]),
        },
        gatePass: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      const result = await service.cancel(ORDER_ID, mockActor);

      expect(result).toMatchObject({ status: ReleaseOrderStatus.CANCELLED });
      expect(txMock.gatePass.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            containerVisit: {
              icdId: SITE_ID,
              OR: [{ container: { containerNumber: { in: ['MSCU1234565'] } } }],
            },
          }),
        }),
      );
    });

    it('skips the gate pass lookup when the AUTHORIZED order has no pending item', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.AUTHORIZED };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([{ status: ReleaseOrderStatus.AUTHORIZED }]),
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.CANCELLED }),
        },
        releaseOrderItem: { findMany: jest.fn().mockResolvedValue([]) },
        gatePass: { findFirst: jest.fn() },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      await service.cancel(ORDER_ID, mockActor);

      expect(txMock.gatePass.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('matchContainerToItem', () => {
    it('matches a pending item and fulfills the order when all matched', async () => {
      const item = { id: 'item-001', releaseOrderId: ORDER_ID, status: ReleaseOrderItemStatus.PENDING };
      const txMock = {
        releaseOrderItem: {
          findFirst: jest.fn().mockResolvedValue(item),
          update: jest.fn().mockResolvedValue({ ...item, status: ReleaseOrderItemStatus.MATCHED }),
          count: jest.fn().mockResolvedValue(0), // no remaining items
        },
        releaseOrder: {
          update: jest.fn().mockResolvedValue({}),
        },
      };
      await service.matchContainerToItem(ORDER_ID, 'visit-001', txMock as unknown as Prisma.TransactionClient);
      expect(txMock.releaseOrderItem.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: ReleaseOrderItemStatus.MATCHED }) }),
      );
      // order fulfilled since no remaining items
      expect(txMock.releaseOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: ReleaseOrderStatus.FULFILLED } }),
      );
    });

    it('does nothing when no pending items found', async () => {
      const txMock = {
        releaseOrderItem: {
          findFirst: jest.fn().mockResolvedValue(null),
          update: jest.fn(),
          count: jest.fn(),
        },
        releaseOrder: { update: jest.fn() },
      };
      await service.matchContainerToItem(ORDER_ID, 'visit-001', txMock as unknown as Prisma.TransactionClient);
      expect(txMock.releaseOrderItem.update).not.toHaveBeenCalled();
    });
  });

  describe('create — containerVisitId items must belong to the caller', () => {
    const consigneeActor = {
      id: USER_ID,
      icdId: SITE_ID,
      roleCodes: ['CONSIGNEE'],
      consigneeId: 'cons-001',
    } as unknown as AuthenticatedUser;
    const internalActor = {
      id: USER_ID,
      icdId: SITE_ID,
      roleCodes: ['OPERATOR'],
      consigneeId: null,
    } as unknown as AuthenticatedUser;

    let txCreate: jest.Mock;
    let visitFindMany: jest.Mock;

    beforeEach(() => {
      prisma.consignee.findFirst.mockResolvedValue({ id: 'cons-001' });
      visitFindMany = jest.fn().mockResolvedValue([]);
      prisma.containerVisit = { findMany: visitFindMany };
      txCreate = jest.fn().mockResolvedValue({ id: ORDER_ID });
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) =>
        fn({ releaseOrder: { create: txCreate } }),
      );
    });

    const dtoWithVisits = (...ids: string[]) => ({
      consigneeId: 'cons-001',
      items: ids.map((containerVisitId) => ({ containerVisitId })),
    });

    it('looks up the visits inside the caller ICD only', async () => {
      visitFindMany.mockResolvedValue([
        { id: 'visit-1', consigneeId: 'cons-001', houseBl: { consigneeId: 'cons-001' } },
      ]);
      await service.create(dtoWithVisits('visit-1'), consigneeActor);
      expect(visitFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['visit-1'] }, icdId: SITE_ID } }),
      );
      expect(txCreate).toHaveBeenCalled();
    });

    it.each([
      ['a customer', consigneeActor],
      ['internal staff', internalActor],
    ])('rejects a visit from another ICD or one that does not exist for %s', async (_label, actor) => {
      visitFindMany.mockResolvedValue([]);
      await expect(service.create(dtoWithVisits('visit-elsewhere'), actor)).rejects.toMatchObject({
        response: { code: 'RELEASE_ORDER_CONTAINER_NOT_FOUND' },
      });
      expect(txCreate).not.toHaveBeenCalled();
    });

    it("rejects another consignee's container for a customer, without revealing that it exists", async () => {
      visitFindMany.mockResolvedValue([
        { id: 'visit-2', consigneeId: 'cons-999', houseBl: { consigneeId: 'cons-999' } },
      ]);
      await expect(service.create(dtoWithVisits('visit-2'), consigneeActor)).rejects.toMatchObject({
        response: { code: 'RELEASE_ORDER_CONTAINER_NOT_FOUND' },
      });
      expect(txCreate).not.toHaveBeenCalled();
    });

    it('rejects a container with no consignee link for a customer', async () => {
      visitFindMany.mockResolvedValue([{ id: 'visit-3', consigneeId: null, houseBl: null }]);
      await expect(service.create(dtoWithVisits('visit-3'), consigneeActor)).rejects.toMatchObject({
        response: { code: 'RELEASE_ORDER_CONTAINER_NOT_FOUND' },
      });
    });

    it('rejects a container whose visit and house B/L point at different consignees', async () => {
      visitFindMany.mockResolvedValue([
        { id: 'visit-4', consigneeId: 'cons-999', houseBl: { consigneeId: 'cons-001' } },
      ]);
      await expect(service.create(dtoWithVisits('visit-4'), consigneeActor)).rejects.toMatchObject({
        response: { code: 'RELEASE_ORDER_CONTAINER_NOT_FOUND' },
      });
    });

    it.each([
      ['house B/L', { consigneeId: null, houseBl: { consigneeId: 'cons-001' } }],
      ['visit', { consigneeId: 'cons-001', houseBl: null }],
    ])("accepts the customer's own container linked through the %s", async (_label, links) => {
      visitFindMany.mockResolvedValue([{ id: 'visit-5', ...links }]);
      await expect(service.create(dtoWithVisits('visit-5'), consigneeActor)).resolves.toMatchObject({
        id: ORDER_ID,
      });
    });

    it('lets internal staff attach a visit of the same ICD regardless of its consignee', async () => {
      visitFindMany.mockResolvedValue([
        { id: 'visit-6', consigneeId: 'cons-999', houseBl: { consigneeId: 'cons-999' } },
      ]);
      await expect(service.create(dtoWithVisits('visit-6'), internalActor)).resolves.toMatchObject({
        id: ORDER_ID,
      });
    });

    it('does not query visits when no item references one', async () => {
      await service.create(
        { consigneeId: 'cons-001', items: [{ containerNumber: 'MSCU1234565' }] },
        consigneeActor,
      );
      expect(visitFindMany).not.toHaveBeenCalled();
      expect(txCreate).toHaveBeenCalled();
    });
  });

  describe('CONSIGNEE/AGENT scoping (defects 12 & 13)', () => {
    const consigneeActor = {
      id: USER_ID,
      icdId: SITE_ID,
      roleCodes: ['CONSIGNEE'],
      consigneeId: 'cons-001',
    } as unknown as AuthenticatedUser;

    it('findMany forces consigneeId filter for CONSIGNEE role', async () => {
      prisma.releaseOrder.findMany.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany({ page: 1, pageSize: 20 }, consigneeActor);
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ consigneeId: 'cons-001' }),
        }),
      );
    });

    it('create throws when CONSIGNEE attempts to create for a different consignee', async () => {
      await expect(
        service.create({ consigneeId: 'other-cons' }, consigneeActor),
      ).rejects.toMatchObject({ response: { code: 'RELEASE_ORDER_CONSIGNEE_MISMATCH' } });
    });

    it('create succeeds when CONSIGNEE uses their own consigneeId', async () => {
      prisma.consignee.findFirst.mockResolvedValue({ id: 'cons-001' });
      const txMock = {
        releaseOrder: { create: jest.fn().mockResolvedValue({ id: ORDER_ID }) },
        $queryRaw: jest.fn(),
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      const result = await service.create({ consigneeId: 'cons-001', items: [] }, consigneeActor);
      expect(result).toMatchObject({ id: ORDER_ID });
    });

    describe('portal account without consigneeId (orders spec §10 row 3)', () => {
      const unlinkedActors: Array<[string, string[]]> = [
        ['CONSIGNEE', ['CONSIGNEE']],
        ['AGENT', ['AGENT']],
        ['OPERATOR + CONSIGNEE', ['OPERATOR', 'CONSIGNEE']],
      ];

      it.each(unlinkedActors)(
        'findMany rejects %s with CUSTOMER_SCOPE_NOT_CONFIGURED and queries nothing',
        async (_label, roleCodes) => {
          const actor = {
            id: USER_ID,
            icdId: SITE_ID,
            roleCodes,
            consigneeId: null,
          } as unknown as AuthenticatedUser;

          const call = service.findMany({ page: 1, pageSize: 20 }, actor);

          await expect(call).rejects.toBeInstanceOf(ForbiddenException);
          await expect(call).rejects.toMatchObject({
            response: { code: 'CUSTOMER_SCOPE_NOT_CONFIGURED' },
          });
          expect(prisma.releaseOrder.findMany).not.toHaveBeenCalled();
          expect(prisma.releaseOrder.count).not.toHaveBeenCalled();
          expect(prisma.releaseOrder.groupBy).not.toHaveBeenCalled();
        },
      );

      it.each(unlinkedActors)(
        'findById rejects %s with CUSTOMER_SCOPE_NOT_CONFIGURED and queries nothing',
        async (_label, roleCodes) => {
          const actor = {
            id: USER_ID,
            icdId: SITE_ID,
            roleCodes,
            consigneeId: null,
          } as unknown as AuthenticatedUser;

          const call = service.findById(ORDER_ID, actor);

          await expect(call).rejects.toBeInstanceOf(ForbiddenException);
          await expect(call).rejects.toMatchObject({
            response: { code: 'CUSTOMER_SCOPE_NOT_CONFIGURED' },
          });
          expect(prisma.releaseOrder.findFirst).not.toHaveBeenCalled();
        },
      );
    });

    it('findById scopes the lookup to the portal account consignee', async () => {
      prisma.releaseOrder.findFirst.mockResolvedValue({ id: ORDER_ID, consigneeId: 'cons-001' });

      await service.findById(ORDER_ID, consigneeActor);

      expect(prisma.releaseOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: ORDER_ID, siteId: SITE_ID, consigneeId: 'cons-001' },
        }),
      );
    });

    it("findById returns 404 for another consignee's order instead of revealing it", async () => {
      prisma.releaseOrder.findFirst.mockResolvedValue(null);

      await expect(service.findById(ORDER_ID, consigneeActor)).rejects.toMatchObject({
        response: { code: 'RELEASE_ORDER_NOT_FOUND' },
      });
    });

    it('findById does not add a consignee filter for internal staff', async () => {
      prisma.releaseOrder.findFirst.mockResolvedValue({ id: ORDER_ID });

      await service.findById(ORDER_ID, mockActor);

      expect(prisma.releaseOrder.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ORDER_ID, siteId: SITE_ID } }),
      );
    });
  });

  describe('findMany — statusCounts', () => {
    it('meta.statusCounts has ALL and all 4 statuses', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([
        { status: 'PENDING', _count: { _all: 3 } },
        { status: 'AUTHORIZED', _count: { _all: 1 } },
      ]);
      prisma.releaseOrder.count.mockResolvedValue(4);
      const result = await service.findMany(
        { page: 1, pageSize: 20 } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(result.meta.statusCounts).toEqual({
        ALL: 4,
        PENDING: 3,
        AUTHORIZED: 1,
        FULFILLED: 0,
        CANCELLED: 0,
      });
    });

    it('groupBy where does not include status even when query has status', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, status: 'PENDING' } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(prisma.releaseOrder.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['status'],
          where: expect.not.objectContaining({ status: expect.anything() }),
          _count: { _all: true },
        }),
      );
    });

    it('portal actor: consigneeId is applied to both findMany and groupBy', async () => {
      const portalActor = {
        id: USER_ID,
        icdId: SITE_ID,
        roleCodes: ['CONSIGNEE'],
        consigneeId: 'cons-portal',
      } as unknown as AuthenticatedUser;
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, consigneeId: 'other-cons' } as Parameters<typeof service.findMany>[0],
        portalActor,
      );
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ consigneeId: 'cons-portal' }),
        }),
      );
      expect(prisma.releaseOrder.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ consigneeId: 'cons-portal' }),
        }),
      );
    });

    it('containerNumber filter creates items.some branch', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, containerNumber: 'MSCU123' } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              {
                items: {
                  some: {
                    OR: [
                      { containerNumber: { contains: 'MSCU123' } },
                      {
                        containerVisit: {
                          container: { containerNumber: { contains: 'MSCU123' } },
                        },
                      },
                    ],
                  },
                },
              },
            ]),
          }),
        }),
      );
    });

    it('sortBy validUntil produces correct orderBy', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, sortBy: 'validUntil', sortOrder: 'desc' } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ validUntil: 'desc' }, { id: 'desc' }],
        }),
      );
    });
  });
});
