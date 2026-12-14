import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DepotOrderStatus, WorkInstructionType } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { DepotOrderService } from './depot-order.service';

const SITE_ID = 'site-001';
const USER_ID = 'user-001';
const ORDER_ID = 'order-001';

const mockActor = { id: USER_ID, icdId: SITE_ID } as unknown as AuthenticatedUser;

interface MockPrisma {
  depotOrder: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock; create: jest.Mock; update: jest.Mock; groupBy: jest.Mock };
  shippingLine: { findFirst: jest.Mock };
  containerVisit: { update: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
}

function makePrisma(): MockPrisma {
  const p: MockPrisma = {
    depotOrder: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    shippingLine: { findFirst: jest.fn() },
    containerVisit: { update: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  p.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(p));
  return p;
}

describe('DepotOrderService', () => {
  let service: DepotOrderService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(async () => {
    prisma = makePrisma();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DepotOrderService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get<DepotOrderService>(DepotOrderService);
  });

  describe('create', () => {
    it('throws NotFoundException when shipping line not found', async () => {
      prisma.shippingLine.findFirst.mockResolvedValue(null);
      await expect(
        service.create({ shippingLineId: 'sl-missing', orderType: WorkInstructionType.REPAIR }, mockActor),
      ).rejects.toThrow(NotFoundException);
    });

    it('creates depot order with DRAFT status', async () => {
      prisma.shippingLine.findFirst.mockResolvedValue({ id: 'sl-001', name: 'MSC' });
      prisma.depotOrder.create.mockResolvedValue({ id: ORDER_ID, status: DepotOrderStatus.DRAFT });
      const result = await service.create(
        { shippingLineId: 'sl-001', orderType: WorkInstructionType.WASH, quantity: 10 },
        mockActor,
      );
      expect(prisma.depotOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: DepotOrderStatus.DRAFT }),
        }),
      );
      expect(result).toMatchObject({ id: ORDER_ID });
    });
  });

  describe('activate', () => {
    it('transitions DRAFT → ACTIVE', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: DepotOrderStatus.DRAFT };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        depotOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: DepotOrderStatus.ACTIVE }),
        },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      const result = await service.activate(ORDER_ID, mockActor);
      expect(txMock.depotOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: DepotOrderStatus.ACTIVE } }),
      );
      expect(result).toMatchObject({ status: DepotOrderStatus.ACTIVE });
    });

    it('throws ConflictException when already ACTIVE', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: DepotOrderStatus.ACTIVE };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        depotOrder: { findFirst: jest.fn().mockResolvedValue(order) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(service.activate(ORDER_ID, mockActor)).rejects.toThrow(ConflictException);
    });
  });

  describe('cancel', () => {
    it('cancels a DRAFT order', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: DepotOrderStatus.DRAFT };
      const txMock = {
        depotOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: DepotOrderStatus.CANCELLED }),
        },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      const result = await service.cancel(ORDER_ID, mockActor);
      expect(result).toMatchObject({ status: DepotOrderStatus.CANCELLED });
    });

    it('throws ConflictException when already cancelled', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: DepotOrderStatus.CANCELLED };
      const txMock = {
        depotOrder: { findFirst: jest.fn().mockResolvedValue(order) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(service.cancel(ORDER_ID, mockActor)).rejects.toThrow(ConflictException);
    });
  });
});
