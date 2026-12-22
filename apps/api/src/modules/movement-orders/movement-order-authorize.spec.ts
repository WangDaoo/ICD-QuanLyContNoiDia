import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';

import { MovementOrderStatus, Prisma } from '../../generated/prisma/client';
import { MOVEMENT_ORDER_ERROR_CODES } from './constants/movement-order-error-codes.constants';
import { MovementOrderStatePolicy } from './policies/movement-order-state.policy';
import { MovementOrdersService } from './movement-orders.service';

const ORDER_ID = 'mo-1';
const VISIT_ID = 'visit-1';
const FUTURE = new Date(Date.now() + 24 * 60 * 60 * 1000);

/**
 * `current` is the order row as committed in the database. `whileWaitingForLock`
 * runs inside the visit lock mock: it models another command that committed while
 * this one was waiting for the container visit lock.
 */
function setup(whileWaitingForLock: (row: { status: MovementOrderStatus; expiresAt: Date | null }) => void = () => {}) {
  const current = { status: MovementOrderStatus.DRAFT as MovementOrderStatus, expiresAt: FUTURE as Date | null };
  const row = () => ({ id: ORDER_ID, containerVisitId: VISIT_ID, ...current });
  const tx = {
    movementOrder: {
      findFirst: jest.fn(async () => row()),
      findUnique: jest.fn(async () => row()),
      findUniqueOrThrow: jest.fn(async () => row()),
      update: jest.fn(async () => row()),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
  };
  const prisma = {
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown, _options?: unknown) => fn(tx)),
  };
  const calls: string[] = [];
  const transitions = {
    lockForMovementOrder: jest.fn(async () => {
      calls.push('lock');
      whileWaitingForLock(current);
      return { id: VISIT_ID, state: 'PENDING' };
    }),
    authorizeByMovementOrder: jest.fn(async () => {
      calls.push('authorize-visit');
    }),
  };
  const events = { record: jest.fn(async () => undefined) };
  const service = Reflect.construct(MovementOrdersService, [
    prisma,
    new MovementOrderStatePolicy(),
    transitions,
    events,
  ]) as MovementOrdersService;
  return { service, prisma, tx, transitions, events, current, calls };
}

describe('MovementOrdersService.authorize', () => {
  it('duyệt lệnh DRAFT còn hạn: khóa lượt container, chuyển container sang AUTHORIZED rồi ghi lệnh', async () => {
    const { service, tx, transitions, calls } = setup();

    await service.authorize('icd-1', ORDER_ID, 'user-1', {});

    expect(transitions.lockForMovementOrder).toHaveBeenCalledWith(tx, VISIT_ID, 'icd-1');
    expect(transitions.authorizeByMovementOrder).toHaveBeenCalledWith(tx, {
      visitId: VISIT_ID,
      icdId: 'icd-1',
      movementOrderId: ORDER_ID,
      actorUserId: 'user-1',
    });
    expect(calls).toEqual(['lock', 'authorize-visit']);
  });

  it('chỉ ghi AUTHORIZED khi lệnh vẫn còn DRAFT ngay tại câu lệnh ghi', async () => {
    const { service, tx } = setup();
    const expiresAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

    await service.authorize('icd-1', ORDER_ID, 'user-1', { expiresAt });

    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: ORDER_ID, status: MovementOrderStatus.DRAFT },
      data: expect.objectContaining({
        status: MovementOrderStatus.AUTHORIZED,
        authorizedById: 'user-1',
        authorizedAt: expect.any(Date),
        expiresAt,
      }),
    });
    expect(tx.movementOrder.update).not.toHaveBeenCalled();
  });

  it('báo xung đột khi lệnh không còn DRAFT lúc ghi', async () => {
    const { service, tx } = setup();
    tx.movementOrder.updateMany.mockResolvedValueOnce({ count: 0 });

    const result = service.authorize('icd-1', ORDER_ID, 'user-1', {});

    await expect(result).rejects.toBeInstanceOf(ConflictException);
    await expect(result).rejects.toMatchObject({
      response: { code: MOVEMENT_ORDER_ERROR_CODES.STATE_CHANGED },
    });
  });

  it('từ chối duyệt lệnh vừa bị hủy trong lúc chờ khóa lượt container', async () => {
    const { service, tx, transitions } = setup((row) => {
      row.status = MovementOrderStatus.CANCELLED;
    });

    await expect(service.authorize('icd-1', ORDER_ID, 'user-1', {})).rejects.toMatchObject({
      response: { code: MOVEMENT_ORDER_ERROR_CODES.NOT_DRAFT },
    });
    expect(transitions.authorizeByMovementOrder).not.toHaveBeenCalled();
    expect(tx.movementOrder.update).not.toHaveBeenCalled();
    expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
  });

  it('dùng thời hạn lệnh mới nhất đọc sau khi khóa', async () => {
    const latest = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const { service, tx } = setup((row) => {
      row.expiresAt = latest;
    });

    await service.authorize('icd-1', ORDER_ID, 'user-1', {});

    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ expiresAt: latest }) }),
    );
  });

  it('đọc dữ liệu đã commit mới nhất sau khi khóa (READ COMMITTED)', async () => {
    const { service, prisma } = setup();

    await service.authorize('icd-1', ORDER_ID, 'user-1', {});

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  });
});

