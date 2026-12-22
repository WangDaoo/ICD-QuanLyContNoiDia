import { BadRequestException, ConflictException } from '@nestjs/common';

import { ContainerVisitStatus, MovementOrderStatus } from '../../generated/prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import { CONTAINER_ERROR_CODES } from './constants/container-error-codes.constants';
import { ContainersService } from './containers.service';

const VISIT_ID = 'visit-1';
const ICD_ID = 'icd-1';
const ACTOR_ID = 'user-1';
const ACTIVE_ORDER_STATUSES = [MovementOrderStatus.DRAFT, MovementOrderStatus.AUTHORIZED];

function setup(
  visitState: ContainerVisitStatus,
  activeOrders: { id: string; status: MovementOrderStatus }[] = [],
) {
  const visit = { id: VISIT_ID, icdId: ICD_ID, state: visitState };
  const tx = {
    $queryRaw: jest.fn(async () => [{ id: VISIT_ID }]),
    containerVisit: {
      findFirst: jest.fn(async () => visit),
      update: jest.fn(async () => ({ ...visit, state: ContainerVisitStatus.CANCELLED })),
    },
    containerEvent: { create: jest.fn(async () => ({})) },
    movementOrder: {
      findMany: jest.fn(async () => activeOrders),
      updateMany: jest.fn(async () => ({ count: activeOrders.length })),
    },
  };
  const prisma = {
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const service = new ContainersService(prisma as unknown as PrismaService);
  return { service, tx };
}

describe('ContainersService.cancelVisit — hủy kèm Movement Order còn hiệu lực', () => {
  it('hủy visit AUTHORIZED thì hủy luôn Movement Order AUTHORIZED của nó', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [
      { id: 'mo-1', status: MovementOrderStatus.AUTHORIZED },
    ]);

    const result = await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy lô hàng' });

    expect(tx.movementOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: VISIT_ID, status: { in: ACTIVE_ORDER_STATUSES } },
      }),
    );
    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['mo-1'] }, status: { in: ACTIVE_ORDER_STATUSES } },
      data: { status: MovementOrderStatus.CANCELLED },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        visitId: VISIT_ID,
        eventType: 'MOVEMENT_ORDER_CANCELLED',
        actorId: ACTOR_ID,
        metadata: { referenceType: 'movement_order', referenceId: 'mo-1' },
        note: 'Hủy theo Container Visit: Khách hủy lô hàng',
      }),
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        visitId: VISIT_ID,
        eventType: 'VISIT_CANCELLED',
        fromState: ContainerVisitStatus.AUTHORIZED,
        toState: ContainerVisitStatus.CANCELLED,
        metadata: { cancelledMovementOrderIds: ['mo-1'] },
        note: 'Khách hủy lô hàng',
      }),
    });
    expect(result).toEqual(expect.objectContaining({ state: ContainerVisitStatus.CANCELLED }));
  });

  it('hủy visit PENDING thì hủy luôn Movement Order DRAFT của nó', async () => {
    const { service, tx } = setup(ContainerVisitStatus.PENDING, [
      { id: 'mo-2', status: MovementOrderStatus.DRAFT },
    ]);

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Nhập sai' });

    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['mo-2'] }, status: { in: ACTIVE_ORDER_STATUSES } },
      data: { status: MovementOrderStatus.CANCELLED },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'MOVEMENT_ORDER_CANCELLED',
        metadata: { referenceType: 'movement_order', referenceId: 'mo-2' },
      }),
    });
  });

  it('không có lệnh còn hiệu lực thì chỉ hủy visit', async () => {
    const { service, tx } = setup(ContainerVisitStatus.PENDING);

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Nhập sai' });

    expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
    expect(tx.containerEvent.create).toHaveBeenCalledTimes(1);
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ eventType: 'VISIT_CANCELLED' }),
    });
    expect(tx.containerVisit.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: VISIT_ID }, data: { state: 'CANCELLED' } }),
    );
  });

  it('báo xung đột và không hủy visit nếu lệnh vừa đổi trạng thái giữa chừng', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [
      { id: 'mo-1', status: MovementOrderStatus.AUTHORIZED },
    ]);
    tx.movementOrder.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy lô hàng' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.containerVisit.update).not.toHaveBeenCalled();
    expect(tx.containerEvent.create).not.toHaveBeenCalled();
  });

  it('visit đã Gate-in thì không hủy được và không đụng tới lệnh', async () => {
    const { service, tx } = setup(ContainerVisitStatus.IN_YARD);

    await expect(
      service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Thử hủy' }),
    ).rejects.toMatchObject({ response: { code: CONTAINER_ERROR_CODES.CANCEL_NOT_ALLOWED } });
    await expect(
      service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Thử hủy' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.movementOrder.findMany).not.toHaveBeenCalled();
    expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
  });
});
