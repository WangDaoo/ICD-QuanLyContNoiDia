import { ContainerConditionCode, WorkInstructionType } from '../../../generated/prisma/client';
import { GateInAutomationService } from './gate-in-automation.service';

describe('GateInAutomationService', () => {
  const tx = { marker: 'tx' };
  let workInstructions: { openSystemInstruction: jest.Mock };
  let repairEstimates: { createDraftInTx: jest.Mock };
  let service: GateInAutomationService;

  const baseInput = {
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    eirRecordId: 'eir-1',
    conditionNotes: null,
    actorId: 'user-1',
  };

  beforeEach(() => {
    workInstructions = { openSystemInstruction: jest.fn().mockResolvedValue({ id: 'wi-1' }) };
    repairEstimates = { createDraftInTx: jest.fn().mockResolvedValue({ id: 'est-draft' }) };
    service = new GateInAutomationService(workInstructions as never, repairEstimates as never);
  });

  it('opens only a MOVE instruction for a sound container', async () => {
    const result = await service.afterGateInTx(tx as never, {
      ...baseInput,
      conditionCode: ContainerConditionCode.SOUND,
    });

    expect(result).toEqual({ draftEstimateId: null });
    expect(workInstructions.openSystemInstruction).toHaveBeenCalledTimes(1);
    expect(workInstructions.openSystemInstruction).toHaveBeenCalledWith(tx, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      wiType: WorkInstructionType.MOVE,
      notes: 'Di chuyển vào bãi sau gate-in',
      actorId: 'user-1',
    });
    expect(repairEstimates.createDraftInTx).not.toHaveBeenCalled();
  });

  it('does not create a draft estimate for MINOR_DAMAGE', async () => {
    await service.afterGateInTx(tx as never, {
      ...baseInput,
      conditionCode: ContainerConditionCode.MINOR_DAMAGE,
    });

    expect(repairEstimates.createDraftInTx).not.toHaveBeenCalled();
  });

  it.each([ContainerConditionCode.MAJOR_DAMAGE, ContainerConditionCode.NOT_SUITABLE_FOR_USE])(
    'creates a draft estimate and a SURVEY instruction for %s',
    async (conditionCode) => {
      const result = await service.afterGateInTx(tx as never, {
        ...baseInput,
        conditionCode,
        conditionNotes: 'Thủng mái 30cm',
      });

      expect(result).toEqual({ draftEstimateId: 'est-draft' });
      expect(repairEstimates.createDraftInTx).toHaveBeenCalledWith(tx, {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        eirRecordId: 'eir-1',
        actorId: 'user-1',
      });
      expect(workInstructions.openSystemInstruction).toHaveBeenCalledWith(tx, {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        wiType: WorkInstructionType.SURVEY,
        notes: 'Giám định hư hỏng: Thủng mái 30cm',
        actorId: 'user-1',
      });
    },
  );

  it('uses a default note when gate-in has no condition notes', async () => {
    await service.afterGateInTx(tx as never, {
      ...baseInput,
      conditionCode: ContainerConditionCode.MAJOR_DAMAGE,
    });

    expect(workInstructions.openSystemInstruction).toHaveBeenLastCalledWith(
      tx,
      expect.objectContaining({ notes: 'Giám định hư hỏng: không có ghi chú' }),
    );
  });
});
