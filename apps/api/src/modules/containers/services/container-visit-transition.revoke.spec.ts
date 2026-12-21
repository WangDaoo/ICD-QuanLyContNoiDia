import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';

import { ContainerVisitStatus } from '../../../generated/prisma/client';
import { CONTAINER_EVENT_TYPES } from '../constants/container-event-types.constants';
import { ContainerStatePolicy } from '../policies/container-state.policy';
import { ContainerVisitTransitionService } from './container-visit-transition.service';

const INPUT = {
  visitId: 'visit-1',
  icdId: 'icd-1',
  movementOrderId: 'mo-1',
  actorUserId: 'user-1',
};

function setup(count = 1) {
  const tx = { containerVisit: { updateMany: jest.fn(async () => ({ count })) } };
  const events = { record: jest.fn(async () => undefined) };
  const service = new ContainerVisitTransitionService(new ContainerStatePolicy(), events as any);
  return { service, tx, events };
}

describe('ContainerVisitTransitionService.revokeMovementAuthorization', () => {
  it('đưa container AUTHORIZED chưa Gate-in về PENDING và ghi sự kiện', async () => {
    const { service, tx, events } = setup();

    await service.revokeMovementAuthorization(tx as any, INPUT);

    expect(tx.containerVisit.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'visit-1',
        icdId: 'icd-1',
        state: ContainerVisitStatus.AUTHORIZED,
        gateInAt: null,
      },
      data: { state: ContainerVisitStatus.PENDING },
    });
    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        containerVisitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.MOVEMENT_AUTHORIZATION_REVOKED,
        fromState: ContainerVisitStatus.AUTHORIZED,
        toState: ContainerVisitStatus.PENDING,
        referenceType: 'movement_order',
        referenceId: 'mo-1',
      }),
    );
  });

  it('báo xung đột khi container đã đổi trạng thái (đã Gate-in)', async () => {
    const { service, tx, events } = setup(0);

    await expect(service.revokeMovementAuthorization(tx as any, INPUT)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(events.record).not.toHaveBeenCalled();
  });
});
