import { EdiCodecoSnapshotService } from './edi-codeco-snapshot.service';

describe('CODECO vehicle at the gate', () => {
  it.each([
    ['CODECO_GATE_IN', 'IN-123'],
    ['CODECO_GATE_OUT', 'OUT-456'],
  ] as const)('%s uses the vehicle from its own event', async (type, plate) => {
    const db = {
      containerVisit: {
        findUnique: jest.fn().mockResolvedValue({
          container: {},
          houseBl: { masterBl: { shippingLine: { id: 'line' } } },
          reception: { truckVisit: { vehiclePlate: 'IN-123' } },
          gatePasses: [{ vehiclePlate: 'OUT-456' }],
          locationLogs: [],
        }),
      },
      ediRoute: { findUnique: jest.fn().mockResolvedValue({ enabled: true }) },
    };
    const service = new EdiCodecoSnapshotService(db as never, { getRequestId: jest.fn() } as never);
    const snapshot = await service.buildSnapshot('visit', type);
    expect(snapshot?.payloadSnapshot.gate.vehiclePlate).toBe(plate);
  });
});
