import { YardMovementService } from './yard-movement.service';
import { YardMovementPolicy } from '../policies/yard-movement.policy';
import { YardAssignmentPolicy } from '../policies/yard-assignment.policy';
import { YardFootprintService } from './yard-footprint.service';
import type { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { YardLocationService } from './yard-location.service';
import type { ContainerEventService } from '../../containers/services/container-event.service';

const actor = { id: 'actor', icdId: 'icd' } as AuthenticatedUser;
function fixture() {
  const order: string[] = [];
  const movement = {
    id: 'movement',
    containerVisitId: 'visit',
    fromSlotId: 'z-source',
    toSlotId: 'a-target',
    status: 'IN_PROGRESS',
    containerVisit: {
      state: 'IN_YARD',
      container: { type: 'DRY' },
      grossWeight: 24000,
      reception: { actualWeight: 26000 },
    },
    toSlot: {
      id: 'a-target',
      slotCode: 'A-1',
      operational: true,
      supportedContainerType: null as string | null,
      reeferPower: true,
      maxWeight: 30000,
      yardBlock: { operational: true },
      locationLogs: [],
    },
    fromSlot: {},
  };
  const tx = {
    $queryRaw: jest.fn(async (sql) => {
      order.push('lock:' + sql.values[0]);
      return [];
    }),
    yardMovement: {
      findFirst: jest.fn(async () => {
        order.push('read');
        return movement;
      }),
      create: jest.fn(),
      update: jest.fn(async () => movement),
    },
    containerVisit: { findFirst: jest.fn() },
    yardSlot: { findFirst: jest.fn() },
    containerLocationLog: {
      findFirst: jest.fn(async () => ({ yardSlotId: 'z-source' })),
      updateMany: jest.fn(),
      create: jest.fn(async () => ({ id: 'location' })),
    },
  };
  const prisma = { ...tx, $transaction: jest.fn(async (fn) => fn(tx)) };
  const events = { record: jest.fn() };
  const footprintService = new YardFootprintService(prisma as unknown as PrismaService);
  // Mặc định snapshot rỗng: không ô nào bị chiếm/che → 7 test cũ giữ nguyên kết quả.
  const loadSnapshot = jest
    .spyOn(footprintService, 'loadSnapshot')
    .mockResolvedValue({ slots: [], placements: [] });
  const service = new YardMovementService(
    prisma as unknown as PrismaService,
    new YardMovementPolicy(new YardAssignmentPolicy()),
    { formatSlotCode: () => 'A-1' } as unknown as YardLocationService,
    events as unknown as ContainerEventService,
    footprintService,
  );
  return { service, tx, prisma, order, movement, events, loadSnapshot };
}
describe('Yard movement serialization', () => {
  it.each([
    {
      name: 'container type',
      change: (f: ReturnType<typeof fixture>) => {
        f.movement.toSlot.supportedContainerType = 'REEFER';
      },
    },
    {
      name: 'reefer power',
      change: (f: ReturnType<typeof fixture>) => {
        f.movement.containerVisit.container.type = 'REEFER';
        f.movement.toSlot.reeferPower = false;
      },
    },
    {
      name: 'actual weight limit',
      change: (f: ReturnType<typeof fixture>) => {
        f.movement.toSlot.maxWeight = 25000;
      },
    },
  ])('rechecks $name after locking the destination before completing', async ({ change }) => {
    const f = fixture();
    f.tx.$queryRaw.mockImplementation(async (sql) => {
      if (sql.values[0] === 'a-target') change(f);
      return [];
    });
    await expect(f.service.completeMovement('movement', actor)).rejects.toThrow();
    expect(f.tx.containerLocationLog.updateMany).not.toHaveBeenCalled();
    expect(f.tx.containerLocationLog.create).not.toHaveBeenCalled();
    expect(f.tx.yardMovement.update).not.toHaveBeenCalled();
  });
  it('locks visit then sorted slots and rereads before completing', async () => {
    const f = fixture();
    await f.service.completeMovement('movement', actor);
    expect(f.order.slice(0, 5)).toEqual([
      'read',
      'lock:visit',
      'lock:a-target',
      'lock:z-source',
      'read',
    ]);
    expect(f.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'ReadCommitted',
    });
    expect(f.tx.containerLocationLog.create).toHaveBeenCalledTimes(1);
  });
  it('runs requestMovement in a ReadCommitted transaction', async () => {
    const f = fixture();
    // The visit is not found (default mock returns undefined), so the transaction rejects early.
    // We only need to verify $transaction was opened with the correct isolation option.
    await expect(
      f.service.requestMovement('visit', { toSlotId: 'target' }, actor),
    ).rejects.toThrow();
    expect(f.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'ReadCommitted',
    });
  });
  it('rejects a target occupied while waiting for its lock without ending the source location', async () => {
    const f = fixture();
    f.tx.$queryRaw.mockImplementation(async (sql) => {
      if (sql.values[0] === 'a-target')
        (f.movement.toSlot.locationLogs as unknown[]).push({ id: 'competing' });
      return [];
    });
    await expect(f.service.completeMovement('movement', actor)).rejects.toThrow();
    expect(f.tx.containerLocationLog.updateMany).not.toHaveBeenCalled();
    expect(f.tx.containerLocationLog.create).not.toHaveBeenCalled();
  });
  it('rejects a source changed since the movement request', async () => {
    const f = fixture();
    f.tx.containerLocationLog.findFirst.mockResolvedValue({ yardSlotId: 'changed' });
    await expect(f.service.completeMovement('movement', actor)).rejects.toThrow();
    expect(f.tx.containerLocationLog.create).not.toHaveBeenCalled();
  });
  it('checks active movement after the visit lock before creating another request', async () => {
    const f = fixture();
    f.tx.containerVisit.findFirst.mockImplementation(async () => {
      expect(f.tx.$queryRaw).toHaveBeenCalled();
      return {
        id: 'visit',
        state: 'IN_YARD',
        container: { type: 'DRY_20' },
        locationLogs: [{ yardSlotId: 'source' }],
        yardMovements: [{ id: 'existing' }],
      };
    });
    f.tx.yardSlot.findFirst.mockResolvedValue({
      id: 'target',
      operational: true,
      yardBlock: { operational: true },
      locationLogs: [],
    });
    await expect(
      f.service.requestMovement('visit', { toSlotId: 'target' }, actor),
    ).rejects.toThrow();
    expect(f.tx.yardMovement.create).not.toHaveBeenCalled();
  });
  it('does not let a cancellation overwrite a completion observed after the visit lock', async () => {
    const f = fixture();
    f.tx.$queryRaw.mockImplementation(async () => {
      f.movement.status = 'COMPLETED';
      return [];
    });
    await expect(
      f.service.cancelMovement('movement', { reason: 'cancel' }, actor),
    ).rejects.toThrow();
    expect(f.tx.yardMovement.update).not.toHaveBeenCalled();
  });

  it('rejects a movement request to a slot covered by a neighbouring 40ft container', async () => {
    const f = fixture();
    f.tx.containerVisit.findFirst.mockResolvedValue({
      id: 'visit',
      state: 'IN_YARD',
      grossWeight: 20000,
      reception: null,
      container: { type: 'DRY_20', size: 'SIZE_20' },
      locationLogs: [{ yardSlotId: 'z-source' }],
      yardMovements: [],
    });
    const target = {
      id: 'a-target', yardBlockId: 'blk', rowNo: '01', bayNo: '02', tierNo: '1',
      slotCode: 'A-01-02-1', operational: true, supportedContainerType: null,
    };
    f.tx.yardSlot.findFirst.mockResolvedValue({
      ...target, reeferPower: false, maxWeight: null, yardBlock: { operational: true }, locationLogs: [],
    });
    f.loadSnapshot.mockResolvedValue({
      slots: [{ ...target, id: 'm-anchor', bayNo: '01', slotCode: 'A-01-01-1' }, target],
      placements: [
        { containerVisitId: 'other', containerNumber: 'MSCU7654321', containerSize: 'SIZE_40', yardSlotId: 'm-anchor' },
      ],
    });

    await expect(
      f.service.requestMovement('visit', { toSlotId: 'a-target', reason: 'test' } as never, actor),
    ).rejects.toMatchObject({ response: { code: 'YARD_SLOT_COVERED' } });
    expect(f.tx.yardMovement.create).not.toHaveBeenCalled();
  });

  it('locks the partner bay of a 40ft container together with source and target in id order', async () => {
    const f = fixture();
    Object.assign(f.movement.containerVisit.container, { size: 'SIZE_40' });
    Object.assign(f.movement.toSlot, { yardBlockId: 'blk', rowNo: '01', bayNo: '01', tierNo: '1' });
    const target = {
      id: 'a-target', yardBlockId: 'blk', rowNo: '01', bayNo: '01', tierNo: '1',
      slotCode: 'A-1', operational: true, supportedContainerType: null,
    };
    f.loadSnapshot.mockResolvedValue({
      slots: [target, { ...target, id: 'b-partner', bayNo: '02', slotCode: 'A-2' }],
      placements: [],
    });

    await f.service.completeMovement('movement', actor);

    expect(f.order.slice(0, 6)).toEqual([
      'read',
      'lock:visit',
      'lock:a-target',
      'lock:b-partner',
      'lock:z-source',
      'read',
    ]);
    expect(f.tx.containerLocationLog.create).toHaveBeenCalledTimes(1);
  });

  it('locks previous bay + 40ft partner bay and source in ascending id order', async () => {
    const f = fixture();
    Object.assign(f.movement.containerVisit.container, { size: 'SIZE_40' });
    Object.assign(f.movement, { toSlotId: 'c-target' });
    Object.assign(f.movement.toSlot, { id: 'c-target', yardBlockId: 'blk', rowNo: '01', bayNo: '02', tierNo: '1' });
    const target = {
      id: 'c-target', yardBlockId: 'blk', rowNo: '01', bayNo: '02', tierNo: '1',
      slotCode: 'A-2', operational: true, supportedContainerType: null,
    };
    f.loadSnapshot.mockResolvedValue({
      slots: [
        { ...target, id: 'b-prev', bayNo: '01', slotCode: 'A-1' },
        target,
        { ...target, id: 'd-partner', bayNo: '03', slotCode: 'A-3' },
      ],
      placements: [],
    });

    await f.service.completeMovement('movement', actor);

    // b-prev < c-target < d-partner < z-source (ascending id order)
    expect(f.order.slice(0, 7)).toEqual([
      'read',
      'lock:visit',
      'lock:b-prev',
      'lock:c-target',
      'lock:d-partner',
      'lock:z-source',
      'read',
    ]);
    expect(f.tx.containerLocationLog.create).toHaveBeenCalledTimes(1);
  });

  it('rejects completing onto a slot that a 40ft container started covering after the request', async () => {
    const f = fixture();
    Object.assign(f.movement.toSlot, { yardBlockId: 'blk', rowNo: '01', bayNo: '02', tierNo: '1' });
    const target = {
      id: 'a-target', yardBlockId: 'blk', rowNo: '01', bayNo: '02', tierNo: '1',
      slotCode: 'A-1', operational: true, supportedContainerType: null,
    };
    f.loadSnapshot.mockResolvedValue({
      slots: [{ ...target, id: 'm-anchor', bayNo: '01', slotCode: 'A-0' }, target],
      placements: [
        { containerVisitId: 'other', containerNumber: 'MSCU7654321', containerSize: 'SIZE_40', yardSlotId: 'm-anchor' },
      ],
    });

    await expect(f.service.completeMovement('movement', actor)).rejects.toMatchObject({
      response: { code: 'YARD_SLOT_COVERED' },
    });
    expect(f.tx.containerLocationLog.updateMany).not.toHaveBeenCalled();
    expect(f.tx.containerLocationLog.create).not.toHaveBeenCalled();
  });
});
