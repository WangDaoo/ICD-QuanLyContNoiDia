// src/modules/workflow/services/trouble-case.service.spec.ts
import { CheckpointStage, Prisma, TroubleCaseStatus } from '../../../generated/prisma/client';
import { TroubleCaseService, type OpenTroubleCaseInput, type TroubleCaseRow } from './trouble-case.service';

const openedAt = new Date('2026-12-09T01:00:00.000Z');

function caseRow(overrides: Partial<TroubleCaseRow> = {}): TroubleCaseRow {
  return {
    id: 'case-1',
    containerVisitId: 'visit-1',
    truckVisitId: 'truck-1',
    stage: CheckpointStage.GATE_IN,
    checkpointCode: 'APPOINTMENT_MISSING',
    overridable: true,
    status: TroubleCaseStatus.OPEN,
    detailJson: { message: 'Thi\u1ebfu l\u1ecbch h\u1eb9n.' },
    openedAt,
    overriddenAt: null,
    overrideReason: null,
    resolvedAt: null,
    openedBy: { id: 'user-1', name: 'Nguy\u1ec5n V\u0103n A' },
    overriddenBy: null,
    ...overrides,
  };
}

function setup() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    troubleCase: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    containerVisit: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    operationalHold: { count: jest.fn().mockResolvedValue(0) },
    gatePass: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const prisma = { $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)) };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const checkpoints = { evaluate: jest.fn() };
  const service = new TroubleCaseService(prisma as never, events as never, audit as never, checkpoints as never);
  return { tx, prisma, events, audit, checkpoints, service };
}

const input: OpenTroubleCaseInput = {
  siteId: 'icd-1',
  containerVisitId: 'visit-1',
  truckVisitId: 'truck-1',
  stage: CheckpointStage.GATE_IN,
  checkpointCode: 'APPOINTMENT_MISSING',
  overridable: true,
};

