// src/modules/trouble-gate/services/trouble-gate.service.spec.ts
import { ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import { TroubleCaseStatus } from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { TroubleCaseService } from '../../workflow/services/trouble-case.service';
import type { TroubleCaseDto } from '../../workflow/types/checkpoint.types';
import { TroubleGateService } from './trouble-gate.service';

const actor = { id: 'manager-1', icdId: 'icd-1' } as AuthenticatedUser;

describe('TroubleGateService.findAll', () => {
  it('attaches the open Trouble Cases of each visit with a single lookup', async () => {
    const openCase = { id: 'case-1', containerVisitId: 'visit-1' } as TroubleCaseDto;
    const prisma = {
      containerVisit: {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue([{ id: 'visit-1' }, { id: 'visit-2' }]),
      },
    };
    const troubleCases = {
      findOpenByVisitIds: jest.fn().mockResolvedValue(new Map([['visit-1', [openCase]]])),
    };
    const service = new TroubleGateService(
      prisma as unknown as PrismaService,
      troubleCases as unknown as TroubleCaseService,
    );

    const result = await service.findAll(actor);

    expect(troubleCases.findOpenByVisitIds).toHaveBeenCalledTimes(1);
    expect(troubleCases.findOpenByVisitIds).toHaveBeenCalledWith(prisma, ['visit-1', 'visit-2']);
    expect(result.data).toEqual([
      { id: 'visit-1', openCases: [openCase] },
      { id: 'visit-2', openCases: [] },
    ]);
  });
});

describe('TroubleGateService.clearTroubleGate', () => {
  function setup(openCount: number) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      containerVisit: {
        findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', troubleGateAt: new Date('2026-12-09T01:00:00Z') }),
        update: jest.fn().mockResolvedValue({ id: 'visit-1', troubleGateAt: null }),
      },
      troubleCase: { count: jest.fn().mockResolvedValue(openCount) },
      containerEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn(async (cb: (client: unknown) => unknown) => cb(tx)) };
    const service = new TroubleGateService(prisma as unknown as PrismaService, {} as TroubleCaseService);
    return { tx, service };
  }

  it('refuses to clear while a Trouble Case is still open', async () => {
    const s = setup(2);

    const promise = s.service.clearTroubleGate('visit-1', actor);

    await expect(promise).rejects.toBeInstanceOf(ConflictException);
    await expect(promise).rejects.toMatchObject({
      response: { code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_OPEN },
    });
    expect(s.tx.troubleCase.count).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: TroubleCaseStatus.OPEN },
    });
    expect(s.tx.containerVisit.update).not.toHaveBeenCalled();
    expect(s.tx.containerEvent.create).not.toHaveBeenCalled();
  });

  it('locks the visit and clears it when no Trouble Case is open', async () => {
    const s = setup(0);

    const result = await s.service.clearTroubleGate('visit-1', actor);

    const lockOrder = s.tx.$queryRaw.mock.invocationCallOrder[0] ?? 0;
    const readOrder = s.tx.containerVisit.findFirst.mock.invocationCallOrder[0] ?? 0;
    expect(lockOrder).toBeGreaterThan(0);
    expect(lockOrder).toBeLessThan(readOrder);
    expect(s.tx.containerVisit.update).toHaveBeenCalledWith({
      where: { id: 'visit-1' },
      data: { troubleGateAt: null },
    });
    expect(result).toEqual({ id: 'visit-1', troubleGateAt: null });
  });
});
