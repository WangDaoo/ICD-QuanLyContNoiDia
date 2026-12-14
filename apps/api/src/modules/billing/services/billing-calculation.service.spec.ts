import { BillingCalculationService } from './billing-calculation.service';
import { BillableQuantityCalculator } from '../calculator/billable-quantity.calculator';
import { TariffPolicy } from '../policies/tariff.policy';
import { ServiceOrderPolicy } from '../policies/service-order.policy';
import { TariffService } from './tariff.service';
import type { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';

const actor = { id: 'user', icdId: 'site' } as AuthenticatedUser;
function fixture() {
  const visit = {
    id: 'visit',
    icdId: 'site',
    state: 'IN_YARD',
    category: 'IMPORT',
    gateInAt: new Date('2026-12-04T03:00:00Z'),
    gateOutAt: null,
    container: { size: 'SIZE_40', type: 'DRY', containerNumber: 'ABCD1234567' },
    houseBl: { consigneeId: 'consignee', consignee: { name: 'Customer' } },
    serviceOrders: [] as unknown[],
  };
  const tariff = {
    id: 'tariff',
    name: 'Tariff',
    rules: ['RECEPTION', 'STORAGE'].map((code) => ({
      id: code,
      serviceTypeId: code,
      containerSize: null,
      containerType: null,
      unitPrice: 10,
    })),
  };
  const db = {
    containerVisit: { findFirst: jest.fn(async () => visit) },
    serviceType: {
      findMany: jest.fn(async () =>
        ['RECEPTION', 'STORAGE'].map((code) => ({ id: code, code, name: code, unit: 'day' })),
      ),
    },
    tariff: { findFirst: jest.fn(async () => tariff) },
    icdSetting: { findMany: jest.fn(async () => [] as { key: string; value: string }[]) },
  };
  const prisma = db as unknown as PrismaService;
  const service = new BillingCalculationService(
    prisma,
    new BillableQuantityCalculator(),
    new TariffPolicy(),
    new ServiceOrderPolicy(),
    new TariffService(prisma, new TariffPolicy()),
  );
  const calculate = (asOf = '2026-12-14T04:00:00Z', client?: unknown) =>
    Reflect.apply(service.calculateBilling, service, [
      'visit',
      asOf,
      undefined,
      actor,
      undefined,
      client,
    ]);
  const order = (
    id: string,
    issuedAt: string,
    allocations: { createdAt: string; paidAt: string; amount: number }[],
    paid = true,
  ) => ({
    id,
    status: 'INVOICED',
    items: [],
    invoices: [
      {
        id,
        status: paid ? 'PAID' : 'UNPAID',
        totalAmount: 100,
        paidAmount: paid ? 100 : 0,
        issuedAt: new Date(issuedAt),
        allocations: allocations.map((a) => ({
          amount: a.amount,
          createdAt: new Date(a.createdAt),
          payment: { paidAt: new Date(a.paidAt) },
        })),
      },
    ],
  });
  return { db, visit, tariff, service, calculate, order };
}

describe('billing calculation financial safeguards', () => {
  it('fails on a missing matching tariff instead of charging zero', async () => {
    const f = fixture();
    f.tariff.rules = [];
    await expect(f.calculate()).rejects.toMatchObject({
      response: { code: 'TARIFF_RULE_NOT_FOUND' },
    });
  });
  it('allows an explicitly configured zero price', async () => {
    const f = fixture();
    f.tariff.rules.forEach((r) => {
      r.unitPrice = 0;
    });
    expect((await f.calculate()).totalAmount).toBe(0);
  });
  it('uses the supplied transaction for visit, tariff, catalog and configuration', async () => {
    const f = fixture();
    const tx = fixture().db;
    await f.calculate(undefined, tx);
    expect(f.db.containerVisit.findFirst).not.toHaveBeenCalled();
    expect(f.db.tariff.findFirst).not.toHaveBeenCalled();
    expect(f.db.serviceType.findMany).not.toHaveBeenCalled();
    expect(tx.icdSetting.findMany).toHaveBeenCalled();
  });
  it('honors a zero free-days setting instead of falling back to five', async () => {
    const f = fixture();
    f.db.icdSetting.findMany.mockResolvedValue([{ key: 'BILLING_FREE_STORAGE_DAYS', value: '0' }]);
    const result = await f.calculate('2026-12-04T04:00:00Z');
    expect(
      result.items.find((i: { serviceCode: string }) => i.serviceCode === 'STORAGE')?.quantity,
    ).toBe(1);
    expect(f.db.icdSetting.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ icdId: 'site' }) }),
    );
  });
  it('rejects malformed free-days configuration', async () => {
    const f = fixture();
    f.db.icdSetting.findMany.mockResolvedValue([{ key: 'BILLING_FREE_STORAGE_DAYS', value: '-2' }]);
    await expect(f.calculate()).rejects.toMatchObject({
      response: { code: 'BILLING_CONFIGURATION_MISSING' },
    });
  });
  it('uses cargo category then container type overrides, keeping zero explicit', async () => {
    const f = fixture();
    f.db.icdSetting.findMany.mockResolvedValue([
      { key: 'BILLING_FREE_STORAGE_DAYS', value: '5' },
      { key: 'BILLING_FREE_STORAGE_DAYS_BY_CONTAINER_TYPE', value: '{"DRY":2}' },
      { key: 'BILLING_FREE_STORAGE_DAYS_BY_CATEGORY', value: '{"IMPORT":0}' },
    ]);
    expect(
      (await f.calculate('2026-12-04T04:00:00Z')).items.find(
        (i: { serviceCode: string }) => i.serviceCode === 'STORAGE',
      )?.quantity,
    ).toBe(1);
    f.visit.category = 'EXPORT';
    expect(
      (await f.calculate('2026-12-08T04:00:00Z')).items.find(
        (i: { serviceCode: string }) => i.serviceCode === 'STORAGE',
      )?.quantity,
    ).toBe(1);
  });
  it('does not stop storage at a partial payment', async () => {
    const f = fixture();
    f.db.icdSetting.findMany.mockResolvedValue([{ key: 'BILLING_FREE_STORAGE_DAYS', value: '5' }]);
    const order = f.order(
      'partial',
      '2026-12-10T01:00:00Z',
      [{ amount: 50, createdAt: '2026-12-11T05:00:00Z', paidAt: '2026-12-11T04:00:00Z' }],
      false,
    );
    order.invoices[0]!.status = 'PARTIALLY_PAID';
    order.invoices[0]!.paidAmount = 50;
    f.visit.serviceOrders = [order];
    expect(
      (await f.calculate()).items.find((i: { serviceCode: string }) => i.serviceCode === 'STORAGE')
        ?.quantity,
    ).toBe(2);
  });
  it('uses the final allocation payment time after partial payments settle the invoice', async () => {
    const f = fixture();
    f.db.icdSetting.findMany.mockResolvedValue([{ key: 'BILLING_FREE_STORAGE_DAYS', value: '5' }]);
    f.visit.serviceOrders = [
      f.order('settled', '2026-12-10T01:00:00Z', [
        { amount: 50, createdAt: '2026-12-10T05:00:00Z', paidAt: '2026-12-10T04:00:00Z' },
        { amount: 50, createdAt: '2026-12-11T05:00:00Z', paidAt: '2026-12-11T04:00:00Z' },
      ]),
    ];
    expect(
      (await f.calculate()).items.find((i: { serviceCode: string }) => i.serviceCode === 'STORAGE')
        ?.quantity,
    ).toBe(1);
  });
  it('freezes storage at full settlement, not at later supplemental invoice payment', async () => {
    const f = fixture();
    f.db.icdSetting.findMany.mockResolvedValue([{ key: 'BILLING_FREE_STORAGE_DAYS', value: '5' }]);
    f.visit.serviceOrders = [
      f.order('first', '2026-12-10T01:00:00Z', [
        { amount: 100, createdAt: '2026-12-11T05:00:00Z', paidAt: '2026-12-11T04:00:00Z' },
      ]),
      f.order('later', '2026-12-14T01:00:00Z', [], false),
    ];
    expect(
      (await f.calculate('2026-12-23T04:00:00Z')).items.find(
        (i: { serviceCode: string }) => i.serviceCode === 'STORAGE',
      )?.quantity,
    ).toBe(1);
  });
  it('does not freeze at one paid invoice when another existing invoice remains unpaid', async () => {
    const f = fixture();
    f.db.icdSetting.findMany.mockResolvedValue([{ key: 'BILLING_FREE_STORAGE_DAYS', value: '5' }]);
    f.visit.serviceOrders = [
      f.order('first', '2026-12-10T01:00:00Z', [
        { amount: 100, createdAt: '2026-12-11T05:00:00Z', paidAt: '2026-12-11T04:00:00Z' },
      ]),
      f.order('unpaid', '2026-12-10T02:00:00Z', [], false),
    ];
    expect(
      (await f.calculate()).items.find((i: { serviceCode: string }) => i.serviceCode === 'STORAGE')
        ?.quantity,
    ).toBe(2);
  });
});
