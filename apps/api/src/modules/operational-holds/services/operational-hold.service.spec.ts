// src/modules/operational-holds/services/operational-hold.service.spec.ts
import { ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import { OperationalHoldStatus } from '../../../generated/prisma/client';
import type { ContainerEventService } from '../../containers/services/container-event.service';
import { CHECKPOINT_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { TroubleCaseService } from '../../workflow/services/trouble-case.service';
import type { ReleaseOperationalHoldDto } from '../dto/release-operational-hold.dto';
import { OperationalHoldService } from './operational-hold.service';

const actor = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;
const dto = { releaseReason: 'Đã nộp đủ phí lưu bãi' } as ReleaseOperationalHoldDto;

function setup(options: { remainingActive?: number; status?: OperationalHoldStatus } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    operationalHold: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'hold-1',
        containerVisitId: 'visit-1',
        status: options.status ?? OperationalHoldStatus.ACTIVE,
      }),
      update: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(options.remainingActive ?? 0),
    },
  };
  const prisma = {
    $transaction: jest.fn(async (cb: (client: unknown) => unknown) => cb(tx)),
    operationalHold: { findFirst: jest.fn().mockResolvedValue({ id: 'hold-1' }) },
  };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const troubleCases = {
    resolveInTx: jest.fn().mockResolvedValue(1),
    syncTroubleGate: jest.fn().mockResolvedValue(false),
  };
  const service = new OperationalHoldService(
    prisma as unknown as PrismaService,
    events as unknown as ContainerEventService,
    troubleCases as unknown as TroubleCaseService,
  );
  return { tx, troubleCases, service };
}

describe('OperationalHoldService.release — ContPark Trouble Case', () => {
  it('closes the OPERATIONAL_HOLD cases and syncs the Trouble Gate when the last hold is released', async () => {
    const s = setup({ remainingActive: 0 });

    await s.service.release('hold-1', dto, actor);

    expect(s.tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(s.tx.operationalHold.count).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: OperationalHoldStatus.ACTIVE },
    });
    expect(s.troubleCases.resolveInTx).toHaveBeenCalledWith(
      s.tx,
      { containerVisitId: 'visit-1', codes: [CHECKPOINT_CODES.OPERATIONAL_HOLD] },
      'user-1',
    );
    expect(s.troubleCases.syncTroubleGate).toHaveBeenCalledWith(s.tx, 'visit-1', 'user-1');
    const updateOrder = s.tx.operationalHold.update.mock.invocationCallOrder[0] ?? 0;
    const resolveOrder = s.troubleCases.resolveInTx.mock.invocationCallOrder[0] ?? 0;
    expect(updateOrder).toBeLessThan(resolveOrder);
  });

  it('keeps the cases open while another hold is still active', async () => {
    const s = setup({ remainingActive: 1 });

    await s.service.release('hold-1', dto, actor);

    expect(s.troubleCases.resolveInTx).not.toHaveBeenCalled();
    expect(s.troubleCases.syncTroubleGate).not.toHaveBeenCalled();
  });

  it('does not touch Trouble Cases when the hold was already released', async () => {
    const s = setup({ status: OperationalHoldStatus.RELEASED });

    await expect(s.service.release('hold-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(s.tx.operationalHold.update).not.toHaveBeenCalled();
    expect(s.troubleCases.resolveInTx).not.toHaveBeenCalled();
  });
});
