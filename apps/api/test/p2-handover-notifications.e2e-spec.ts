import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../src/common/types/authenticated-user.types';
import { RequestContextService } from '../src/common/request-context/request-context.service';
import { PrismaService } from '../src/database/prisma.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { InvoiceService } from '../src/modules/billing/services/invoice.service';
import { ContainerEventService } from '../src/modules/containers/services/container-event.service';
import { ClearingAgentService } from '../src/modules/master-data/services/clearing-agent.service';
import { InvoicePdfService } from '../src/modules/notifications/services/invoice-pdf.service';
import { NotificationCronService } from '../src/modules/notifications/services/notification-cron.service';
import { NotificationDispatcherService } from '../src/modules/notifications/services/notification-dispatcher.service';
import { NotificationTriggerService } from '../src/modules/notifications/services/notification-trigger.service';
import { ExternalHandoverCommandService } from '../src/modules/partner-handover/external/services/external-handover-command.service';
import { HandoverService } from '../src/modules/partner-handover/services/handover.service';
import { TransportHandoverReviewService } from '../src/modules/partner-handover/services/transport-handover-review.service';
import { assertE2EDatabase } from './helpers/assert-e2e-database';

const isolated =
  process.env.MYSQL_HOST === '127.0.0.1' &&
  process.env.MYSQL_PORT === '3310' &&
  /^icd_p2_[a-f0-9]+_e2e$/.test(process.env.MYSQL_DATABASE ?? '');
