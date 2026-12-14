import { BadRequestException } from '@nestjs/common';
import { BillingReadinessService } from './billing-readiness.service';
import type { BillingCalculationService } from './billing-calculation.service';
import type { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';

function fixture(error?: Error) {
  const actor = { icdId: 'site' } as AuthenticatedUser;
  const db = {
    containerVisit: { findUnique: jest.fn(async () => ({ icdId: 'site' })) },
    serviceOrder: { findMany: jest.fn(async (): Promise<unknown[]> => []) },
  };
  const calculation = {
    calculateBilling: error
      ? jest.fn().mockRejectedValue(error)
      : jest.fn().mockResolvedValue({ items: [] }),
  };
  const service = new BillingReadinessService(
    db as unknown as PrismaService,
    calculation as unknown as BillingCalculationService,
  );
  return { service, db, calculation, actor };
}
describe('billing readiness fail closed', () => {
  it.each([
    { status: 'VOID', paidAmount: 0 },
    { status: 'PAID', paidAmount: 50 },
  ])('blocks an invoiced order that has no valid full settlement: %j', async (invoice) => {
    const f = fixture();
    f.db.serviceOrder.findMany.mockResolvedValue([
      {
        id: 'order',
        status: 'INVOICED',
        totalAmount: 100,
        invoices: [{ id: 'invoice', invoiceNo: 'INV-1', totalAmount: 100, ...invoice }],
      },
    ]);
    const result = await f.service.checkWithDb(
      f.db as unknown as Prisma.TransactionClient,
      'visit',
      f.actor,
    );
    expect(result.unpaidInvoices).toHaveLength(1);
  });
  it.each([
    'BILLING_SERVICE_TYPE_INVALID',
    'TARIFF_RULE_NOT_FOUND',
    'BILLING_CONFIGURATION_MISSING',
  ])('blocks both readiness paths on %s', async (code) => {
    const f = fixture(new BadRequestException({ code }));
    expect((await f.service.checkReadiness('visit', f.actor)).isReady).toBe(false);
    expect(
      (await f.service.checkWithDb(f.db as unknown as Prisma.TransactionClient, 'visit', f.actor))
        .billingConfigMissing,
    ).toBe(true);
  });
  it('propagates infrastructure failure so gate-out cannot proceed', async () => {
    const error = new Error('database unavailable');
    const f = fixture(error);
    await expect(
      f.service.checkWithDb(f.db as unknown as Prisma.TransactionClient, 'visit', f.actor),
    ).rejects.toBe(error);
    await expect(f.service.checkReadiness('visit', f.actor)).rejects.toBe(error);
  });
  it('readiness picks the non-VOID invoice from invoices array', async () => {
    const f = fixture();
    f.db.serviceOrder.findMany.mockResolvedValue([
      {
        id: 'order',
        status: 'INVOICED',
        totalAmount: 100,
        // first invoice is VOID, second is PAID — order should be fully settled
        invoices: [
          { id: 'inv-void', invoiceNo: 'INV-0', totalAmount: 100, status: 'VOID', paidAmount: 0 },
          { id: 'inv-paid', invoiceNo: 'INV-1', totalAmount: 100, status: 'PAID', paidAmount: 100 },
        ],
      },
    ]);
    const result = await f.service.checkWithDb(
      f.db as unknown as Prisma.TransactionClient,
      'visit',
      f.actor,
    );
    expect(result.unpaidInvoices).toHaveLength(0);
  });

  it('passes the caller transaction to the calculator', async () => {
    const f = fixture();
    await f.service.checkWithDb(f.db as unknown as Prisma.TransactionClient, 'visit', f.actor);
    expect(f.calculation.calculateBilling).toHaveBeenCalledWith(
      'visit',
      expect.any(String),
      undefined,
      f.actor,
      undefined,
      f.db,
    );
  });
});
