import { EdiDispatcherService } from './edi-dispatcher.service';
import { EdiOutboxStatus, EdiTransport } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { EdiConfigService } from './edi-config.service';
import { EdiAlertService } from './edi-alert.service';
import { EdiMockTransport } from '../transports/edi-mock.transport';
import { EdiHttpsTransport } from '../transports/edi-https.transport';
import { EdiSftpTransport } from '../transports/edi-sftp.transport';

describe('EdiDispatcherService', () => {
  let service: EdiDispatcherService;
  let mockPrisma: {
    ediOutboxMessage: {
      updateMany: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
  };
  let mockConfigService: {
    getConfig: jest.Mock;
  };
  let mockAlertService: {
    createOrUpdateAlert: jest.Mock;
  };
  let mockMockTransport: {
    deliver: jest.Mock;
  };
  let mockHttpsTransport: {
    deliver: jest.Mock;
  };
  let mockSftpTransport: {
    deliver: jest.Mock;
  };

  beforeEach(() => {
    mockPrisma = {
      ediOutboxMessage: {
        updateMany: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
    };

    mockConfigService = {
      getConfig: jest.fn().mockResolvedValue({
        maxRetries: 3,
        baseBackoffSeconds: 30,
        maxBackoffSeconds: 3600,
        batchSize: 50,
        processingStaleSeconds: 300,
      }),
    };

    mockAlertService = {
      createOrUpdateAlert: jest.fn().mockResolvedValue({}),
    };

    mockMockTransport = {
      deliver: jest.fn().mockResolvedValue({ externalReference: 'MOCK-123' }),
    };
    mockHttpsTransport = {
      deliver: jest.fn(),
    };
    mockSftpTransport = {
      deliver: jest.fn(),
    };

    service = new EdiDispatcherService(
      mockPrisma as unknown as PrismaService,
      mockConfigService as unknown as EdiConfigService,
      mockAlertService as unknown as EdiAlertService,
      mockMockTransport as unknown as EdiMockTransport,
      mockHttpsTransport as unknown as EdiHttpsTransport,
      mockSftpTransport as unknown as EdiSftpTransport,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('selects due FAILED retries and atomically claims only their observed attempt', async () => {
    const now = new Date('2026-12-03T00:00:00Z');
    jest.useFakeTimers().setSystemTime(now);
    const msg = {
      id: 'retry-1',
      status: EdiOutboxStatus.FAILED,
      retryCount: 1,
      nextRetryAt: now,
      messageType: 'CODECO_GATE_IN',
      idempotencyKey: 'retry-key',
      requestId: 'req',
      routingSnapshot: { icdId: 'icd-1', transport: EdiTransport.MOCK },
      payloadSnapshot: {},
    };
    mockPrisma.ediOutboxMessage.findMany.mockResolvedValue([msg]);
    mockPrisma.ediOutboxMessage.updateMany.mockResolvedValue({ count: 1 });
    await service.dispatchPendingBatch();
    expect(mockPrisma.ediOutboxMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: { in: [EdiOutboxStatus.PENDING, EdiOutboxStatus.FAILED] },
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
        },
      }),
    );
    expect(mockPrisma.ediOutboxMessage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: msg.id,
          status: EdiOutboxStatus.FAILED,
          retryCount: 1,
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
        },
      }),
    );
    expect(mockMockTransport.deliver).toHaveBeenCalledTimes(1);
  });

  it('does not send a due retry after another worker claims it', async () => {
    mockPrisma.ediOutboxMessage.findMany.mockResolvedValue([
      {
        id: 'retry-1',
        status: EdiOutboxStatus.FAILED,
        retryCount: 1,
      },
    ]);
    mockPrisma.ediOutboxMessage.updateMany.mockResolvedValue({ count: 0 });
    await service.dispatchPendingBatch();
    expect(mockMockTransport.deliver).not.toHaveBeenCalled();
    expect(mockPrisma.ediOutboxMessage.update).not.toHaveBeenCalled();
  });

  it('allows only one of two dispatchers to deliver the same due retry', async () => {
    const msg = {
      id: 'concurrent-retry',
      status: EdiOutboxStatus.FAILED,
      retryCount: 1,
      nextRetryAt: new Date(0),
      messageType: 'CODECO_GATE_IN',
      idempotencyKey: 'retry-key',
      requestId: 'req',
      routingSnapshot: { icdId: 'icd-1', transport: EdiTransport.MOCK },
      payloadSnapshot: {},
    };
    mockPrisma.ediOutboxMessage.findMany.mockImplementation(async () => [{ ...msg }]);
    mockPrisma.ediOutboxMessage.updateMany.mockImplementation(async ({ where, data }) => {
      if (where.status !== msg.status || (where.retryCount !== undefined && where.retryCount !== msg.retryCount)) return { count: 0 };
      Object.assign(msg, data);
      return { count: 1 };
    });
    const secondWorker = new EdiDispatcherService(
      mockPrisma as unknown as PrismaService,
      mockConfigService as unknown as EdiConfigService,
      mockAlertService as unknown as EdiAlertService,
      mockMockTransport as unknown as EdiMockTransport,
      mockHttpsTransport as unknown as EdiHttpsTransport,
      mockSftpTransport as unknown as EdiSftpTransport,
    );
    await Promise.all([service.dispatchPendingBatch(), secondWorker.dispatchPendingBatch()]);
    expect(mockMockTransport.deliver).toHaveBeenCalledTimes(1);
    expect(mockPrisma.ediOutboxMessage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: EdiOutboxStatus.SENT }) }),
    );
  });

  it('retries on schedule with capped backoff and stops at the retry limit', async () => {
    const now = new Date('2026-12-03T00:00:00Z');
    jest.useFakeTimers().setSystemTime(now);
    const msg = {
      id: 'retry-loop',
      status: EdiOutboxStatus.PENDING,
      retryCount: 0,
      nextRetryAt: null as Date | null,
      messageType: 'CODECO_GATE_IN',
      idempotencyKey: 'retry-key',
      requestId: 'req',
      routingSnapshot: { icdId: 'icd-1', transport: EdiTransport.MOCK },
      payloadSnapshot: {},
    };
    const matches = (where: {
      status: string | { in: string[] };
      OR: { nextRetryAt: null | { lte: Date } }[];
    }) => {
      const statusMatches =
        typeof where.status === 'string'
          ? where.status === msg.status
          : where.status.in.includes(msg.status);
      return (
        statusMatches &&
        where.OR.some(({ nextRetryAt }) =>
          nextRetryAt === null
            ? msg.nextRetryAt === null
            : msg.nextRetryAt !== null && msg.nextRetryAt <= nextRetryAt.lte,
        )
      );
    };
    mockPrisma.ediOutboxMessage.findMany.mockImplementation(async ({ where }) =>
      matches(where) ? [{ ...msg }] : [],
    );
    mockPrisma.ediOutboxMessage.updateMany.mockImplementation(async ({ where, data }) => {
      if (where.status !== msg.status) return { count: 0 };
      Object.assign(msg, data);
      return { count: 1 };
    });
    mockPrisma.ediOutboxMessage.update.mockImplementation(async ({ data }) =>
      Object.assign(msg, data),
    );
    mockConfigService.getConfig.mockResolvedValue({
      maxRetries: 3,
      baseBackoffSeconds: 30,
      maxBackoffSeconds: 45,
    });
    mockMockTransport.deliver.mockRejectedValue(new Error('timeout'));
    await service.dispatchPendingBatch();
    expect(msg.nextRetryAt).toEqual(new Date(now.getTime() + 30_000));
    jest.setSystemTime(now.getTime() + 29_999);
    await service.dispatchPendingBatch();
    expect(mockMockTransport.deliver).toHaveBeenCalledTimes(1);
    jest.setSystemTime(now.getTime() + 30_000);
    await service.dispatchPendingBatch();
    expect(msg.retryCount).toBe(2);
    expect(msg.nextRetryAt).toEqual(new Date(now.getTime() + 75_000));
    jest.setSystemTime(now.getTime() + 75_000);
    await service.dispatchPendingBatch();
    expect(msg.status).toBe(EdiOutboxStatus.DEAD);
    expect(msg.nextRetryAt).toBeNull();
    await service.dispatchPendingBatch();
    expect(mockMockTransport.deliver).toHaveBeenCalledTimes(3);
  });

  it('should recover stale processing messages', async () => {
    mockPrisma.ediOutboxMessage.updateMany.mockResolvedValue({ count: 2 });

    await service.recoverStaleProcessing();

    expect(mockPrisma.ediOutboxMessage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: EdiOutboxStatus.PROCESSING,
        }),
        data: {
          status: EdiOutboxStatus.PENDING,
          processingStartedAt: null,
        },
      }),
    );
  });

  it('should dispatch pending messages successfully via mock transport', async () => {
    const mockMsg = {
      id: 'msg-1',
      messageType: 'CODECO_GATE_IN',
      idempotencyKey: 'KEY-1',
      requestId: 'REQ-1',
      status: EdiOutboxStatus.PENDING,
      retryCount: 0,
      routingSnapshot: {
        routeId: 'route-1',
        icdId: 'icd-1',
        transport: EdiTransport.MOCK,
        partnerTarget: 'mock://target',
        timeoutMs: 5000,
      },
      payloadSnapshot: {
        schemaVersion: 'CODECO_CANONICAL_JSON_V1',
      },
    };

    mockPrisma.ediOutboxMessage.findMany.mockResolvedValue([mockMsg]);
    mockPrisma.ediOutboxMessage.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.ediOutboxMessage.update.mockResolvedValue({
      ...mockMsg,
      status: EdiOutboxStatus.SENT,
    });

    const result = await service.dispatchPendingBatch(10);

    expect(result.processed).toBe(1);
    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);
    expect(mockMockTransport.deliver).toHaveBeenCalled();
    expect(mockPrisma.ediOutboxMessage.updateMany).toHaveBeenCalledWith({
      where: { id: 'msg-1', status: EdiOutboxStatus.PROCESSING, processingStartedAt: expect.any(Date) },
      data: expect.objectContaining({
        status: EdiOutboxStatus.SENT,
        externalReference: 'MOCK-123',
      }),
    });
  });

  it('should handle transport failure and apply exponential backoff', async () => {
    const mockMsg = {
      id: 'msg-2',
      messageType: 'CODECO_GATE_OUT',
      idempotencyKey: 'KEY-2',
      requestId: 'REQ-2',
      status: EdiOutboxStatus.PENDING,
      retryCount: 0,
      routingSnapshot: {
        routeId: 'route-1',
        icdId: 'icd-1',
        transport: EdiTransport.MOCK,
        partnerTarget: 'mock://target',
        timeoutMs: 5000,
      },
      payloadSnapshot: {},
    };

    mockPrisma.ediOutboxMessage.findMany.mockResolvedValue([mockMsg]);
    mockPrisma.ediOutboxMessage.updateMany.mockResolvedValue({ count: 1 });
    mockMockTransport.deliver.mockRejectedValue(new Error('Connection timeout'));

    const result = await service.dispatchPendingBatch(10);

    expect(result.processed).toBe(1);
    expect(result.sent).toBe(0);
    expect(result.failed).toBe(1);
    expect(mockPrisma.ediOutboxMessage.updateMany).toHaveBeenCalledWith({
      where: { id: 'msg-2', status: EdiOutboxStatus.PROCESSING, processingStartedAt: expect.any(Date) },
      data: expect.objectContaining({
        status: EdiOutboxStatus.FAILED,
        retryCount: 1,
        lastError: 'Connection timeout',
      }),
    });
  });

  it('should transition to DEAD status when maxRetries exceeded', async () => {
    const mockMsg = {
      id: 'msg-3',
      messageType: 'CODECO_GATE_IN',
      idempotencyKey: 'KEY-3',
      requestId: 'REQ-3',
      status: EdiOutboxStatus.PENDING,
      retryCount: 2, // Next will be 3 = maxRetries
      routingSnapshot: {
        routeId: 'route-1',
        icdId: 'icd-1',
        transport: EdiTransport.MOCK,
        partnerTarget: 'mock://target',
        timeoutMs: 5000,
      },
      payloadSnapshot: {},
    };

    mockPrisma.ediOutboxMessage.findMany.mockResolvedValue([mockMsg]);
    mockPrisma.ediOutboxMessage.updateMany.mockResolvedValue({ count: 1 });
    mockMockTransport.deliver.mockRejectedValue(new Error('Persistent 500'));

    const result = await service.dispatchPendingBatch(10);

    expect(result.processed).toBe(1);
    expect(result.sent).toBe(0);
    expect(result.failed).toBe(1);
    expect(mockPrisma.ediOutboxMessage.updateMany).toHaveBeenCalledWith({
      where: { id: 'msg-3', status: EdiOutboxStatus.PROCESSING, processingStartedAt: expect.any(Date) },
      data: expect.objectContaining({
        status: EdiOutboxStatus.DEAD,
        retryCount: 3,
        lastError: 'Persistent 500',
      }),
    });
  });
});
