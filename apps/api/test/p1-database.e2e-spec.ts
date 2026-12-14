import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/database/prisma.service';
import type { AuthenticatedUser } from '../src/common/types/authenticated-user.types';
import { PaymentService } from '../src/modules/billing/services/payment.service';
import { InvoiceService } from '../src/modules/billing/services/invoice.service';
import { QueryPaymentsDto } from '../src/modules/billing/dto/payment/query-payments.dto';
import { ContainersService } from '../src/modules/containers/containers.service';
import { ContainerEventService } from '../src/modules/containers/services/container-event.service';
import { Iso6346Validator } from '../src/modules/containers/utils/iso-6346.validator';
import { PartnerApiCommandExecutorService } from '../src/modules/partner-handover/external/services/partner-api-command-executor.service';
import { PartnerApiIdempotencyService } from '../src/modules/partner-handover/external/services/partner-api-idempotency.service';
import { PartnerCommandOutcomeException } from '../src/modules/partner-handover/external/utils/partner-api-error.util';
import type { PartnerApiPrincipal } from '../src/modules/partner-handover/external/types/partner-api.types';
import { assertE2EDatabase } from './helpers/assert-e2e-database';
import { ContainerInspectionService } from '../src/modules/yard/services/container-inspection.service';
import { ContainerInspectionPolicy } from '../src/modules/yard/policies/container-inspection.policy';
import { YardReadinessService } from '../src/modules/yard/services/yard-readiness.service';
import { InYardBookingService } from '../src/modules/yard/services/in-yard-booking.service';
import { InYardBookingPolicy } from '../src/modules/yard/policies/in-yard-booking.policy';
import type { NotificationTriggerService } from '../src/modules/notifications/services/notification-trigger.service';

// Opt-in only: this suite never reads the project's .env and cannot target a
// developer database. Start the isolated MySQL described in the repair report.
const isolated = process.env.P1_TEST_DATABASE === 'icd_p1_20261203_e2e';
const describeIsolated = isolated ? describe : describe.skip;