describe('TroubleCaseService core', () => {
  it('maps a row to the HTTP DTO', () => {
    const { service } = setup();
    const row = caseRow({
      overriddenAt: new Date('2026-12-09T02:00:00.000Z'),
      overriddenBy: { id: 'user-2', name: 'Tr\u1ea7n Th\u1ecb B' },
      overrideReason: 'Kh\u00e1ch h\u00e0ng x\u00e1c nh\u1eadn qua \u0111i\u1ec7n tho\u1ea1i',
    });
    expect(service.toDto(row)).toEqual({
      id: 'case-1',
      containerVisitId: 'visit-1',
      truckVisitId: 'truck-1',
      stage: 'GATE_IN',
      checkpointCode: 'APPOINTMENT_MISSING',
      overridable: true,
      status: 'OPEN',
      detailJson: { message: 'Thi\u1ebfu l\u1ecbch h\u1eb9n.' },
      openedAt: '2026-12-09T01:00:00.000Z',
      openedBy: { id: 'user-1', fullName: 'Nguy\u1ec5n V\u0103n A' },
      overriddenAt: '2026-12-09T02:00:00.000Z',
      overriddenBy: { id: 'user-2', fullName: 'Tr\u1ea7n Th\u1ecb B' },
      overrideReason: 'Kh\u00e1ch h\u00e0ng x\u00e1c nh\u1eadn qua \u0111i\u1ec7n tho\u1ea1i',
      resolvedAt: null,
    });
  });

  it('reuses the open case for the same visit, stage and code', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.findFirst.mockResolvedValue(caseRow());
    const dto = await service.openInTx(tx as never, { ...input, detailJson: { message: 'x' } }, 'user-1');
    expect(dto.id).toBe('case-1');
    expect(tx.troubleCase.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: 'visit-1', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', status: 'OPEN' },
      }),
    );
    expect(tx.troubleCase.create).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('opens a new case and records TROUBLE_CASE_OPENED', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.create.mockResolvedValue(caseRow({ id: 'case-new', detailJson: null }));
    const dto = await service.openInTx(tx as never, input, 'user-1');
    expect(dto.id).toBe('case-new');
    expect(tx.troubleCase.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          siteId: 'icd-1',
          containerVisitId: 'visit-1',
          truckVisitId: 'truck-1',
          stage: 'GATE_IN',
          checkpointCode: 'APPOINTMENT_MISSING',
          overridable: true,
          detailJson: Prisma.JsonNull,
          openedById: 'user-1',
        },
      }),
    );
    expect(events.record).toHaveBeenCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_CASE_OPENED',
      actorUserId: 'user-1',
      referenceType: 'trouble_case',
      referenceId: 'case-new',
      metadataJson: { stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', overridable: true },
    });
  });

  it('resolves cases matching a filter as SYSTEM', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.findMany.mockResolvedValue([
      { id: 'case-1', containerVisitId: 'visit-1', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', status: 'OPEN' },
      { id: 'case-2', containerVisitId: 'visit-1', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', status: 'OVERRIDDEN' },
    ]);
    await expect(
      service.resolveInTx(
        tx as never,
        { containerVisitId: 'visit-1', stage: CheckpointStage.GATE_IN, codes: ['APPOINTMENT_MISSING'] },
        null,
      ),
    ).resolves.toBe(2);
    expect(tx.troubleCase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          containerVisitId: 'visit-1',
          status: { in: ['OPEN', 'OVERRIDDEN'] },
          stage: 'GATE_IN',
          checkpointCode: { in: ['APPOINTMENT_MISSING'] },
        },
      }),
    );
    expect(tx.troubleCase.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['case-1', 'case-2'] } },
      data: { status: 'RESOLVED', resolvedAt: expect.any(Date), resolvedById: null },
    });
    expect(events.record).toHaveBeenCalledTimes(2);
    expect(events.record).toHaveBeenLastCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_CASE_RESOLVED',
      referenceType: 'trouble_case',
      referenceId: 'case-2',
      metadataJson: {
        stage: 'GATE_IN',
        checkpointCode: 'APPOINTMENT_MISSING',
        previousStatus: 'OVERRIDDEN',
        resolvedBy: 'SYSTEM',
      },
    });
  });

  it('resolves a single case by id on behalf of a user', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.findMany.mockResolvedValue([
      { id: 'case-1', containerVisitId: 'visit-1', stage: 'GATE_PASS', checkpointCode: 'REPAIR_PENDING', status: 'OPEN' },
    ]);
    await expect(service.resolveInTx(tx as never, 'case-1', 'user-9')).resolves.toBe(1);
    expect(tx.troubleCase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'case-1', status: { in: ['OPEN', 'OVERRIDDEN'] } } }),
    );
    expect(tx.troubleCase.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['case-1'] } },
      data: { status: 'RESOLVED', resolvedAt: expect.any(Date), resolvedById: 'user-9' },
    });
    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ actorUserId: 'user-9', metadataJson: expect.objectContaining({ resolvedBy: 'USER' }) }),
    );
  });

  it('does not write when nothing matches', async () => {
    const { tx, events, service } = setup();
    await expect(service.resolveInTx(tx as never, { containerVisitId: 'visit-1', codes: [] }, null)).resolves.toBe(0);
    expect(tx.troubleCase.updateMany).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('puts the visit into Trouble Gate while a case is open', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.count.mockResolvedValue(2);
    await expect(service.syncTroubleGate(tx as never, 'visit-1', 'user-1')).resolves.toBe(true);
    expect(tx.troubleCase.count).toHaveBeenCalledWith({ where: { containerVisitId: 'visit-1', status: 'OPEN' } });
    expect(tx.containerVisit.updateMany).toHaveBeenCalledWith({
      where: { id: 'visit-1', troubleGateAt: null },
      data: { troubleGateAt: expect.any(Date) },
    });
    expect(events.record).not.toHaveBeenCalled();
  });

  it('clears Trouble Gate once no case is open and no hold is active', async () => {
    const { tx, events, service } = setup();
    tx.containerVisit.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.syncTroubleGate(tx as never, 'visit-1', 'user-1')).resolves.toBe(false);
    expect(tx.containerVisit.updateMany).toHaveBeenCalledWith({
      where: { id: 'visit-1', troubleGateAt: { not: null } },
      data: { troubleGateAt: null },
    });
    expect(events.record).toHaveBeenCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_GATE_CLEARED',
      actorUserId: 'user-1',
      note: 'T\u1ef1 \u0111\u1ed9ng r\u1eddi Trouble Gate: kh\u00f4ng c\u00f2n Trouble Case m\u1edf.',
    });
  });

  it('keeps a legacy Trouble Gate while an operational hold is active', async () => {
    const { tx, events, service } = setup();
    tx.operationalHold.count.mockResolvedValue(1);
    await expect(service.syncTroubleGate(tx as never, 'visit-1', null)).resolves.toBe(false);
    expect(tx.operationalHold.count).toHaveBeenCalledWith({ where: { containerVisitId: 'visit-1', status: 'ACTIVE' } });
    expect(tx.containerVisit.updateMany).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('groups open cases by visit', async () => {
    const { tx, service } = setup();
    await expect(service.findOpenByVisitIds(tx as never, [])).resolves.toEqual(new Map());
    expect(tx.troubleCase.findMany).not.toHaveBeenCalled();

    tx.troubleCase.findMany.mockResolvedValue([
      caseRow({ id: 'case-1' }),
      caseRow({ id: 'case-2', checkpointCode: 'APPOINTMENT_OUT_OF_WINDOW' }),
      caseRow({ id: 'case-3', containerVisitId: 'visit-2' }),
    ]);
    const grouped = await service.findOpenByVisitIds(tx as never, ['visit-1', 'visit-2', 'visit-3']);
    expect(tx.troubleCase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: { in: ['visit-1', 'visit-2', 'visit-3'] }, status: 'OPEN' },
        orderBy: { openedAt: 'asc' },
      }),
    );
    expect(grouped.get('visit-1')?.map((dto) => dto.id)).toEqual(['case-1', 'case-2']);
    expect(grouped.get('visit-2')?.map((dto) => dto.id)).toEqual(['case-3']);
    expect(grouped.has('visit-3')).toBe(false);
  });
});