describe('MovementOrdersService.update', () => {
  it('chỉ đổi thời hạn khi lệnh vẫn còn DRAFT ngay tại câu lệnh ghi', async () => {
    const { service, tx, transitions } = setup();
    const expiresAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

    await service.update('icd-1', ORDER_ID, 'user-1', { expiresAt });

    expect(transitions.lockForMovementOrder).toHaveBeenCalledWith(tx, VISIT_ID, 'icd-1');
    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: ORDER_ID, status: MovementOrderStatus.DRAFT },
      data: { expiresAt },
    });
    expect(tx.movementOrder.update).not.toHaveBeenCalled();
  });

  it('từ chối sửa lệnh vừa được duyệt trong lúc chờ khóa lượt container', async () => {
    const { service, tx, events } = setup((row) => {
      row.status = MovementOrderStatus.AUTHORIZED;
    });

    await expect(
      service.update('icd-1', ORDER_ID, 'user-1', { expiresAt: FUTURE }),
    ).rejects.toMatchObject({ response: { code: MOVEMENT_ORDER_ERROR_CODES.NOT_DRAFT } });
    expect(tx.movementOrder.update).not.toHaveBeenCalled();
    expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('báo xung đột khi lệnh không còn DRAFT lúc ghi', async () => {
    const { service, tx, events } = setup();
    tx.movementOrder.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.update('icd-1', ORDER_ID, 'user-1', { expiresAt: FUTURE }),
    ).rejects.toMatchObject({ response: { code: MOVEMENT_ORDER_ERROR_CODES.STATE_CHANGED } });
    expect(events.record).not.toHaveBeenCalled();
  });

  it('lưu lệnh DRAFT mà không đổi gì vẫn thành công, không báo xung đột giả', async () => {
    const { service, tx, events } = setup();
    // Prisma reports count 0 for updateMany with nothing to set, even though the row matched.
    tx.movementOrder.updateMany.mockImplementation(async (args?: { data?: object }) => ({
      count: Object.keys(args?.data ?? {}).length > 0 ? 1 : 0,
    }));

    const saved = await service.update('icd-1', ORDER_ID, 'user-1', {});

    expect(saved).toMatchObject({ id: ORDER_ID, status: MovementOrderStatus.DRAFT });
    expect(events.record).toHaveBeenCalledTimes(1);
  });

  it('đọc dữ liệu đã commit mới nhất sau khi khóa (READ COMMITTED)', async () => {
    const { service, prisma } = setup();

    await service.update('icd-1', ORDER_ID, 'user-1', { expiresAt: FUTURE });

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  });
});
