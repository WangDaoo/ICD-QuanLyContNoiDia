import { Test } from '@nestjs/testing';
import { GatePassStatus, WorkInstructionType } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../../containers/services/container-visit-transition.service';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { GatePassService } from './gate-pass.service';

describe('GatePassService – work instructions', () => {
  const actor = { id: 'user-1', icdId: 'site-1' } as never;

  const tx = {
    $queryRaw: jest.fn(),
    gatePass: { findFirst: jest.fn(), update: jest.fn() },
  };
  const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  const transition = { restoreInYardAfterGatePassClosed: jest.fn() };
  const events = { record: jest.fn() };
  const workInstructions = { cancelOpenInstructions: jest.fn(), openSystemInstruction: jest.fn() };

  let service: GatePassService;

  beforeEach(async () => {
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: 'gp-1' }]);
    tx.gatePass.findFirst.mockResolvedValue({
      id: 'gp-1',
      code: 'GP-0001',
      containerVisitId: 'visit-1',
      status: GatePassStatus.ACTIVE,
    });
    tx.gatePass.update.mockResolvedValue({ id: 'gp-1', status: GatePassStatus.CANCELLED });
    transition.restoreInYardAfterGatePassClosed.mockResolvedValue(undefined);
    events.record.mockResolvedValue(undefined);
    workInstructions.cancelOpenInstructions.mockResolvedValue(1);

    const moduleRef = await Test.createTestingModule({
      providers: [
        GatePassService,
        { provide: PrismaService, useValue: prisma },
        { provide: ContainerVisitTransitionService, useValue: transition },
        { provide: ContainerEventService, useValue: events },
        { provide: WorkInstructionService, useValue: workInstructions },
      ],
    })
      .useMocker(() => ({}))
      .compile();

    service = moduleRef.get(GatePassService);
    jest.spyOn(service, 'findById').mockResolvedValue({ id: 'gp-1' } as never);
  });

  it('cancels the outbound MOVE instruction inside the cancel transaction', async () => {
    await service.cancel('gp-1', { cancelReason: 'Khách đổi lịch lấy hàng' } as never, actor);

    expect(workInstructions.cancelOpenInstructions).toHaveBeenCalledWith(
      tx,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );
    expect(transition.restoreInYardAfterGatePassClosed).toHaveBeenCalled();
  });

  it('does not touch work instructions when the gate pass is not ACTIVE', async () => {
    tx.gatePass.findFirst.mockResolvedValue({
      id: 'gp-1',
      code: 'GP-0001',
      containerVisitId: 'visit-1',
      status: GatePassStatus.USED,
    });

    await expect(
      service.cancel('gp-1', { cancelReason: 'Khách đổi lịch lấy hàng' } as never, actor),
    ).rejects.toMatchObject({ response: { code: 'GATE_PASS_INVALID_STATE' } });
    expect(workInstructions.cancelOpenInstructions).not.toHaveBeenCalled();
  });
});