(isolated ? describe : describe.skip)('F15/F20 on isolated MySQL', () => {
  let db: PrismaService;
  let actor: AuthenticatedUser;
  const token = randomUUID().slice(0, 8);

  beforeAll(async () => {
    db = new PrismaService(new ConfigService({ ...process.env, MYSQL_CONNECTION_LIMIT: '10' }));
    await db.$connect();
    await assertE2EDatabase(db);
    const site = await db.icdSite.create({
      data: { code: 'P2-' + token, name: 'P2 recovery test' },
    });
    const user = await db.user.create({
      data: {
        icdId: site.id,
        name: 'Operator',
        passwordHash: 'unused',
        email: token + '@example.invalid',
        roles: { create: { role: { connect: { code: 'OPERATOR' } } } },
      },
    });
    actor = {
      id: user.id,
      icdId: site.id,
      name: user.name,
      email: user.email,
      sessionId: token,
      roleCodes: ['OPERATOR'],
      permissionCodes: [],
    };
    await db.icdSetting.createMany({
      data: [
        {
          icdId: actor.icdId,
          updatedBy: actor.id,
          key: 'BILLING_FREE_STORAGE_DAYS',
          value: '1',
          valueType: 'NUMBER',
        },
        {
          icdId: actor.icdId,
          updatedBy: actor.id,
          key: 'BILLING_STORAGE_DAY_BASIS',
          value: 'CALENDAR',
          valueType: 'STRING',
        },
      ],
    });
  });
  afterAll(async () => {
    await db?.$disconnect();
  });

  async function visit(state: 'IN_YARD' | 'EXITED') {
    return db.containerVisit.create({
      data: {
        icd: { connect: { id: actor.icdId } },
        state,
        gateInAt: new Date(),
        container: {
          create: {
            containerNumber: 'TSTU' + Math.floor(1000000 + Math.random() * 8999999),
            isoCode: '22G1',
            size: 'SIZE_20',
            type: 'DRY',
          },
        },
      },
    });
  }

  it('serializes redelivery, audit and competing replacements without changing the exited visit', async () => {
    const exited = await visit('EXITED');
    const warehouse = await db.customerWarehouse.create({
      data: { icdId: actor.icdId, code: token, name: 'Warehouse' },
    });
    const partner = await db.partnerApiClient.create({
      data: {
        partnerName: 'Carrier',
        partnerCode: token,
        apiKeyHash: token.repeat(8),
        scopes: [],
        createdById: actor.id,
      },
    });
    const service = new HandoverService(
      db,
      new AuditService(db, new RequestContextService()),
      new TransportHandoverReviewService(),
    );
    const input = {
      containerVisitId: exited.id,
      partnerApiClientId: partner.id,
      warehouseId: warehouse.id,
      transportCode: token,
    };
    const handover = await db.transportHandover.create({
      data: { ...input, createdById: actor.id, status: 'IN_TRANSIT' },
    });
    const external = new ExternalHandoverCommandService();
    const fail = () =>
      db.$transaction((tx) =>
        external.deliveryFailed(
          tx,
          handover.id,
          {
            clientId: partner.id,
            partnerCode: token,
            partnerName: 'Carrier',
            scopes: [],
          },
          {
            reason_code: 'CLOSED',
            reason_description: 'Warehouse closed',
            failed_at: new Date().toISOString(),
          },
          randomUUID(),
        ),
      );
    await fail();
    await expect(
      service.recover(
        handover.id,
        { action: 'CANCEL', note: 'Wrong tenant' },
        { ...actor, icdId: randomUUID() },
      ),
    ).rejects.toMatchObject({ status: 404 });
    const retry = () =>
      service.recover(handover.id, { action: 'RETRY', note: 'Warehouse reopened' }, actor);
    const retries = await Promise.allSettled([retry(), retry()]);
    expect(retries.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await fail();
    await service.recover(handover.id, { action: 'CANCEL', note: 'Assign replacement' }, actor);
    const replace = () =>
      service.create({ ...input, transportCode: randomUUID() }, actor.id, actor.icdId);
    const replacements = await Promise.allSettled([replace(), replace()]);
    expect(replacements.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await db.transportConfirmation.count({
        where: { transportHandoverId: handover.id, confirmationType: 'DELIVERY_FAILED' },
      }),
    ).toBe(2);
    expect(
      await db.auditLog.count({ where: { entityId: handover.id, actorUserId: actor.id } }),
    ).toBe(2);
    expect((await db.containerVisit.findUniqueOrThrow({ where: { id: exited.id } })).state).toBe(
      'EXITED',
    );
  });

  it.each(['distinct', 'agent only', 'shared address'] as const)(
    'routes invoice PDFs and gate-out emails for %s contacts, separately from the staff inbox',
    async (mode) => {
      const yard = await visit('IN_YARD');
      const ref = randomUUID().slice(0, 8);
      const customerEmail = mode === 'agent only' ? null : 'customer-' + ref + '@example.invalid';
      const agentEmail =
        mode === 'shared address' ? customerEmail! : 'agent-' + ref + '@example.invalid';
      const expectedEmails = [...new Set([customerEmail, agentEmail].filter(Boolean))].sort();
      const consignee = await db.consignee.create({
        data: { name: 'Customer', taxCode: ref, email: customerEmail },
      });
      const agents = new ClearingAgentService(db);
      const agent = await agents.create({ name: 'Broker', licenseNo: ref });
      await agents.update(agent.id, { email: agentEmail });
      const line = await db.shippingLine.create({ data: { scacCode: ref, name: 'Line' } });
      const manifest = await db.manifest.create({
        data: {
          icdId: actor.icdId,
          manifestNo: ref,
          shippingLineId: line.id,
          vesselName: ref,
          voyageNo: ref,
          eta: new Date(),
          portOfLoading: 'A',
          portOfDischarge: 'B',
          createdById: actor.id,
        },
      });
      const master = await db.masterBl.create({
        data: { manifestId: manifest.id, mblNumber: ref, shippingLineId: line.id },
      });
      const hbl = await db.houseBl.create({
        data: {
          masterBlId: master.id,
          hblNumber: ref,
          consigneeId: consignee.id,
          clearingAgentId: agent.id,
          cargoDescription: 'Cargo',
          grossWeight: 100,
          packageCount: 1,
        },
      });
      await db.containerVisit.update({
        where: { id: yard.id },
        data: { houseBlId: hbl.id, consigneeId: consignee.id },
      });
      const tariff = await db.tariff.create({
        data: {
          icdId: actor.icdId,
          name: 'P2',
          createdById: actor.id,
          effectiveFrom: new Date(),
          status: 'ACTIVE',
        },
      });
      const serviceType = await db.serviceType.findFirstOrThrow({ where: { active: true } });
      const order = await db.serviceOrder.create({
        data: {
          containerVisitId: yard.id,
          consigneeId: consignee.id,
          tariffId: tariff.id,
          orderNumber: 'P2-' + ref,
          icdId: actor.icdId,
          createdById: actor.id,
          subtotalAmount: 100,
          vatAmount: 10,
          totalAmount: 110,
          currency: 'VND',
          asOfDate: new Date(),
          status: 'CONFIRMED',
          items: {
            create: {
              serviceTypeId: serviceType.id,
              sourceType: 'FIXTURE',
              quantity: 1,
              unit: 'visit',
              unitPrice: 100,
              amount: 100,
            },
          },
        },
      });
      const invoice = await new InvoiceService(db, new ContainerEventService(db)).issueInvoice(
        order.id,
        { dueAt: new Date().toISOString() },
        actor,
      );
      const notifications = await db.notification.findMany({
        where: { type: 'INVOICE_EMAIL', sourceId: invoice.id },
        include: { deliveries: true },
      });
      expect(notifications.map((row) => row.recipientEmail).sort()).toEqual(expectedEmails);
      expect(notifications.every((row) => row.deliveries.length === 1)).toBe(true);
      const smtp = { sendEmail: jest.fn().mockResolvedValue({ success: true }) };
      const dispatcher = new NotificationDispatcherService(
        db,
        {} as never,
        smtp as never,
        {} as never,
        {} as never,
        new InvoicePdfService(),
      );
      await dispatcher.processPendingDeliveries();
      for (const address of expectedEmails) {
        const mail = smtp.sendEmail.mock.calls.find(([mail]) => mail.to === address)?.[0];
        expect(mail.attachments[0].content.subarray(0, 5).toString()).toBe('%PDF-');
      }
      const trigger = new NotificationTriggerService(db);
      const gate = {
        icdId: actor.icdId,
        containerVisitId: yard.id,
        containerNo: 'TEST',
        userId: actor.id,
        consigneeEmail: customerEmail ?? undefined,
        agentEmail,
      };
      await trigger.triggerGateOutNotification(gate);
      await trigger.triggerGateOutNotification(gate);
      const gateNotes = await db.notification.findMany({
        where: { type: 'GATE_OUT_COMPLETED', sourceId: yard.id },
      });
      expect(gateNotes.filter((note) => note.recipientUserId === actor.id)).toHaveLength(1);
      expect(
        gateNotes
          .filter((note) => !note.recipientUserId)
          .map((note) => note.recipientEmail)
          .sort(),
      ).toEqual(expectedEmails);
      const cron = new NotificationCronService(db, dispatcher, new NotificationTriggerService(db));
      await cron.handleFreeStorageExpiringCheck();
      await cron.handleFreeStorageExpiringCheck();
      expect(
        await db.notification.count({
          where: {
            sourceId: yard.id,
            type: 'FREE_STORAGE_EXPIRING',
            icdId: actor.icdId,
            recipientUserId: actor.id,
          },
        }),
      ).toBe(1);
    },
  );
});
