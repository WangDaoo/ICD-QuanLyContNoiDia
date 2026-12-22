import { BadRequestException } from '@nestjs/common';
import { TruckVisitStatus } from '../../generated/prisma/client';
import { TruckVisitService } from './truck-visit.service';
import { TruckVisitStatePolicy } from './policies/truck-visit-state.policy';

function sqlText(query: unknown): string {
  const q = query as { sql?: string; strings?: readonly string[] };
  return q.sql ?? (q.strings ?? []).join('?');
}

// `lockedStatus` là trạng thái mới nhất mà câu SELECT ... FOR UPDATE thấy;
// `snapshotStatus` là trạng thái cũ mà một lần đọc thường (snapshot) có thể trả về.
function fixture(lockedStatus: TruckVisitStatus, snapshotStatus: TruckVisitStatus = lockedStatus) {
  const tx = {
    $queryRaw: jest.fn(async (query: unknown) =>
      sqlText(query).includes('truck_visit') ? [{ id: 'truck-1', status: lockedStatus }] : [],
    ),
    truckVisit: {
      findFirst: jest.fn(async () => ({
        id: 'truck-1',
        icdId: 'icd-1',
        status: snapshotStatus,
        containers: [{ containerVisitId: 'visit-1' }],
      })),
      update: jest.fn(async () => ({ id: 'truck-1', status: TruckVisitStatus.CANCELLED })),
    },
  };
  const prisma = { $transaction: jest.fn(async (action: (t: typeof tx) => unknown) => action(tx)) };
  const events = { record: jest.fn() };
  const service = Reflect.construct(TruckVisitService, [
    prisma,
    new TruckVisitStatePolicy(),
    events,
    { triggerGateInWorkQueueNotification: jest.fn() },
  ]) as TruckVisitService;
  return { tx, events, service };
}

describe('TruckVisitService.cancel — khóa chuyến xe trước khi kiểm tra trạng thái', () => {
  it('khóa dòng truck_visit FOR UPDATE trước khi đọc chuyến xe', async () => {
    const f = fixture(TruckVisitStatus.ARRIVED);
    await f.service.cancel('icd-1', 'truck-1', 'actor-1', {});

    const lockCall = f.tx.$queryRaw.mock.calls.find(([q]) => /truck_visit[\s\S]*FOR UPDATE/i.test(sqlText(q)));
    expect(lockCall).toBeDefined();
    const [lockOrder = 0] = f.tx.$queryRaw.mock.invocationCallOrder;
    const [readOrder = 0] = f.tx.truckVisit.findFirst.mock.invocationCallOrder;
    expect(lockOrder).toBeLessThan(readOrder);
    expect(f.tx.truckVisit.update).toHaveBeenCalledTimes(1);
  });

  it('không ghi đè chuyến xe vừa được Gate-in hoàn tất dù bản đọc cũ vẫn là ARRIVED', async () => {
    const f = fixture(TruckVisitStatus.COMPLETED, TruckVisitStatus.ARRIVED);

    await expect(f.service.cancel('icd-1', 'truck-1', 'actor-1', {})).rejects.toBeInstanceOf(BadRequestException);
    expect(f.tx.truckVisit.update).not.toHaveBeenCalled();
    expect(f.events.record).not.toHaveBeenCalled();
  });
});
