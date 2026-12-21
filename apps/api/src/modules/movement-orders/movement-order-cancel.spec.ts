import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';

import { ContainerVisitStatus, MovementOrderStatus } from '../../generated/prisma/client';
import { MOVEMENT_ORDER_ERROR_CODES } from './constants/movement-order-error-codes.constants';
import { MovementOrderStatePolicy } from './policies/movement-order-state.policy';
import { MovementOrdersService } from './movement-orders.service';

const ORDER_ID = 'mo-1';
const VISIT_ID = 'visit-1';

function setup(
  status: MovementOrderStatus,
  visitState: ContainerVisitStatus = ContainerVisitStatus.AUTHORIZED,
) {
  const order = { id: ORDER_ID, status, containerVisitId: VISIT_ID };
  const tx = {
    movementOrder: {
      findFirst: jest.fn(async () => order),
      updateMany: jest.fn(async () => ({ count: 1 })),
      findUniqueOrThrow: jest.fn(async () => ({ ...order, status: MovementOrderStatus.CANCELLED })),
    },
  };
  const prisma = { $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)) };
  const transitions = {
    lockForMovementOrder: jest.fn(async () => ({ id: VISIT_ID, state: visitState })),
    revokeMovementAuthorization: jest.fn(async () => undefined),
  };
  const events = { record: jest.fn(async () => undefined) };
  const service = Reflect.construct(MovementOrdersService, [
    prisma,
    new MovementOrderStatePolicy(),
    transitions,
    events,
  ]) as MovementOrdersService;
  return { service, tx, transitions, events };
}

describe('MovementOrdersService.cancel', () => {
  it('thu hồi lệnh AUTHORIZED chưa Gate-in: container trở lại PENDING, lệnh CANCELLED', async () => {
    const { service, tx, transitions, events } = setup(MovementOrderStatus.AUTHORIZED);

    const result = await service.cancel('icd-1', ORDER_ID, 'user-1', { reason: 'Lệnh quá hạn' });

    expect(transitions.lockForMovementOrder).toHaveBeenCalledWith(tx, VISIT_ID, 'icd-1');
    expect(transitions.revokeMovementAuthorization).toHaveBeenCalledWith(tx, {
      visitId: VISIT_ID,
      icdId: 'icd-1',
      movementOrderId: ORDER_ID,
      actorUserId: 'user-1',
    });
    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: ORDER_ID, status: MovementOrderStatus.AUTHORIZED },
      data: { status: MovementOrderStatus.CANCELLED },
    });
    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'MOVEMENT_ORDER_CANCELLED', note: 'Lệnh quá hạn' }),
    );
    expect(result).toEqual(
      expect.objectContaining({ status: MovementOrderStatus.CANCELLED, cancelReason: 'Lệnh quá hạn' }),
    );
  });

  it.each([
    ContainerVisitStatus.IN_YARD,
    ContainerVisitStatus.GATE_PASS_ISSUED,
    ContainerVisitStatus.EXITED,
  ])('từ chối hủy lệnh AUTHORIZED khi container đã Gate-in (visit %s)', async (visitState) => {
    const { service, tx, transitions } = setup(MovementOrderStatus.AUTHORIZED, visitState);

    await expect(service.cancel('icd-1', ORDER_ID, 'user-1', {})).rejects.toMatchObject({
      response: { code: MOVEMENT_ORDER_ERROR_CODES.ALREADY_GATED_IN },
    });
    expect(transitions.revokeMovementAuthorization).not.toHaveBeenCalled();
    expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
  });

  it.each([ContainerVisitStatus.CANCELLED, ContainerVisitStatus.PENDING])(
    'hủy được lệnh AUTHORIZED khi container chưa Gate-in và visit không còn AUTHORIZED (visit %s)',
    async (visitState) => {
      // Ví dụ: visit đã bị hủy trước (cancelVisit) — lệnh còn treo AUTHORIZED phải dọn được,
      // và không có gì để thu hồi trên visit.
      const { service, tx, transitions, events } = setup(MovementOrderStatus.AUTHORIZED, visitState);

      const result = await service.cancel('icd-1', ORDER_ID, 'user-1', {});

      expect(transitions.revokeMovementAuthorization).not.toHaveBeenCalled();
      expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
        where: { id: ORDER_ID, status: MovementOrderStatus.AUTHORIZED },
        data: { status: MovementOrderStatus.CANCELLED },
      });
      expect(events.record).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ eventType: 'MOVEMENT_ORDER_CANCELLED' }),
      );
      expect(result).toEqual(expect.objectContaining({ status: MovementOrderStatus.CANCELLED }));
    },
  );

  it('hủy lệnh DRAFT không đổi trạng thái container', async () => {
    const { service, tx, transitions } = setup(MovementOrderStatus.DRAFT, ContainerVisitStatus.PENDING);

    await service.cancel('icd-1', ORDER_ID, 'user-1', {});

    expect(transitions.revokeMovementAuthorization).not.toHaveBeenCalled();
    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: ORDER_ID, status: MovementOrderStatus.DRAFT },
      data: { status: MovementOrderStatus.CANCELLED },
    });
  });

  it('báo xung đột khi lệnh đổi trạng thái giữa chừng (ví dụ vừa được duyệt)', async () => {
    const { service, tx } = setup(MovementOrderStatus.DRAFT, ContainerVisitStatus.PENDING);
    tx.movementOrder.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.cancel('icd-1', ORDER_ID, 'user-1', {})).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it.each([MovementOrderStatus.CANCELLED, MovementOrderStatus.EXPIRED])(
    'không cho hủy lệnh %s',
    async (status) => {
      const { service, tx } = setup(status);

      await expect(service.cancel('icd-1', ORDER_ID, 'user-1', {})).rejects.toMatchObject({
        response: { code: MOVEMENT_ORDER_ERROR_CODES.NOT_CANCELLABLE },
      });
      expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
    },
  );
});
