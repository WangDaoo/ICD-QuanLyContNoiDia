import { PaymentService } from './payment.service';
import { InvoiceStatus, PaymentMethod, Prisma } from '../../../generated/prisma/client';
import type { PrismaService } from '../../../database/prisma.service';
import type { ContainerEventService } from '../../containers/services/container-event.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { QueryPaymentsDto } from '../dto/payment/query-payments.dto';

const actor = { id: 'user-a', icdId: 'site-a' } as AuthenticatedUser;

function concurrentLedger(total = 100) {
  const invoice = {
    id: 'invoice-a',
    invoiceNo: 'INV-A',
    totalAmount: total,
    paidAmount: 0,
    status: InvoiceStatus.UNPAID as InvoiceStatus,
    serviceOrder: { icdId: 'site-a', consigneeId: 'customer-a', containerVisitId: 'visit-a' },
  };
  const allocations: Array<{ id: string; paymentId: string; invoiceId: string; amount: number }> =
    [];
  const payments: Array<{ id: string; paymentRef: string; amount: number }> = [];
  const locks = new Map<string, Promise<void>>();
  const snapshots: number[] = [];
  const lockOrder: string[] = [];
  const prisma = {
    $transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      const releases: Array<() => void> = [];
      const tx = {
        $queryRaw: async (sql: Prisma.Sql) => {
          const key = `${sql.sql.includes('container_visit') ? 'visit' : 'invoice'}:${sql.values[0]}`;
          const previous = locks.get(key) ?? Promise.resolve();
          let release!: () => void;
          const current = new Promise<void>((resolve) => {
            release = resolve;
          });
          locks.set(key, current);
          await previous;
          releases.push(release);
          lockOrder.push(key);
          return [{ id: sql.values[0] }];
        },
        consignee: { findUnique: async () => ({ id: 'customer-a' }) },
        invoice: {
          findMany: async () => [{ id: invoice.id, serviceOrder: invoice.serviceOrder }],
          findUnique: async () => {
            snapshots.push(invoice.paidAmount);
            return { ...invoice };
          },
          update: async ({
            data,
          }: {
            data: { paidAmount: Prisma.Decimal | number; status: InvoiceStatus };
          }) => {
            invoice.paidAmount = Number(data.paidAmount);
            invoice.status = data.status;
            return { ...invoice };
          },
        },
        payment: {
          create: async ({ data }: { data: { paymentRef: string; amount: number } }) => {
            const payment = { ...data, id: `payment-${payments.length + 1}` };
            payments.push(payment);
            return payment;
          },
          findUniqueOrThrow: async ({ where }: { where: { id: string } }) => ({
            ...payments.find((p) => p.id === where.id),
            allocations: allocations.filter((a) => a.paymentId === where.id),
          }),
        },
        paymentAllocation: {
          create: async ({ data }: { data: Omit<(typeof allocations)[number], 'id'> }) => {
            allocations.push({ ...data, id: `allocation-${allocations.length + 1}` });
          },
        },
      };
      try {
        return await run(tx);
      } finally {
        releases.reverse().forEach((release) => release());
      }
    },
  };
  const service = new PaymentService(
    prisma as unknown as PrismaService,
    { record: jest.fn() } as unknown as ContainerEventService,
  );
  const pay = (amount: number, paymentRef: string) =>
    service.create(
      {
        consigneeId: 'customer-a',
        amount,
        paymentRef,
        method: PaymentMethod.CASH,
        paidAt: '2026-12-03T01:00:00Z',
        allocations: [{ invoiceId: 'invoice-a', amount }],
      },
      actor,
    );
  return { pay, invoice, allocations, payments, snapshots, lockOrder };
}

describe('payment ledger consistency', () => {
  it('rejects the second concurrent collection when the two payments exceed the balance', async () => {
    const ledger = concurrentLedger();
    const outcomes = await Promise.allSettled([ledger.pay(60, 'PAY-60'), ledger.pay(50, 'PAY-50')]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(ledger.payments).toHaveLength(1);
    expect(ledger.allocations.reduce((sum, a) => sum + Number(a.amount), 0)).toBe(
      ledger.invoice.paidAmount,
    );
    expect(ledger.invoice.paidAmount).toBeLessThanOrEqual(100);
  });

  it('preserves both valid concurrent payments and marks the fully paid invoice PAID', async () => {
    const ledger = concurrentLedger();
    await Promise.all([ledger.pay(50, 'FIRST-50'), ledger.pay(50, 'SECOND-50')]);
    expect(ledger.invoice.paidAmount).toBe(100);
    expect(ledger.invoice.status).toBe(InvoiceStatus.PAID);
    expect(ledger.allocations).toHaveLength(2);
    expect(ledger.snapshots).toEqual([0, 50]);
    expect(ledger.lockOrder).toEqual([
      'visit:visit-a',
      'invoice:invoice-a',
      'visit:visit-a',
      'invoice:invoice-a',
    ]);
  });

  it('does not silently forgive a one-cent outstanding balance', async () => {
    const ledger = concurrentLedger(1);
    await ledger.pay(0.99, 'CENTS');
    expect(ledger.invoice.status).toBe(InvoiceStatus.PARTIALLY_PAID);
  });
});

describe('payment site scope', () => {
  const scope = {
    allocations: {
      some: { invoice: { serviceOrder: { icdId: 'site-a' } } },
      every: { invoice: { serviceOrder: { icdId: 'site-a' } } },
    },
  };
  it('scopes both count and list, without exposing legacy mixed-site allocations', async () => {
    const payment = {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    };
    const service = new PaymentService(
      { payment } as unknown as PrismaService,
      {} as ContainerEventService,
    );
    await service.findMany(new QueryPaymentsDto(), actor);
    expect(payment.count).toHaveBeenCalledWith({ where: scope });
    expect(payment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: scope }));
  });

  it('rejects a payment detail outside the actor site', async () => {
    const payment = {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue({
        id: 'foreign-payment',
        amount: 100,
        allocations: [],
      }),
    };
    const service = new PaymentService(
      { payment } as unknown as PrismaService,
      {} as ContainerEventService,
    );
    await expect(service.findById('foreign-payment', actor)).rejects.toMatchObject({ status: 404 });
    expect(payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'foreign-payment', ...scope } }),
    );
  });
});
