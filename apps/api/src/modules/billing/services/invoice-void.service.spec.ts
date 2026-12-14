import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { InvoiceStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { InvoiceVoidService } from './invoice-void.service';

const ICD_ID = 'site-001';
const USER_ID = 'user-001';
const INVOICE_ID = 'inv-001';

const mockActor = { id: USER_ID, icdId: ICD_ID } as unknown as AuthenticatedUser;

interface MockInvoice {
  invoice: { findFirst: jest.Mock; update: jest.Mock };
}

interface MockPrisma extends MockInvoice {
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
}

function makePrisma(): MockPrisma {
  const p: MockPrisma = {
    invoice: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  p.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(p));
  return p;
}

describe('InvoiceVoidService', () => {
  let service: InvoiceVoidService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(async () => {
    prisma = makePrisma();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvoiceVoidService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get<InvoiceVoidService>(InvoiceVoidService);
  });

  describe('voidInvoice', () => {
    it('throws BadRequestException when reason is too short', async () => {
      await expect(service.voidInvoice(INVOICE_ID, 'ab', mockActor)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws NotFoundException when invoice not found', async () => {
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        invoice: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(
        service.voidInvoice(INVOICE_ID, 'Lý do hủy hợp lệ', mockActor),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when already void', async () => {
      const invoice = {
        id: INVOICE_ID,
        status: InvoiceStatus.VOID,
        serviceOrder: { icdId: ICD_ID },
      };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        invoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(
        service.voidInvoice(INVOICE_ID, 'Lý do hủy hợp lệ', mockActor),
      ).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException when already paid', async () => {
      const invoice = {
        id: INVOICE_ID,
        status: InvoiceStatus.PAID,
        serviceOrder: { icdId: ICD_ID },
      };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        invoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(
        service.voidInvoice(INVOICE_ID, 'Lý do hủy hợp lệ', mockActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('voids an UNPAID invoice successfully', async () => {
      const invoice = {
        id: INVOICE_ID,
        status: InvoiceStatus.UNPAID,
        paidAmount: 0,
        serviceOrderId: 'so-1',
        serviceOrder: { icdId: ICD_ID },
        allocations: [],
      };
      const voided = { ...invoice, status: InvoiceStatus.VOID, voidedAt: new Date() };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        invoice: {
          findFirst: jest.fn().mockResolvedValue(invoice),
          update: jest.fn().mockResolvedValue(voided),
        },
        serviceOrder: {
          update: jest.fn().mockResolvedValue({}),
        },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      const result = await service.voidInvoice(INVOICE_ID, 'Lý do hủy hợp lệ', mockActor);
      expect(txMock.invoice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: InvoiceStatus.VOID,
            voidReason: 'Lý do hủy hợp lệ',
            voidedById: USER_ID,
          }),
        }),
      );
      expect(txMock.serviceOrder.update).toHaveBeenCalled();
      expect(result).toMatchObject({ status: InvoiceStatus.VOID });
    });

    it('throws BadRequestException when PARTIALLY_PAID invoice has paidAmount > 0', async () => {
      const invoice = {
        id: INVOICE_ID,
        status: InvoiceStatus.PARTIALLY_PAID,
        paidAmount: 50,
        serviceOrderId: 'so-1',
        serviceOrder: { icdId: ICD_ID },
        allocations: [],
      };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        invoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(
        service.voidInvoice(INVOICE_ID, 'Lý do hủy hợp lệ', mockActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when UNPAID invoice has payment allocations', async () => {
      const invoice = {
        id: INVOICE_ID,
        status: InvoiceStatus.UNPAID,
        paidAmount: 0,
        serviceOrderId: 'so-1',
        serviceOrder: { icdId: ICD_ID },
        allocations: [{ id: 'alloc-1' }],
      };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        invoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(
        service.voidInvoice(INVOICE_ID, 'Lý do hủy hợp lệ', mockActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('does not void the same invoice twice', async () => {
      const invoice = {
        id: INVOICE_ID,
        status: InvoiceStatus.VOID,
        voidedAt: new Date(),
        serviceOrder: { icdId: ICD_ID },
      };
      const txMock = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        invoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));
      await expect(
        service.voidInvoice(INVOICE_ID, 'Lý do hủy hợp lệ', mockActor),
      ).rejects.toThrow(ConflictException);
    });
  });
});
