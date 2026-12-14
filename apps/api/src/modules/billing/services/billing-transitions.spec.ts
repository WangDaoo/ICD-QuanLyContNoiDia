import { ServiceOrderService } from './service-order.service';
import { InvoiceService } from './invoice.service';
import { ServiceOrderPolicy } from '../policies/service-order.policy';
import type { PrismaService } from '../../../database/prisma.service';
import type { BillingCalculationService } from './billing-calculation.service';
import type { ContainerEventService } from '../../containers/services/container-event.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';

function fixture(status = 'CONFIRMED') {
  const actor = { id: 'user', icdId: 'site' } as AuthenticatedUser;
  const stale = {
    id: 'order',
    containerVisitId: 'visit',
    icdId: 'site',
    status: 'DRAFT',
    tariffId: 'tariff',
    orderNumber: 'SO-1',
    items: [{ id: 'item' }],
    totalAmount: 100,
  };
  const fresh = { ...stale, status };
  const calls: string[] = [];
  const tx = {
    $queryRaw: jest.fn(async (query: { sql: string }) => {
      calls.push(query.sql.includes('container_visit') ? 'visit-lock' : 'order-lock');
      return [{ id: 'visit' }];
    }),
    containerVisit: {
      findFirst: jest.fn(async () => ({ id: 'visit', icdId: 'site', state: 'IN_YARD' })),
    },
    serviceOrder: {
      findFirst: jest.fn(async () => {
        calls.push('order-read');
        return fresh;
      }),
      findUnique: jest.fn(async () => fresh),
      findMany: jest.fn(async () => [fresh]),
      create: jest.fn(),
      update: jest.fn(async () => fresh),
    },
    serviceOrderItem: { deleteMany: jest.fn() },
    notification: { create: jest.fn() },
    invoice: {
      findUnique: jest.fn(async () => null),
      findFirst: jest.fn(async () => null),
      create: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
  };
  const prisma = {
    serviceOrder: { findFirst: jest.fn(async () => stale), findMany: jest.fn(async () => []) },
    $transaction: jest.fn(async (action) => action(tx)),
  };
  const calculation = {
    calculateBilling: jest.fn(async () => ({ ...stale, items: [], totalAmount: 100 })),
  };
  const events = { record: jest.fn() };
  const orders = new ServiceOrderService(
    prisma as unknown as PrismaService,
    calculation as unknown as BillingCalculationService,
    new ServiceOrderPolicy(),
    events as unknown as ContainerEventService,
  );
  const invoices = new InvoiceService(
    prisma as unknown as PrismaService,
    events as unknown as ContainerEventService,
  );
  return { actor, fresh, tx, calls, calculation, orders, invoices };
}

describe('billing transitions serialize state checks with gate-out', () => {
  it('issues an explicitly free nonempty order as PAID without requiring a zero payment', async () => {
    const f = fixture('CONFIRMED');
    f.fresh.totalAmount = 0;
    const invoice = {
      id: 'invoice',
      invoiceNo: 'INV-0',
      totalAmount: 0,
      paidAmount: 0,
      status: 'PAID',
      issuedAt: new Date(),
      dueAt: null,
      allocations: [],
      serviceOrder: { consignee: { name: 'Customer', email: 'customer@example.com', taxCode: '123' },
        icdId: 'site', containerVisit: { houseBlId: null }, subtotalAmount: 0, vatAmount: 0, currency: 'VND', items: [] },
    };
    f.tx.invoice.create.mockResolvedValue(invoice);
    f.tx.invoice.findUniqueOrThrow.mockResolvedValue(invoice);
    const result = await f.invoices.issueInvoice('order', { dueAt: '2026-12-15' }, f.actor);
    expect(result.status).toBe('PAID');
    expect(f.tx.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        recipientEmail: 'customer@example.com', type: 'INVOICE_EMAIL',
        sourceId: invoice.id, deliveries: { create: expect.objectContaining({ channel: 'EMAIL' }) },
      }),
    }));
    expect(f.tx.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PAID', totalAmount: 0, paidAmount: 0 }),
      }),
    );
  });
  it('does not recalculate a draft confirmed while it waited for the visit lock', async () => {
    const f = fixture();
    await expect(f.orders.recalculateDraftOrder('order', f.actor)).rejects.toMatchObject({
      response: { code: 'SERVICE_ORDER_INVALID_STATE' },
    });
    expect(f.tx.serviceOrderItem.deleteMany).not.toHaveBeenCalled();
  });
  it('does not create a second draft found after locking the visit', async () => {
    const f = fixture('DRAFT');
    await expect(
      f.orders.createDraftOrder({ containerVisitId: 'visit' }, f.actor),
    ).rejects.toMatchObject({ response: { code: 'BILLING_DRAFT_ORDER_EXISTS' } });
    expect(f.tx.serviceOrder.create).not.toHaveBeenCalled();
  });
  it('does not confirm an order cancelled while waiting', async () => {
    const f = fixture('CANCELLED');
    await expect(f.orders.confirmOrder('order', f.actor)).rejects.toMatchObject({
      response: { code: 'SERVICE_ORDER_INVALID_STATE' },
    });
    expect(f.tx.serviceOrder.update).not.toHaveBeenCalled();
  });
  it('does not cancel an order invoiced while waiting', async () => {
    const f = fixture('INVOICED');
    await expect(
      f.orders.cancelOrder('order', { reason: 'Correction' }, f.actor),
    ).rejects.toMatchObject({ response: { code: 'SERVICE_ORDER_INVALID_STATE' } });
    expect(f.tx.serviceOrder.update).not.toHaveBeenCalled();
  });
  it('locks the visit before order and re-reads before invoice issuance', async () => {
    const f = fixture('CANCELLED');
    await expect(
      f.invoices.issueInvoice('order', { dueAt: '2026-12-15' }, f.actor),
    ).rejects.toMatchObject({ response: { code: 'SERVICE_ORDER_INVALID_STATE' } });
    expect(f.calls).toEqual(expect.arrayContaining(['visit-lock', 'order-lock']));
    expect(f.calls.indexOf('visit-lock')).toBeLessThan(f.calls.indexOf('order-lock'));
    expect(f.calls.lastIndexOf('order-read')).toBeGreaterThan(f.calls.indexOf('order-lock'));
    expect(f.tx.invoice.create).not.toHaveBeenCalled();
  });
  it('re-issues invoice after void: creates a new invoice when findFirst returns null', async () => {
    const f = fixture('CONFIRMED');
    // Simulate: a voided invoice exists but findFirst for non-VOID returns null
    f.tx.invoice.findFirst.mockResolvedValue(null);
    const invoice = {
      id: 'invoice-new',
      invoiceNo: 'INV-2',
      totalAmount: 100,
      paidAmount: 0,
      status: 'UNPAID',
      issuedAt: new Date(),
      dueAt: new Date(),
      allocations: [],
      serviceOrder: {
        consignee: { name: 'Customer', email: 'cust@example.com', taxCode: '456' },
        icdId: 'site',
        containerVisit: { houseBlId: null },
        subtotalAmount: 100,
        vatAmount: 10,
        currency: 'VND',
        items: [],
      },
    };
    f.tx.invoice.create.mockResolvedValue(invoice);
    f.tx.invoice.findUniqueOrThrow.mockResolvedValue(invoice);
    await f.invoices.issueInvoice('order', { dueAt: '2026-12-20' }, f.actor);
    expect(f.tx.invoice.create).toHaveBeenCalled();
  });

  it('rejects billing writes if gate-out won the visit lock', async () => {
    const f = fixture('DRAFT');
    f.tx.containerVisit.findFirst.mockResolvedValue({
      id: 'visit',
      icdId: 'site',
      state: 'EXITED',
    });
    await expect(f.orders.confirmOrder('order', f.actor)).rejects.toMatchObject({
      response: { code: 'BILLING_CONTAINER_NOT_BILLABLE' },
    });
    expect(f.tx.serviceOrder.update).not.toHaveBeenCalled();
  });
});