describeIsolated('P1 transactions on isolated MySQL', () => {
  let db: PrismaService;
  let payments: PaymentService;
  let containers: ContainersService;
  let executor: PartnerApiCommandExecutorService;
  let actor: AuthenticatedUser;
  let foreignActor: AuthenticatedUser;
  let principal: PartnerApiPrincipal;
  let consigneeId: string;
  let tariffId: string;
  let foreignTariffId: string;
  let serial = Math.floor(Math.random() * 800_000);

  const containerNumber = () => {
    const prefix = `TSTU${String(++serial).padStart(6, '0')}`;
    return `${prefix}${Iso6346Validator.calculateCheckDigit(prefix)}`;
  };

  beforeAll(async () => {
    db = new PrismaService(
      new ConfigService({
        MYSQL_HOST: '127.0.0.1',
        MYSQL_PORT: '3310',
        MYSQL_USER: 'root',
        MYSQL_PASSWORD: '',
        MYSQL_DATABASE: 'icd_p1_20261203_e2e',
        MYSQL_CONNECTION_LIMIT: '10',
      }),
    );
    await db.$connect();
    await assertE2EDatabase(db);
    const token = randomUUID();
    const makeActor = async (suffix: string): Promise<AuthenticatedUser> => {
      const site = await db.icdSite.create({ data: { code: `${suffix}-${token}`, name: suffix } });
      const user = await db.user.create({
        data: {
          icdId: site.id,
          name: suffix,
          email: `${suffix}-${token}@example.test`,
          passwordHash: 'unused',
        },
      });
      return {
        id: user.id,
        icdId: site.id,
        name: user.name,
        email: user.email,
        sessionId: randomUUID(),
        roleCodes: [],
        permissionCodes: [],
      };
    };
    actor = await makeActor('P1-A');
    foreignActor = await makeActor('P1-B');
    consigneeId = (await db.consignee.create({ data: { name: `P1 ${token}`, taxCode: token } })).id;
    const tariffFor = async (owner: AuthenticatedUser) =>
      (
        await db.tariff.create({
          data: {
            icdId: owner.icdId,
            name: 'P1 test tariff',
            createdById: owner.id,
            effectiveFrom: new Date('2026-01-01T00:00:00Z'),
            status: 'ACTIVE',
          },
        })
      ).id;
    tariffId = await tariffFor(actor);
    foreignTariffId = await tariffFor(foreignActor);
    const partner = await db.partnerApiClient.create({
      data: {
        partnerCode: `P1-${token}`,
        partnerName: 'P1 isolated',
        apiKeyHash: token.replaceAll('-', '').repeat(2),
        scopes: [],
        createdById: actor.id,
      },
    });
    principal = {
      clientId: partner.id,
      partnerCode: partner.partnerCode,
      partnerName: partner.partnerName,
      scopes: [],
    };
    payments = new PaymentService(db, new ContainerEventService(db));
    containers = new ContainersService(db);
    executor = new PartnerApiCommandExecutorService(db, new PartnerApiIdempotencyService());
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  const fixture = async (owner = actor, total = 100) => {
    const container = await db.container.create({
      data: {
        containerNumber: containerNumber(),
        isoCode: '22G1',
        size: 'SIZE_20',
        type: 'DRY',
      },
    });
    const visit = await db.containerVisit.create({
      data: {
        icdId: owner.icdId,
        containerId: container.id,
        consigneeId,
        state: 'IN_YARD',
        gateInAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
    const order = await db.serviceOrder.create({
      data: {
        icdId: owner.icdId,
        containerVisitId: visit.id,
        consigneeId,
        tariffId: owner.icdId === actor.icdId ? tariffId : foreignTariffId,
        orderNumber: `P1-SO-${randomUUID()}`,
        createdById: owner.id,
        subtotalAmount: total,
        vatAmount: 0,
        totalAmount: total,
        asOfDate: new Date(),
        status: 'INVOICED',
      },
    });
    const invoice = await db.invoice.create({
      data: {
        serviceOrderId: order.id,
        invoiceNo: `P1-INV-${randomUUID()}`,
        totalAmount: total,
      },
    });
    return { container, visit, invoice };
  };

  const pay = (invoiceId: string, amount: number) =>
    payments.create(
      {
        consigneeId,
        amount,
        method: 'CASH',
        paidAt: new Date().toISOString(),
        paymentRef: `P1-PAY-${randomUUID()}`,
        allocations: [{ invoiceId, amount }],
      },
      actor,
    );

  it('F16: replays one committed partial payment after the caller loses the response', async () => {
    const { invoice } = await fixture(actor, 500);
    const key = randomUUID();
    const dto = { amount: 100, method: 'CASH' as const, paidAt: new Date().toISOString() };
    const submit = () => payments.createForInvoice(invoice.id, dto, actor, key);
    const loseResponse = async () => { await submit(); throw new Error('connection closed after commit'); };
    await expect(loseResponse()).rejects.toThrow('connection closed');
    const [a, b] = await Promise.all([submit(), submit()]);
    expect(a).toEqual(b);
    await expect(payments.createForInvoice(invoice.id, { ...dto, amount: 90 }, actor, key))
      .rejects.toMatchObject({ status: 409 });
    const ledger = await db.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: { allocations: true } });
    expect(ledger.allocations).toHaveLength(1);
    expect(ledger.allocations[0]?.paymentId).toBe(a.id);
    expect(Number(ledger.paidAmount)).toBe(100);
    const next = await payments.createForInvoice(invoice.id, dto, actor, randomUUID());
    expect(next.id).not.toBe(a.id);
  });

  it('F16: parallel first attempts produce one inspection and one booking per intent', async () => {
    const { visit } = await fixture();
    const events = new ContainerEventService(db);
    const inspections = new ContainerInspectionService(db, new ContainerInspectionPolicy(), events,
      {} as NotificationTriggerService);
    const bookings = new InYardBookingService(db, new InYardBookingPolicy(), events);
    const inspectionKey = randomUUID(), bookingKey = randomUUID();
    const inspect = () => inspections.requestInspection(visit.id, { inspectionType: 'CUSTOMS' }, actor, inspectionKey);
    const dto = { bookingType: 'STRIPPING' as const, scheduledAt: new Date().toISOString() };
    const book = () => bookings.createBooking(visit.id, dto, actor, bookingKey);
    const [i1, i2, b1, b2] = await Promise.all([inspect(), inspect(), book(), book()]);
    expect(i1.id).toBe(i2.id);
    expect(b1.id).toBe(b2.id);
    expect(await db.containerInspection.count({ where: { containerVisitId: visit.id } })).toBe(1);
    expect(await db.inYardBooking.count({ where: { containerVisitId: visit.id } })).toBe(1);
  });

  it('serializes conflicting allocations across real pooled connections', async () => {
    const { invoice } = await fixture();
    const results = await Promise.allSettled([pay(invoice.id, 60), pay(invoice.id, 50)]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (result) => result.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(BadRequestException);
    const current = await db.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: { allocations: true },
    });
    const allocated = current.allocations.reduce((sum, item) => sum + Number(item.amount), 0);
    expect(Number(current.paidAmount)).toBe(allocated);
    expect(allocated).toBeLessThanOrEqual(100);
  });

  it('retains both concurrent half-payments and marks paid exactly at the total', async () => {
    const { invoice } = await fixture();
    await Promise.all([pay(invoice.id, 50), pay(invoice.id, 50)]);
    const current = await db.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: { allocations: true },
    });
    expect(current.allocations).toHaveLength(2);
    expect(Number(current.paidAmount)).toBe(100);
    expect(current.status).toBe('PAID');
  });

  it('issues one invoice when two callers race and rejects the loser after locking', async () => {
    const { visit } = await fixture();
    const serviceType = await db.serviceType.create({ data: {
      code: `P1-${randomUUID()}`, name: 'Test service', unit: 'container',
    } });
    const order = await db.serviceOrder.create({ data: {
      icdId: actor.icdId, containerVisitId: visit.id, consigneeId, tariffId,
      orderNumber: `P1-SO-${randomUUID()}`, createdById: actor.id,
      subtotalAmount: 100, vatAmount: 0, totalAmount: 100,
      asOfDate: new Date(), status: 'CONFIRMED',
      items: { create: { serviceTypeId: serviceType.id, sourceType: 'P1',
        quantity: 1, unit: 'container', unitPrice: 100, amount: 100 } },
    } });
    const invoices = new InvoiceService(db, new ContainerEventService(db));
    const issue = () => invoices.issueInvoice(order.id, { dueAt: '2026-12-31T00:00:00Z' }, actor);
    const results = await Promise.allSettled([issue(), issue()]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(result => result.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(BadRequestException);
    expect(await db.invoice.count({ where: { serviceOrderId: order.id } })).toBe(1);
  });

  it('resolves one HOLD atomically, preserves its original result and clears readiness', async () => {
    const { visit } = await fixture();
    const inspection = await db.containerInspection.create({ data: {
      containerVisitId: visit.id, inspectionType: 'CUSTOMS', createdById: actor.id,
      status: 'COMPLETED', result: 'HOLD', completedById: actor.id, completedAt: new Date(),
    } });
    const inspections = new ContainerInspectionService(db, new ContainerInspectionPolicy(),
      new ContainerEventService(db), {} as NotificationTriggerService);
    const readiness = new YardReadinessService();
    expect((await readiness.checkWithDb(db, visit.id)).inspectionHoldCount).toBe(1);
    await expect(inspections.resolveInspectionHold(inspection.id, { reason: 'Reviewed' }, foreignActor))
      .rejects.toMatchObject({ status: 404 });
    const resolve = () => inspections.resolveInspectionHold(inspection.id, { reason: 'Reviewed' }, actor);
    const results = await Promise.allSettled([resolve(), resolve()]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(result => result.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);
    expect((await readiness.checkWithDb(db, visit.id)).inspectionHoldCount).toBe(0);
    expect(await db.containerInspection.findUnique({ where: { id: inspection.id } }))
      .toMatchObject({ result: 'HOLD', status: 'COMPLETED' });
    expect(await db.containerEvent.count({ where: { visitId: visit.id,
      eventType: 'INSPECTION_HOLD_RESOLVED' } })).toBe(1);
  });

  it('filters payment detail/list/count including legacy mixed-ICD allocations', async () => {
    const local = await fixture();
    const foreign = await fixture(foreignActor);
    const mixed = await db.payment.create({
      data: {
        consigneeId,
        recordedById: actor.id,
        amount: 20,
        method: 'CASH',
        paidAt: new Date(),
        paymentRef: `P1-MIXED-${randomUUID()}`,
        allocations: {
          create: [
            { invoiceId: local.invoice.id, amount: 10 },
            { invoiceId: foreign.invoice.id, amount: 10 },
          ],
        },
      },
    });
    await expect(payments.findById(mixed.id, actor)).rejects.toMatchObject({ status: 404 });
    await expect(payments.findById(mixed.id, foreignActor)).rejects.toMatchObject({ status: 404 });
    const query = new QueryPaymentsDto();
    query.paymentRef = mixed.paymentRef;
    const list = await payments.findMany(query, actor);
    expect(list.data).toEqual([]);
    expect(list.meta.total).toBe(0);
    await expect(pay(foreign.invoice.id, 10)).rejects.toMatchObject({ status: 404 });
  });

  it('rolls back changed container specs on duplicate active visit', async () => {
    const { container } = await fixture();
    await expect(
      containers.createVisit(actor.icdId, actor.id, {
        containerNumber: container.containerNumber,
        isoCode: '45R1',
        size: 'SIZE_40',
        type: 'REEFER',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await db.container.findUnique({ where: { id: container.id } })).toMatchObject({
      size: 'SIZE_20',
      type: 'DRY',
      isoCode: '22G1',
    });
  });

  it('allows only one active visit when a new physical container is created concurrently', async () => {
    const number = containerNumber();
    const dto = {
      containerNumber: number,
      isoCode: '22G1',
      size: 'SIZE_20' as const,
      type: 'DRY' as const,
    };
    const results = await Promise.allSettled([
      containers.createVisit(actor.icdId, actor.id, dto),
      containers.createVisit(foreignActor.icdId, foreignActor.id, dto),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (result) => result.status === 'rejected',
    ) as PromiseRejectedResult;
    if (!(rejected.reason instanceof BadRequestException)) {
      throw new Error(`Unexpected concurrent container error: ${JSON.stringify({
        code: rejected.reason?.code, meta: rejected.reason?.meta,
      })}`);
    }
    expect(rejected.reason).toBeInstanceOf(BadRequestException);
    expect(
      await db.containerVisit.count({ where: { container: { containerNumber: number } } }),
    ).toBe(1);
  });

  it('commits one partner action with canonical date replay under concurrent requests', async () => {
    const { visit } = await fixture();
    const key = `P1-${randomUUID()}`;
    const at = new Date('2026-12-03T03:00:00.000Z');
    let executions = 0;
    const invoke = (requestId: string) =>
      executor.execute({
        principal,
        endpoint: '/p1/success',
        method: 'POST',
        idempotencyKey: key,
        body: { visitId: visit.id },
        requestId,
        command: async (tx) => {
          executions++;
          await tx.containerEvent.create({
            data: { visitId: visit.id, eventType: 'P1_PARTNER_ONCE', actorId: actor.id },
          });
          return { status: 'SUCCESS', confirmed_at: at };
        },
      });
    const responses = await Promise.all([invoke('first'), invoke('second')]);
    expect(executions).toBe(1);
    expect(responses[0]).toEqual(responses[1]);
    expect(responses[0].confirmed_at).toBe(at.toISOString());
    expect(
      await db.containerEvent.count({ where: { visitId: visit.id, eventType: 'P1_PARTNER_ONCE' } }),
    ).toBe(1);
  });

  it('rolls back failed partner business writes but commits and replays the original 409', async () => {
    const { visit } = await fixture();
    const key = `P1-${randomUUID()}`;
    let executions = 0;
    const invoke = (requestId: string) =>
      executor.execute({
        principal,
        endpoint: '/p1/failure',
        method: 'POST',
        idempotencyKey: key,
        body: { visitId: visit.id },
        requestId,
        command: async (tx) => {
          executions++;
          await tx.containerEvent.create({
            data: { visitId: visit.id, eventType: 'P1_ROLLBACK', actorId: actor.id },
          });
          throw new ConflictException({
            code: 'P1_EXPECTED_CONFLICT',
            message: 'Expected test conflict',
          });
        },
      });
    const first = await invoke('original-request').catch(
      (error) => error as PartnerCommandOutcomeException,
    );
    const replay = await invoke('retry-request').catch(
      (error) => error as PartnerCommandOutcomeException,
    );
    expect(first).toBeInstanceOf(PartnerCommandOutcomeException);
    expect(first.getStatus()).toBe(409);
    expect(replay.getStatus()).toBe(409);
    expect(replay.getResponse()).toEqual(first.getResponse());
    expect(executions).toBe(1);
    expect(
      await db.containerEvent.count({ where: { visitId: visit.id, eventType: 'P1_ROLLBACK' } }),
    ).toBe(0);
    const outcome = await db.partnerApiLog.findFirstOrThrow({
      where: { partnerApiClientId: principal.clientId, idempotencyKey: key },
    });
    expect(outcome.httpStatus).toBe(409);
    expect(outcome.completedAt).not.toBeNull();
  });

  it('rolls back reservation and action if durable outcome persistence fails, then permits retry', async () => {
    const { visit } = await fixture();
    const key = `P1-${randomUUID()}`;
    const invoke = (invalidRelation: boolean) =>
      executor.execute({
        principal,
        endpoint: '/p1/persistence',
        method: 'POST',
        idempotencyKey: key,
        body: { visitId: visit.id },
        requestId: 'persist-test',
        command: async (tx) => {
          await tx.containerEvent.create({
            data: { visitId: visit.id, eventType: 'P1_DURABLE', actorId: actor.id },
          });
          return {
            status: 'SUCCESS',
            ...(invalidRelation && { handover_id: '00000000-0000-0000-0000-000000000000' }),
          };
        },
      });
    await expect(invoke(true)).rejects.toBeDefined();
    expect(
      await db.containerEvent.count({ where: { visitId: visit.id, eventType: 'P1_DURABLE' } }),
    ).toBe(0);
    expect(
      await db.partnerApiLog.count({
        where: { partnerApiClientId: principal.clientId, idempotencyKey: key },
      }),
    ).toBe(0);
    await expect(invoke(false)).resolves.toMatchObject({ status: 'SUCCESS' });
    expect(
      await db.containerEvent.count({ where: { visitId: visit.id, eventType: 'P1_DURABLE' } }),
    ).toBe(1);
  });
});
