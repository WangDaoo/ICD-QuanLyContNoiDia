import { EdiOutboxStatus, EdiTransport, Prisma } from '../../../generated/prisma/client';
import { EdiDispatcherService } from './edi-dispatcher.service';
import { EdiOutboxService } from './edi-outbox.service';

function message(id: string) {
  return {
    id, status: EdiOutboxStatus.PENDING as EdiOutboxStatus, retryCount: 0,
    processingStartedAt: null as Date | null, nextRetryAt: null as Date | null,
    externalReference: null as string | null,
    messageType: 'CODECO_GATE_IN', idempotencyKey: id, requestId: null,
    routingSnapshot: { icdId: 'icd-1', transport: EdiTransport.MOCK },
    payloadSnapshot: {},
  };
}

type Row = ReturnType<typeof message>;
type Where = {
  id?: string;
  status?: EdiOutboxStatus | { in: EdiOutboxStatus[] };
  retryCount?: number;
  processingStartedAt?: Date | null | { lt: Date };
};

function fixture(rows: Row[]) {
  const matches = (row: Row, where: Where) => {
    if (where.id && row.id !== where.id) return false;
    if (where.status && (typeof where.status === 'string'
      ? where.status !== row.status : !where.status.in.includes(row.status))) return false;
    if (where.retryCount !== undefined && row.retryCount !== where.retryCount) return false;
    if ('processingStartedAt' in where) {
      const value = where.processingStartedAt;
      if (value && 'lt' in value) return !!row.processingStartedAt && row.processingStartedAt < value.lt;
      if (row.processingStartedAt?.getTime() !== value?.getTime()) return false;
    }
    return true;
  };
  const model = {
    findMany: jest.fn(async ({ where }: { where: Where }) => rows.filter(row => matches(row, where)).map(row => ({ ...row }))),
    updateMany: jest.fn(async ({ where, data }: { where: Where; data: Partial<Row> }) => {
      const selected = rows.filter(row => matches(row, where));
      selected.forEach(row => Object.assign(row, data));
      return { count: selected.length };
    }),
    update: jest.fn(async ({ where, data }: { where: Where; data: Partial<Row> }) => {
      const row = rows.find(row => matches(row, where));
      if (!row) throw new Prisma.PrismaClientKnownRequestError('Missing', { code: 'P2025', clientVersion: 'test' });
      return Object.assign(row, data);
    }),
  };
  const deliver = jest.fn().mockResolvedValue({ externalReference: 'delivered' });
  const alert = jest.fn();
  const service = new EdiDispatcherService(
    { ediOutboxMessage: model } as never,
    { getConfig: jest.fn().mockResolvedValue({ maxRetries: 3, baseBackoffSeconds: 30, maxBackoffSeconds: 60 }) } as never,
    { createOrUpdateAlert: alert } as never,
    { deliver } as never, {} as never, {} as never,
  );
  return { service, deliver, alert, model };
}

describe('EDI worker ownership', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-03T00:00:00Z')));
  afterEach(() => jest.useRealTimers());

  it('starts the lease when each message is claimed, after slow earlier deliveries', async () => {
    const second = message('last');
    const rows = [message('first'), message('middle-1'), message('middle-2'), second];
    const { service, deliver } = fixture(rows);
    let secondWasRecovered = false;
    let secondClaimedAt: Date | null = null;
    deliver.mockImplementation(async ({ messageId }: { messageId: string }) => {
      if (messageId !== 'last') jest.setSystemTime(Date.now() + 110_000);
      else {
        secondClaimedAt = second.processingStartedAt;
        await service.recoverStaleProcessing();
        secondWasRecovered = second.status !== EdiOutboxStatus.PROCESSING;
      }
      return { externalReference: messageId };
    });
    await service.dispatchPendingBatch();
    expect(secondWasRecovered).toBe(false);
    expect(secondClaimedAt).toEqual(new Date('2026-12-03T00:05:30Z'));
    expect(second.status).toBe(EdiOutboxStatus.SENT);
  });

  it.each([
    ['success', EdiOutboxStatus.SENT], ['failure', EdiOutboxStatus.SENT],
    ['success', EdiOutboxStatus.PROCESSING], ['failure', EdiOutboxStatus.PROCESSING],
  ])('ignores a stale worker %s when the new owner is %s', async (outcome, newerStatus) => {
    const row = message('owned');
    const { service, deliver, alert } = fixture([row]);
    deliver.mockImplementation(async () => {
      jest.setSystemTime(Date.now() + 301_000);
      await service.recoverStaleProcessing();
      row.processingStartedAt = new Date();
      row.status = newerStatus as EdiOutboxStatus;
      row.externalReference = 'new-owner';
      if (outcome === 'failure') throw new Error('old-owner-failure');
      return { externalReference: 'old-owner' };
    });
    const result = await service.dispatchPendingBatch();
    expect(row.status).toBe(newerStatus);
    expect(row.externalReference).toBe('new-owner');
    expect(result.sent).toBe(0);
    expect(result.failed).toBe(0);
    expect(alert).not.toHaveBeenCalled();
  });

  it.each([EdiOutboxStatus.PROCESSING, EdiOutboxStatus.FAILED])('rejects manual retry if an automatic attempt changes the row to %s after the read', async newStatus => {
    const row = message('retry-race');
    row.status = EdiOutboxStatus.FAILED;
    const { model } = fixture([row]);
    const record = jest.fn();
    const findFirst = jest.fn(async () => {
      const snapshot = { ...row };
      row.status = newStatus;
      row.retryCount++;
      row.processingStartedAt = newStatus === EdiOutboxStatus.PROCESSING ? new Date() : null;
      return snapshot;
    });
    const outbox = new EdiOutboxService(
      { ediOutboxMessage: { ...model, findFirst } } as never,
      {} as never, {} as never, { record } as never,
    );
    await expect(outbox.retryOutbox(row.id, { id: 'user', icdId: 'icd-1' } as never)).rejects.toMatchObject({ status: 409 });
    expect(row.status).toBe(newStatus);
    expect(record).not.toHaveBeenCalled();
  });
});
