import { EdiHttpsTransport } from './edi-https.transport';
import { EdiSftpTransport } from './edi-sftp.transport';
import { EdiDeliveryInput } from './edi-transport.interface';

const mockClient = {
  connect: jest.fn(), exists: jest.fn(), put: jest.fn(), rename: jest.fn(), end: jest.fn(),
};
jest.mock('ssh2-sftp-client', () => ({ __esModule: true, default: jest.fn(() => mockClient) }));

function input(timeoutMs: number): EdiDeliveryInput {
  return {
    messageId: 'message-1', messageType: 'CODECO_GATE_IN', idempotencyKey: 'key', requestId: null,
    payload: {}, routing: {
      routeId: 'route', icdId: 'icd', transport: 'SFTP', outboundFormat: 'CODECO_CANONICAL_JSON_V1',
      partnerTarget: 'sftp://user@host/out', credentialRef: 'EDI_TEST_TIMEOUT_SECRET',
      hostKeySha256: null, timeoutMs,
    },
  };
}

describe('EDI bounded delivery lease', () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    process.env.EDI_TEST_TIMEOUT_SECRET = 'test-only';
    mockClient.connect.mockResolvedValue(undefined);
    mockClient.exists.mockResolvedValue(false);
    mockClient.rename.mockResolvedValue(undefined);
    mockClient.put.mockResolvedValue(undefined);
    mockClient.end.mockResolvedValue(undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
    delete process.env.EDI_TEST_TIMEOUT_SECRET;
  });

  it('times out a stalled SFTP upload and never renames it after timeout', async () => {
    let finishUpload!: () => void;
    mockClient.put.mockReturnValue(new Promise<void>(resolve => { finishUpload = resolve; }));
    let outcome: unknown;
    const delivery = new EdiSftpTransport().deliver(input(50)).then(
      result => { outcome = result; }, error => { outcome = error; },
    );
    await jest.advanceTimersByTimeAsync(51);
    try {
      expect(outcome).toBeInstanceOf(Error);
      expect(mockClient.end).toHaveBeenCalled();
    } finally {
      finishUpload();
      await delivery;
    }
    expect(mockClient.rename).not.toHaveBeenCalled();
  });

  it('bounds legacy HTTPS timeouts below stale-worker recovery', async () => {
    let abortRequest!: () => void;
    global.fetch = jest.fn((_url, init) => new Promise<Response>((_resolve, reject) => {
      abortRequest = () => reject(new Error('aborted'));
      init?.signal?.addEventListener('abort', abortRequest);
    })) as typeof fetch;
    let outcome: unknown;
    const delivery = new EdiHttpsTransport().deliver(input(999_999)).then(
      result => { outcome = result; }, error => { outcome = error; },
    );
    await jest.advanceTimersByTimeAsync(120_001);
    try {
      expect(outcome).toBeInstanceOf(Error);
    } finally {
      abortRequest();
      await delivery;
    }
  });

  it('bounds a stalled SFTP disconnect even for a legacy oversized timeout', async () => {
    let finishDisconnect!: () => void;
    mockClient.end.mockReturnValue(new Promise<void>(resolve => { finishDisconnect = resolve; }));
    let outcome: unknown;
    const delivery = new EdiSftpTransport().deliver(input(999_999)).then(
      result => { outcome = result; }, error => { outcome = error; },
    );
    await jest.advanceTimersByTimeAsync(120_001);
    try {
      expect(outcome).toBeInstanceOf(Error);
    } finally {
      finishDisconnect();
      await delivery;
    }
  });

  it.each([false, '-'])('publishes once or reuses the previously published SFTP file (%s)', async existing => {
    mockClient.exists.mockResolvedValue(existing);
    const result = await new EdiSftpTransport().deliver(input(1000));
    expect(result.externalReference).toBe('/out/CODECO_GATE_IN_message-1.json');
    expect(mockClient.put).toHaveBeenCalledTimes(existing ? 0 : 1);
    expect(mockClient.rename).toHaveBeenCalledTimes(existing ? 0 : 1);
    expect(mockClient.end).toHaveBeenCalledTimes(1);
  });
});
