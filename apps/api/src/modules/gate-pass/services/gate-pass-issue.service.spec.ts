// src/modules/gate-pass/services/gate-pass-issue.service.spec.ts
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CheckpointStage, ContainerVisitStatus } from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { CheckpointEvaluation } from '../../workflow/types/checkpoint.types';
import type { IssueGatePassDto } from '../dto/issue-gate-pass.dto';
import { GatePassService } from './gate-pass.service';

type Dependencies = ConstructorParameters<typeof GatePassService>;

const actor = { id: 'user-1', icdId: 'site-1' } as AuthenticatedUser;
const dto = { ttlHours: 12 } as IssueGatePassDto;
const evaluation: CheckpointEvaluation = { stage: CheckpointStage.GATE_PASS, results: [], matchedAppointmentId: null };

function setup(state: ContainerVisitStatus = ContainerVisitStatus.IN_YARD) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    containerVisit: {
      findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', state, container: { containerNumber: 'MSCU1234567' } }),
    },
    gatePass: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({
        id: 'pass-1',
        code: 'GP-1',
        issuedAt: new Date('2026-12-09T08:00:00Z'),
        expiresAt: new Date('2026-12-09T20:00:00Z'),
      }),
    },
    icdSetting: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const prisma = { $transaction: jest.fn(async (cb: (client: unknown) => unknown) => cb(tx)) };
  const readiness = {
    evaluateReadiness: jest.fn().mockResolvedValue({ isReady: true, blockers: [], details: {} }),
  };
  const transitions = { issueGatePass: jest.fn().mockResolvedValue(undefined) };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const tokens = { create: jest.fn().mockReturnValue('signed-qr'), hash: jest.fn().mockReturnValue('hash') };
  const checkpoints = {
    assertPassable: jest.fn().mockResolvedValue(undefined),
    verifyInTx: jest.fn().mockResolvedValue(evaluation),
  };
  const service = new GatePassService(
    prisma as unknown as Dependencies[0],
    readiness as unknown as Dependencies[1],
    transitions as unknown as Dependencies[2],
    events as unknown as Dependencies[3],
    tokens as unknown as Dependencies[4],
    checkpoints as unknown as Dependencies[5],
    { openSystemInstruction: jest.fn().mockResolvedValue(null), cancelOpenInstructions: jest.fn().mockResolvedValue(0) } as never,
  );
  jest.spyOn(service, 'findById').mockResolvedValue({} as never);
  return { tx, prisma, readiness, checkpoints, service };
}

describe('GatePassService.issue — ContPark GATE_PASS checkpoint', () => {
  it('stops before the business transaction when the checkpoint fails', async () => {
    const s = setup();
    s.checkpoints.assertPassable.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );

    await expect(s.service.issue('visit-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(s.checkpoints.assertPassable).toHaveBeenCalledWith(
      CheckpointStage.GATE_PASS,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1' }),
      actor,
    );
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('verifies the checkpoint in the transaction and hands the evaluation to readiness', async () => {
    const s = setup();

    const result = await s.service.issue('visit-1', dto, actor);

    expect(s.checkpoints.verifyInTx).toHaveBeenCalledWith(
      s.tx,
      CheckpointStage.GATE_PASS,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1' }),
      actor,
    );
    expect(s.readiness.evaluateReadiness).toHaveBeenCalledWith('visit-1', actor, 'ISSUE', s.tx, {
      checkpointEvaluation: evaluation,
    });
    expect(s.tx.gatePass.create).toHaveBeenCalledTimes(1);
    expect(result.qrToken).toBe('signed-qr');
  });

  it('skips verifyInTx when the visit is not IN_YARD and keeps the readiness rejection', async () => {
    const s = setup(ContainerVisitStatus.AUTHORIZED);
    s.readiness.evaluateReadiness.mockResolvedValueOnce({
      isReady: false,
      blockers: ['CONTAINER_NOT_IN_YARD'],
      details: {},
    });

    await expect(s.service.issue('visit-1', dto, actor)).rejects.toBeInstanceOf(BadRequestException);
    expect(s.checkpoints.verifyInTx).not.toHaveBeenCalled();
    expect(s.readiness.evaluateReadiness).toHaveBeenCalledWith('visit-1', actor, 'ISSUE', s.tx, {});
  });
});