const manager = { id: 'user-2', icdId: 'icd-1' } as import('../../../common/types/authenticated-user.types').AuthenticatedUser;
const reason = 'Kh\u00e1ch h\u00e0ng x\u00e1c nh\u1eadn qua \u0111i\u1ec7n tho\u1ea1i';

describe('TroubleCaseService.override', () => {
  it('returns 404 for a case outside the ICD', async () => {
    const { tx, service } = setup();
    await expect(service.override('case-1', reason, manager)).rejects.toBeInstanceOf(
      (await import('@nestjs/common')).NotFoundException,
    );
    expect(tx.troubleCase.findFirst).toHaveBeenCalledWith({
      where: { id: 'case-1', siteId: 'icd-1' },
      select: { containerVisitId: true },
    });
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('rejects a case that is no longer open with 409', async () => {
    const { ConflictException } = await import('@nestjs/common');
    const { tx, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ status: TroubleCaseStatus.RESOLVED }));
    const error = await service.override('case-1', reason, manager).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as InstanceType<typeof ConflictException>).getResponse()).toEqual({
      code: 'TROUBLE_CASE_CLOSED',
      message: 'Trouble Case \u0111\u00e3 \u0111\u01b0\u1ee3c x\u1eed l\u00fd.',
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.troubleCase.update).not.toHaveBeenCalled();
  });

  it('rejects a non-overridable checkpoint with 422', async () => {
    const { UnprocessableEntityException } = await import('@nestjs/common');
    const { tx, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ checkpointCode: 'OPERATIONAL_HOLD', overridable: false }));
    const error = await service.override('case-1', reason, manager).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as InstanceType<typeof UnprocessableEntityException>).getResponse()).toEqual({
      code: 'CHECKPOINT_NOT_OVERRIDABLE',
      message: 'Ch\u1ed1t ki\u1ec3m so\u00e1t n\u00e0y kh\u00f4ng th\u1ec3 duy\u1ec7t v\u01b0\u1ee3t.',
    });
    expect(tx.troubleCase.update).not.toHaveBeenCalled();
  });

  it('overrides an open case, audits it and lets the visit leave Trouble Gate', async () => {
    const { tx, events, audit, service } = setup();
    tx.troubleCase.findFirst.mockResolvedValueOnce({ containerVisitId: 'visit-1' }).mockResolvedValueOnce(caseRow());
    tx.troubleCase.update.mockResolvedValue(
      caseRow({
        status: TroubleCaseStatus.OVERRIDDEN,
        overriddenAt: new Date('2026-12-09T02:00:00.000Z'),
        overriddenBy: { id: 'user-2', name: 'Tr\u1ea7n Th\u1ecb B' },
        overrideReason: reason,
      }),
    );
    tx.containerVisit.updateMany.mockResolvedValue({ count: 1 });

    const dto = await service.override('case-1', reason, manager);

    expect(dto).toMatchObject({
      status: 'OVERRIDDEN',
      overriddenAt: '2026-12-09T02:00:00.000Z',
      overriddenBy: { id: 'user-2', fullName: 'Tr\u1ea7n Th\u1ecb B' },
      overrideReason: reason,
    });
    expect(tx.troubleCase.update).toHaveBeenCalledWith({
      where: { id: 'case-1' },
      data: {
        status: 'OVERRIDDEN',
        overriddenAt: expect.any(Date),
        overriddenById: 'user-2',
        overrideReason: reason,
      },
      select: expect.any(Object),
    });
    expect(audit.record).toHaveBeenCalledWith(
      {
        icdId: 'icd-1',
        actorUserId: 'user-2',
        action: 'TROUBLE_CASE_OVERRIDE',
        entityType: 'TROUBLE_CASE',
        entityId: 'case-1',
        oldData: { status: 'OPEN' },
        newData: { status: 'OVERRIDDEN', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING' },
        reason,
      },
      tx,
    );
    expect(events.record).toHaveBeenCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_CASE_OVERRIDDEN',
      actorUserId: 'user-2',
      referenceType: 'trouble_case',
      referenceId: 'case-1',
      metadataJson: { stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING' },
      note: reason,
    });
    expect(events.record).toHaveBeenCalledWith(tx, expect.objectContaining({ eventType: 'TROUBLE_GATE_CLEARED' }));
  });
});

