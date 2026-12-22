import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/database/prisma.service';
import { CONTAINER_EVENT_TYPES } from '../src/modules/containers/constants/container-event-types.constants';
import { ContainerStatePolicy } from '../src/modules/containers/policies/container-state.policy';
import { ContainerEventService } from '../src/modules/containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../src/modules/containers/services/container-visit-transition.service';
import { Iso6346Validator } from '../src/modules/containers/utils/iso-6346.validator';
import { MovementOrderStatePolicy } from '../src/modules/movement-orders/policies/movement-order-state.policy';
import { MovementOrdersService } from '../src/modules/movement-orders/movement-orders.service';
import { assertE2EDatabase } from './helpers/assert-e2e-database';

// Opt-in only, same isolated MySQL as p1-database.e2e-spec.ts: never the developer database.
const isolated = process.env.P1_TEST_DATABASE === 'icd_p1_20261203_e2e';
const describeIsolated = isolated ? describe : describe.skip;

const DAY = 24 * 60 * 60 * 1000;

// Each race opens real transactions and waits on InnoDB row locks.
jest.setTimeout(30_000);

describeIsolated('Movement Order commands racing on one container (isolated MySQL)', () => {
  let db: PrismaService;
  let service: MovementOrdersService;
  let icdId: string;
  let userId: string;
  let consigneeId: string;
  let serial = Math.floor(Math.random() * 800_000);

  const containerNumber = () => {
    const prefix = `MORU${String(++serial).padStart(6, '0')}`;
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
    const site = await db.icdSite.create({ data: { code: `MO-${token}`, name: 'MO race' } });
    const user = await db.user.create({
      data: { icdId: site.id, name: 'MO race', email: `mo-${token}@example.test`, passwordHash: 'unused' },
    });
    icdId = site.id;
    userId = user.id;
    consigneeId = (await db.consignee.create({ data: { name: `MO ${token}`, taxCode: token } })).id;
    const events = new ContainerEventService(db);
    service = new MovementOrdersService(
      db,
      new MovementOrderStatePolicy(),
      new ContainerVisitTransitionService(new ContainerStatePolicy(), events),
      events,
    );
  });

  // A race that fails before release() must not leave its lock holder open:
  // the open transaction would keep the suite from ever finishing.
  const holders: Array<{ release: () => void; done: Promise<unknown> }> = [];
  afterEach(async () => {
    for (const holder of holders.splice(0)) {
      holder.release();
      await holder.done.catch(() => undefined);
    }
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  const fixture = async () => {
    const container = await db.container.create({
      data: { containerNumber: containerNumber(), isoCode: '22G1', size: 'SIZE_20', type: 'DRY' },
    });
    const visit = await db.containerVisit.create({
      data: { icdId, containerId: container.id, consigneeId, state: 'PENDING' },
    });
    const order = await db.movementOrder.create({
      data: {
        containerVisitId: visit.id,
        status: 'DRAFT',
        expiresAt: new Date(Date.now() + DAY),
        createdById: userId,
      },
    });
    return { visit, order };
  };

  /**
   * Another command takes the container visit lock, writes, and keeps its
   * transaction open until `release()` — the window a racing command waits in.
   */
  const holdVisitLock = async (
    visitId: string,
    write: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    const done = db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM container_visit WHERE id = ${visitId} FOR UPDATE`;
        await write(tx);
        locked();
        await released;
      },
      { timeout: 20_000 },
    );
    holders.push({ release, done });
    // If the holder fails before it takes the lock, surface that instead of waiting forever.
    await Promise.race([
      isLocked,
      done.then(() => {
        throw new Error('the lock holder finished before it took the lock');
      }),
    ]);
    return { release, done };
  };

  /**
   * Resolves once some transaction is blocked waiting for a row lock. Fails
   * fast, with its outcome, if the racing command finished without waiting.
   */
  const untilWaitingForALock = (racing: Promise<{ ok: boolean; error?: unknown }>) =>
    Promise.race([
      untilACommandWaitsForALock(),
      racing.then((outcome) => {
        const detail = outcome.ok ? 'succeeded' : String((outcome.error as Error)?.message ?? outcome.error);
        throw new Error(`the racing command finished without waiting for the lock: ${detail}`);
      }),
    ]);

  const untilACommandWaitsForALock = async () => {
    for (let attempt = 0; attempt < 400; attempt++) {
      // data_lock_waits, not innodb_trx: a SELECT ... FOR UPDATE blocked while the
      // optimizer reads a primary-key row is not always listed in innodb_trx.
      const rows = await db.$queryRaw<Array<{ waiting: bigint | number }>>`
        SELECT COUNT(*) AS waiting FROM performance_schema.data_lock_waits
      `;
      if (Number(rows[0]?.waiting ?? 0) > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('the racing command never waited for the container lock');
  };

  const settle = <T>(promise: Promise<T>) =>
    promise.then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    );

  it('refuses to authorize an order that was cancelled while it waited for the container', async () => {
    const { visit, order } = await fixture();
    const cancel = await holdVisitLock(visit.id, (tx) =>
      tx.movementOrder.update({ where: { id: order.id }, data: { status: 'CANCELLED' } }),
    );

    const authorizing = settle(service.authorize(icdId, order.id, userId, {}));
    await untilWaitingForALock(authorizing);
    cancel.release();
    await cancel.done;
    const outcome = await authorizing;

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : outcome.error).toBeInstanceOf(ConflictException);
    expect((await db.movementOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CANCELLED');
    expect((await db.containerVisit.findUniqueOrThrow({ where: { id: visit.id } })).state).toBe('PENDING');
    expect(
      await db.containerEvent.count({
        where: { visitId: visit.id, eventType: CONTAINER_EVENT_TYPES.MOVEMENT_AUTHORIZED },
      }),
    ).toBe(0);
  });

  it('refuses to change the expiry of an order that was authorized while it waited', async () => {
    const { visit, order } = await fixture();
    const authorize = await holdVisitLock(visit.id, async (tx) => {
      await tx.containerVisit.update({ where: { id: visit.id }, data: { state: 'AUTHORIZED' } });
      await tx.movementOrder.update({
        where: { id: order.id },
        data: { status: 'AUTHORIZED', authorizedById: userId, authorizedAt: new Date() },
      });
    });

    const updating = settle(
      service.update(icdId, order.id, userId, { expiresAt: new Date(Date.now() + 5 * DAY) }),
    );
    await untilWaitingForALock(updating);
    authorize.release();
    await authorize.done;
    const outcome = await updating;

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : outcome.error).toBeInstanceOf(ConflictException);
    const after = await db.movementOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('AUTHORIZED');
    expect(after.expiresAt?.getTime()).toBe(order.expiresAt?.getTime());
  });

  it('lets exactly one of two simultaneous approvals win', async () => {
    const { visit, order } = await fixture();

    const outcomes = await Promise.all([
      settle(service.authorize(icdId, order.id, userId, {})),
      settle(service.authorize(icdId, order.id, userId, {})),
    ]);

    expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
    const loser = outcomes.find((outcome) => !outcome.ok);
    expect(loser && !loser.ok ? loser.error : null).toBeInstanceOf(ConflictException);
    expect((await db.movementOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('AUTHORIZED');
    expect((await db.containerVisit.findUniqueOrThrow({ where: { id: visit.id } })).state).toBe('AUTHORIZED');
    expect(
      await db.containerEvent.count({
        where: { visitId: visit.id, eventType: CONTAINER_EVENT_TYPES.MOVEMENT_AUTHORIZED },
      }),
    ).toBe(1);
  });

  it('saves a draft edit that changes nothing without reporting a conflict', async () => {
    const { visit, order } = await fixture();

    // The guarded write counts matched rows, not changed rows, so an unchanged save still succeeds.
    await service.update(icdId, order.id, userId, { expiresAt: order.expiresAt ?? undefined });
    const saved = await service.update(icdId, order.id, userId, {});

    expect(saved.status).toBe('DRAFT');
    expect(saved.expiresAt?.getTime()).toBe(order.expiresAt?.getTime());
    expect(
      await db.containerEvent.count({
        where: { visitId: visit.id, eventType: CONTAINER_EVENT_TYPES.MOVEMENT_ORDER_UPDATED },
      }),
    ).toBe(2);
  });

  it('does not approve or edit an order of another ICD', async () => {
    const { visit, order } = await fixture();
    const otherIcd = await db.icdSite.create({ data: { code: `MO-${randomUUID()}`, name: 'MO other' } });

    await expect(service.authorize(otherIcd.id, order.id, userId, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.update(otherIcd.id, order.id, userId, { expiresAt: new Date(Date.now() + 3 * DAY) }),
    ).rejects.toBeInstanceOf(NotFoundException);

    const after = await db.movementOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.status).toBe('DRAFT');
    expect(after.expiresAt?.getTime()).toBe(order.expiresAt?.getTime());
    expect((await db.containerVisit.findUniqueOrThrow({ where: { id: visit.id } })).state).toBe('PENDING');
  });

  it('authorizes a draft order and returns it with its container details', async () => {
    const { visit, order } = await fixture();
    const expiresAt = new Date(Date.now() + 2 * DAY);

    const authorized = await service.authorize(icdId, order.id, userId, { expiresAt });

    expect(authorized.status).toBe('AUTHORIZED');
    expect(authorized.authorizedById).toBe(userId);
    expect(authorized.expiresAt?.getTime()).toBe(expiresAt.getTime());
    expect(authorized.containerVisit.id).toBe(visit.id);
    expect(authorized.containerVisit.state).toBe('AUTHORIZED');
  });
});
