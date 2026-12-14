import { ArgumentsHost, ConflictException, HttpException } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { PrismaService } from '../../../../database/prisma.service';
import { ExternalHandoversController } from '../controllers/external-handovers.controller';
import { PartnerExternalExceptionFilter } from '../filters/partner-external-exception.filter';
import { hashPartnerRequest } from '../utils/partner-request-hash.util';
import { PartnerApiCommandExecutorService } from './partner-api-command-executor.service';
import { PartnerApiIdempotencyService } from './partner-api-idempotency.service';

type StoredLog = Record<string, unknown> & { id: string };
type State = { logs: StoredLog[]; writes: number };

// A rollback-capable persistence double exercises the real executor and key service.
// MySQL prepared statements reject SAVEPOINT; the real DB suite also covers this.
function createDatabase() {
  let state: State = { logs: [], writes: 0 };
  let failOutcome = false;
  const events: string[] = [];
  function tables(read: () => State) {
    return {
      partnerApiLog: {
        findFirst: jest.fn(
          async ({ where }: { where: Record<string, unknown> }) =>
            read().logs.find((row) =>
              Object.entries(where).every(([key, value]) => row[key] === value),
            ) ?? null,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: 'log-1', completedAt: null, responseBodyRedacted: null, ...data };
          read().logs.push(row);
          return row;
        }),
        update: jest.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            if (failOutcome) {
              failOutcome = false;
              throw new Error('Outcome store unavailable');
            }
            const row = read().logs.find((item) => item.id === where.id)!;
            Object.assign(row, data);
            events.push('outcome');
            return row;
          },
        ),
      },
      partnerApiClient: { update: jest.fn(async () => ({})) },
      transportHandover: {
        update: jest.fn(async () => {
          read().writes++;
          return {};
        }),
      },
    };
  }
  let queue = Promise.resolve();
  const prisma = {
    ...tables(() => state),
    $transaction: jest.fn(
      async (callback: ((tx: unknown) => Promise<unknown>) | Promise<unknown>[]) => {
        if (Array.isArray(callback)) return Promise.all(callback);
        const previous = queue;
        let unlock!: () => void;
        queue = new Promise<void>((resolve) => {
          unlock = resolve;
        });
        await previous;
        const staged = structuredClone(state);
        const tx = {
          ...tables(() => staged),
          $queryRawUnsafe: jest.fn(async () => {
            events.push('lock');
            return [{ id: 'client-1' }];
          }),
          $executeRawUnsafe: jest.fn(async () => {
            throw new Error('MySQL 1295: command not supported in the prepared statement protocol');
          }),
        };
        try {
          const result = await callback(tx);
          state = staged;
          events.push('commit');
          return result;
        } finally {
          unlock();
        }
      },
    ),
  };
  return {
    prisma: prisma as unknown as PrismaService,
    state: () => state,
    events,
    failOutcome: () => {
      failOutcome = true;
    },
  };
}