describe('TroubleCaseService.recheck', () => {
  it('keeps an OPERATIONAL_HOLD case open while the hold is active', async () => {
    const { tx, checkpoints, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ checkpointCode: 'OPERATIONAL_HOLD', overridable: false }));
    tx.operationalHold.count.mockResolvedValue(1);

    const dto = await service.recheck('case-1', manager);

    expect(dto.status).toBe('OPEN');
    expect(checkpoints.evaluate).not.toHaveBeenCalled();
    expect(tx.troubleCase.updateMany).not.toHaveBeenCalled();
  });

  it('keeps the case open while the checkpoint still fails', async () => {
    const { tx, checkpoints, service } = setup();
    tx.troubleCase.findFirst.mockResolvedValueOnce({ containerVisitId: 'visit-1' }).mockResolvedValueOnce(caseRow());
    checkpoints.evaluate.mockResolvedValue({
      stage: 'GATE_IN',
      results: [
        {
          stage: 'GATE_IN',
          code: 'APPOINTMENT_MISSING',
          status: 'FAIL',
          message: 'Kh\u00f4ng c\u00f3 l\u1ecbch h\u1eb9n xe v\u00e0o kh\u1edbp bi\u1ec3n s\u1ed1 v\u00e0 container.',
          overridable: true,
          troubleCaseId: 'case-1',
        },
      ],
      matchedAppointmentId: null,
    });

    const dto = await service.recheck('case-1', manager);

    expect(dto.status).toBe('OPEN');
    expect(checkpoints.evaluate).toHaveBeenCalledWith(tx, 'GATE_IN', {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      truckVisitId: 'truck-1',
      now: expect.any(Date),
    });
    expect(tx.gatePass.findFirst).not.toHaveBeenCalled();
    expect(tx.troubleCase.updateMany).not.toHaveBeenCalled();
  });

  it('resolves a GATE_OUT case once the checkpoint passes', async () => {
    const { CheckpointStage: CS } = await import('../../../generated/prisma/client');
    const { tx, checkpoints, events, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ stage: CS.GATE_OUT }))
      .mockResolvedValueOnce(
        caseRow({
          stage: CS.GATE_OUT,
          status: TroubleCaseStatus.RESOLVED,
          resolvedAt: new Date('2026-12-09T03:00:00.000Z'),
        }),
      );
    tx.gatePass.findFirst.mockResolvedValue({ id: 'pass-1' });
    checkpoints.evaluate.mockResolvedValue({
      stage: 'GATE_OUT',
      results: [
        { stage: 'GATE_OUT', code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'C\u00f3 l\u1ecbch h\u1eb9n xe ra h\u1ee3p l\u1ec7.', overridable: true },
      ],
      matchedAppointmentId: 'appt-out',
    });
    tx.troubleCase.findMany.mockResolvedValue([
      { id: 'case-1', containerVisitId: 'visit-1', stage: 'GATE_OUT', checkpointCode: 'APPOINTMENT_MISSING', status: 'OPEN' },
    ]);

    const dto = await service.recheck('case-1', manager);

    expect(tx.gatePass.findFirst).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: 'ACTIVE' },
      select: { id: true },
      orderBy: { expiresAt: 'desc' },
    });
    expect(checkpoints.evaluate).toHaveBeenCalledWith(tx, 'GATE_OUT', {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      truckVisitId: 'truck-1',
      gatePassId: 'pass-1',
      now: expect.any(Date),
    });
    expect(tx.troubleCase.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['case-1'] } },
      data: { status: 'RESOLVED', resolvedAt: expect.any(Date), resolvedById: 'user-2' },
    });
    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'TROUBLE_CASE_RESOLVED', actorUserId: 'user-2' }),
    );
    expect(dto).toMatchObject({ status: 'RESOLVED', resolvedAt: '2026-12-09T03:00:00.000Z' });
  });

  it('rejects rechecking a case that is no longer open with 409', async () => {
    const { ConflictException } = await import('@nestjs/common');
    const { tx, checkpoints, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ status: TroubleCaseStatus.OVERRIDDEN }));
    await expect(service.recheck('case-1', manager)).rejects.toBeInstanceOf(ConflictException);
    expect(checkpoints.evaluate).not.toHaveBeenCalled();
  });
});
