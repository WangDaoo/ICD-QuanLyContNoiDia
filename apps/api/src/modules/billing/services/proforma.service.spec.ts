import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ProformaService } from './proforma.service';
import { BillingCalculationService } from './billing-calculation.service';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';

const mockActor = { id: 'user-001', icdId: 'site-001' } as unknown as AuthenticatedUser;
const VISIT_ID = 'visit-001';

const mockCalcResult = {
  containerVisitId: VISIT_ID,
  containerNumber: 'ABCU1234567',
  size: '20',
  type: 'GP',
  consigneeId: 'con-001',
  consigneeName: 'Công ty ABC',
  tariffId: 'tariff-001',
  tariffName: 'Biểu giá 2026',
  asOfDate: new Date(),
  items: [
    {
      serviceTypeId: 'st-001',
      serviceCode: 'STORAGE',
      serviceName: 'Phí lưu bãi',
      unit: 'CONTAINER_DAY',
      tariffRuleId: 'rule-001',
      sourceType: 'STORAGE',
      sourceId: null,
      quantity: 10,
      unitPrice: 100000,
      amount: 1000000,
      description: '10 ngày × 100,000',
    },
    {
      serviceTypeId: 'st-002',
      serviceCode: 'HANDLING',
      serviceName: 'Phí nâng hạ',
      unit: 'MOVE',
      tariffRuleId: 'rule-002',
      sourceType: 'WORK_ORDER',
      sourceId: 'wo-001',
      quantity: 1,
      unitPrice: 300000,
      amount: 300000,
      description: '1 lần × 300,000',
    },
  ],
  subtotalAmount: 1300000,
  vatRate: 0.1,
  vatAmount: 130000,
  totalAmount: 1430000,
  currency: 'VND',
};

const INVOICE_ID = 'invoice-001';

const mockPrisma = {
  invoice: {
    findFirst: jest.fn(),
  },
};

describe('ProformaService', () => {
  let service: ProformaService;
  let calcService: { calculateBilling: jest.Mock };

  beforeEach(async () => {
    calcService = { calculateBilling: jest.fn().mockResolvedValue(mockCalcResult) };
    mockPrisma.invoice.findFirst.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProformaService,
        { provide: BillingCalculationService, useValue: calcService },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<ProformaService>(ProformaService);
  });

  describe('getProforma', () => {
    it('calls calculateBilling with today date and no tariff override', async () => {
      await service.getProforma(VISIT_ID, mockActor);
      expect(calcService.calculateBilling).toHaveBeenCalledWith(
        VISIT_ID,
        expect.any(Date),
        undefined,
        mockActor,
      );
    });

    it('returns containerVisitId, totalAmount, currency and breakdown', async () => {
      const result = await service.getProforma(VISIT_ID, mockActor);
      expect(result.containerVisitId).toBe(VISIT_ID);
      expect(result.amount).toBe(1430000);
      expect(result.currency).toBe('VND');
      expect(result.breakdown).toHaveLength(2);
    });

    it('maps items to BillingLineItem with tariffRuleName = serviceName', async () => {
      const result = await service.getProforma(VISIT_ID, mockActor);
      expect(result.breakdown[0]).toMatchObject({
        tariffRuleName: 'Phí lưu bãi',
        quantity: 10,
        unitRate: 100000,
        amount: 1000000,
        currency: 'VND',
      });
    });

    it('propagates errors from BillingCalculationService', async () => {
      calcService.calculateBilling.mockRejectedValue(new Error('Tariff not found'));
      await expect(service.getProforma(VISIT_ID, mockActor)).rejects.toThrow('Tariff not found');
    });
  });

  describe('getProformaForInvoice', () => {
    it('looks up invoice containerVisitId and delegates to getProforma', async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue({
        id: INVOICE_ID,
        serviceOrder: { containerVisitId: VISIT_ID },
      });
      const result = await service.getProformaForInvoice(INVOICE_ID, mockActor);
      expect(mockPrisma.invoice.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: INVOICE_ID, serviceOrder: { icdId: mockActor.icdId } },
        }),
      );
      expect(result.containerVisitId).toBe(VISIT_ID);
    });

    it('throws NotFoundException when invoice not found', async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue(null);
      await expect(service.getProformaForInvoice(INVOICE_ID, mockActor)).rejects.toThrow(NotFoundException);
    });
  });
});