describe('PartnerApiCommandExecutorService atomic outcomes', () => {
  const principal = { clientId: 'client-1', partnerCode: 'P1', partnerName: 'Partner', scopes: [] };
  const base = {
    principal,
    endpoint: '/v1/external/handovers/h1/accept',
    method: 'POST',
    idempotencyKey: 'accept-key-12345',
    body: { accepted_at: '2026-12-03T01:00:00.000Z' },
    requestId: 'first-request',
  };
  const response = {
    handover_id: 'h1',
    status: 'PARTNER_ACCEPTED',
    partner_accepted_at: new Date('2026-12-03T01:00:00.000Z'),
    optional_value: null,
  };
  function setup() {
    const db = createDatabase();
    const executor = new PartnerApiCommandExecutorService(
      db.prisma,
      new PartnerApiIdempotencyService(),
    );
    return { db, executor };
  }

  it('returns and replays identical canonical ISO timestamps and null fields', async () => {
    const { db, executor } = setup();
    const command = jest.fn(async () => response);
    const first = await executor.execute({ ...base, command });
    const replay = await executor.execute({ ...base, requestId: 'second-request', command });
    expect(first).toEqual({
      ...response,
      partner_accepted_at: response.partner_accepted_at.toISOString(),
    });
    expect(replay).toEqual(first);
    expect(db.state().logs[0]!.responseBodyRedacted).toEqual(first);
    expect(command).toHaveBeenCalledTimes(1);
    expect(db.events.indexOf('outcome')).toBeLessThan(db.events.indexOf('commit'));
  });

  it('rolls back the command and reservation if storing the outcome fails', async () => {
    const { db, executor } = setup();
    db.failOutcome();
    const command = jest.fn(async (tx) => {
      await tx.transportHandover.update({ where: { id: 'h1' }, data: {} });
      return response;
    });
    await expect(executor.execute({ ...base, command })).rejects.toThrow();
    expect(db.state()).toEqual({ logs: [], writes: 0 });
    await executor.execute({ ...base, command });
    expect(db.state().writes).toBe(1);
    expect(command).toHaveBeenCalledTimes(2);
  });

  it.each([409, 500])(
    'durably replays the original HTTP %s error body after rolling back partial writes',
    async (status) => {
      const { db, executor } = setup();
      const command = jest.fn(async (tx) => {
        await tx.transportHandover.update({ where: { id: 'h1' }, data: {} });
        throw status === 409
          ? new ConflictException({ code: 'INVALID_STATE_TRANSITION', message: 'State changed.' })
          : new Error('unexpected');
      });
      const request = async (requestId: string) => {
        try {
          await executor.execute({ ...base, requestId, command });
        } catch (error) {
          const httpResponse = { status: jest.fn().mockReturnThis(), json: jest.fn() };
          new PartnerExternalExceptionFilter().catch(error, {
            switchToHttp: () => ({
              getRequest: () => ({ requestId, headers: {} }),
              getResponse: () => httpResponse,
            }),
          } as unknown as ArgumentsHost);
          return {
            status: httpResponse.status.mock.calls[0][0],
            body: httpResponse.json.mock.calls[0][0],
          };
        }
        return undefined;
      };
      const first = await request('first-request');
      const replay = await request('second-request');
      expect(first?.status).toBe(status);
      expect(replay).toEqual(first);
      expect(first?.body.details).toBeNull();
      expect(db.state().writes).toBe(0);
      expect(db.state().logs[0]!.responseBodyRedacted).toEqual(first?.body);
      expect(command).toHaveBeenCalledTimes(1);
    },
  );

  it('serializes competing same-key commands and returns one durable outcome', async () => {
    const { db, executor } = setup();
    const command = jest.fn(async (tx) => {
      await tx.transportHandover.update({ where: { id: 'h1' }, data: {} });
      return response;
    });
    const results = await Promise.all([
      executor.execute({ ...base, command }),
      executor.execute({ ...base, command }),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(db.state().writes).toBe(1);
    expect(db.state().logs).toHaveLength(1);
    expect(command).toHaveBeenCalledTimes(1);
    expect(db.events[0]).toBe('lock');
  });

  it('returns a competing committed success instead of overwriting it with a rolled-back error', async () => {
    const { db, executor } = setup();
    let calls = 0;
    const command = jest.fn(async (tx) => {
      await tx.transportHandover.update({ where: { id: 'h1' }, data: {} });
      if (++calls === 1) throw new ConflictException('first attempt rolled back');
      return response;
    });
    const results = await Promise.all([
      executor.execute({ ...base, command }),
      executor.execute({ ...base, command }),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(db.state().writes).toBe(1);
    expect(db.state().logs).toHaveLength(1);
    expect(db.state().logs[0]!.httpStatus).toBe(200);
  });

  it('rejects same-key different-body requests without running their command', async () => {
    const { executor } = setup();
    const command = jest.fn(async () => response);
    await executor.execute({ ...base, command });
    await expect(executor.execute({ ...base, body: { changed: true }, command })).rejects.toThrow(
      ConflictException,
    );
    expect(command).toHaveBeenCalledTimes(1);
  });

  it('finishes a legacy orphaned reservation without rerunning uncertain business writes', async () => {
    const { db, executor } = setup();
    db.state().logs.push({
      id: 'legacy',
      ...base,
      partnerApiClientId: principal.clientId,
      requestHash: hashPartnerRequest(base.body),
      completedAt: null,
      responseBodyRedacted: null,
      httpStatus: 0,
    });
    const command = jest.fn(async () => response);
    await expect(executor.execute({ ...base, command })).rejects.toBeInstanceOf(HttpException);
    expect(db.state().logs[0]!.completedAt).toBeTruthy();
    expect(db.state().logs[0]!.httpStatus).toBe(409);
    expect(db.state().logs[0]!.errorCode).toBe('IDEMPOTENCY_OUTCOME_UNKNOWN');
    expect(command).not.toHaveBeenCalled();
  });

  it.each(['accept', 'reject', 'markInTransit', 'deliveryFailed', 'warehouseReceived'] as const)(
    'declares HTTP 200 for the %s command contract',
    (method) => {
      expect(
        Reflect.getMetadata(HTTP_CODE_METADATA, ExternalHandoversController.prototype[method]),
      ).toBe(200);
    },
  );
});
