// src/modules/workflow/services/checkpoint.service.spec.ts
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  CheckpointStage,
  ContainerCategory,
  ContainerRepairStatus,
  ContainerVisitStatus,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { WorkflowSettings } from '../types/checkpoint.types';
import { matchInbound, matchOutbound } from './appointment-matcher';
import { CheckpointService } from './checkpoint.service';

jest.mock('./appointment-matcher', () => ({
  ...jest.requireActual('./appointment-matcher'),
  matchInbound: jest.fn(),
  matchOutbound: jest.fn(),
}));

const mockedMatchInbound = jest.mocked(matchInbound);
const mockedMatchOutbound = jest.mocked(matchOutbound);

const now = new Date('2026-12-09T08:00:00.000Z');
const actor = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;
const ctx = { icdId: 'icd-1', containerVisitId: 'visit-1', truckVisitId: 'truck-1', now };

const defaultSettings: WorkflowSettings = {
  requireAppointmentIn: true,
  requireAppointmentOut: true,
  requireRepair: true,
  requireReleaseOrder: true,
  autoWorkInstructions: true,
  appointmentGraceMinutes: 60,
  enforcedSince: null,
};

type CaseSnapshot = { id: string; checkpointCode: string; status: TroubleCaseStatus };

function setup(
  options: {
    settings?: Partial<WorkflowSettings>;
    visit?: Record<string, unknown> | null;
    cases?: CaseSnapshot[];
    releaseItem?: { id: string } | null;
    validPasses?: number;
  } = {},
) {
  const visit =
    options.visit === null
      ? null
      : {
          id: 'visit-1',
          state: ContainerVisitStatus.AUTHORIZED,
          createdAt: new Date('2026-12-09T07:00:00.000Z'),
          category: ContainerCategory.IMPORT,
          repairStatus: null,
          container: { containerNumber: 'MSCU1234565' },
          ...options.visit,
        };
  const db = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    containerVisit: { findFirst: jest.fn().mockResolvedValue(visit) },
    troubleCase: { findMany: jest.fn().mockResolvedValue(options.cases ?? []) },
    releaseOrderItem: {
      findFirst: jest.fn().mockResolvedValue(options.releaseItem === undefined ? { id: 'item-1' } : options.releaseItem),
    },
    gatePass: {
      findFirst: jest.fn().mockResolvedValue({ vehiclePlate: '51C-123.45' }),
      count: jest.fn().mockResolvedValue(options.validPasses ?? 0),
    },
  };
  const prisma = { $transaction: jest.fn((callback: (tx: typeof db) => unknown) => callback(db)) };
  const settings = { get: jest.fn().mockResolvedValue({ ...defaultSettings, ...options.settings }) };
  const troubleCases = {
    openInTx: jest.fn((_tx: unknown, input: { checkpointCode: string }) =>
      Promise.resolve({ id: `case-${input.checkpointCode}` }),
    ),
    resolveInTx: jest.fn().mockResolvedValue(0),
    syncTroubleGate: jest.fn().mockResolvedValue(false),
  };
  const service = new CheckpointService(prisma as never, settings as never, troubleCases as never);
  return { db, prisma, settings, troubleCases, service };
}

beforeEach(() => {
  mockedMatchInbound.mockReset().mockResolvedValue({ status: 'MATCHED', appointmentId: 'appt-in' });
  mockedMatchOutbound.mockReset().mockResolvedValue({ status: 'MATCHED', appointmentId: 'appt-out' });
});

describe('CheckpointService.evaluate', () => {
  it('passes GATE_IN with the matched appointment', async () => {
    const { db, service } = setup();
    await expect(service.evaluate(db as never, CheckpointStage.GATE_IN, ctx)).resolves.toEqual({
      stage: 'GATE_IN',
      results: [
        { stage: 'GATE_IN', code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'Có lịch hẹn xe vào hợp lệ.', overridable: true },
      ],
      matchedAppointmentId: 'appt-in',
    });
    expect(mockedMatchInbound).toHaveBeenCalledWith(db, {
      icdId: 'icd-1',
      truckVisitId: 'truck-1',
      containerNumber: 'MSCU1234565',
      now,
      graceMinutes: 60,
    });
    expect(db.containerVisit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'visit-1', icdId: 'icd-1' } }),
    );
  });

  it('fails GATE_IN without an appointment and points at the open case', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, service } = setup({
      cases: [{ id: 'case-open', checkpointCode: 'APPOINTMENT_MISSING', status: TroubleCaseStatus.OPEN }],
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results).toEqual([
      {
        stage: 'GATE_IN',
        code: 'APPOINTMENT_MISSING',
        status: 'FAIL',
        message: 'Không có lịch hẹn xe vào khớp biển số và container.',
        overridable: true,
        troubleCaseId: 'case-open',
      },
    ]);
    expect(evaluation.matchedAppointmentId).toBeNull();
  });

  it('reports APPOINTMENT_OUT_OF_WINDOW for a truck outside the slot', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, service } = setup();
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results[0]).toMatchObject({
      code: 'APPOINTMENT_OUT_OF_WINDOW',
      status: 'FAIL',
      message: 'Xe đến ngoài khung giờ của lịch hẹn vào (cho phép lệch 60 phút).',
    });
    expect(evaluation.matchedAppointmentId).toBeNull();
  });

  it('honours an override and still links the late appointment', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, service } = setup({
      cases: [{ id: 'case-ovr', checkpointCode: 'APPOINTMENT_OUT_OF_WINDOW', status: TroubleCaseStatus.OVERRIDDEN }],
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results[0]).toMatchObject({ status: 'OVERRIDDEN', troubleCaseId: 'case-ovr' });
    expect(evaluation.matchedAppointmentId).toBe('appt-late');
  });

  it('skips a disabled check but keeps the appointment link', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, service } = setup({ settings: { requireAppointmentIn: false } });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results[0]).toMatchObject({
      code: 'APPOINTMENT_MISSING',
      status: 'SKIPPED',
      message: 'Không bắt buộc lịch hẹn xe vào.',
    });
    expect(evaluation.matchedAppointmentId).toBe('appt-late');
  });

  it('exempts visits created before WORKFLOW_ENFORCED_SINCE', async () => {
    const { db, service } = setup({
      settings: { enforcedSince: new Date('2026-12-09T07:30:00.000Z') },
      visit: { state: ContainerVisitStatus.IN_YARD, repairStatus: ContainerRepairStatus.IN_PROGRESS },
      releaseItem: null,
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_PASS, ctx);
    expect(evaluation.results.map((result) => [result.code, result.status, result.message])).toEqual([
      ['REPAIR_PENDING', 'SKIPPED', 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.'],
      ['RELEASE_ORDER_MISSING', 'SKIPPED', 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.'],
      ['OUTBOUND_APPOINTMENT_MISSING', 'SKIPPED', 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.'],
    ]);
    expect(db.releaseOrderItem.findFirst).not.toHaveBeenCalled();
    expect(mockedMatchOutbound).not.toHaveBeenCalled();
  });

  it('fails every GATE_PASS check when repair, release order and outbound appointment are missing', async () => {
    mockedMatchOutbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, service } = setup({
      visit: { state: ContainerVisitStatus.IN_YARD, repairStatus: ContainerRepairStatus.IN_PROGRESS },
      releaseItem: null,
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_PASS, ctx);
    expect(evaluation.results.map((result) => [result.code, result.status])).toEqual([
      ['REPAIR_PENDING', 'FAIL'],
      ['RELEASE_ORDER_MISSING', 'FAIL'],
      ['OUTBOUND_APPOINTMENT_MISSING', 'FAIL'],
    ]);
    // Operators read these messages on the gate and inspector screens, where the document is "lệnh xuất hàng".
    expect(evaluation.results[1]?.message).toBe('Chưa có lệnh xuất hàng đã duyệt, còn hiệu lực cho container này.');
    expect(evaluation.results.map((result) => result.message).join(' ')).not.toContain('Release Order');
    // An appointment past its slot fails too, so the text must not claim that none was booked.
    expect(evaluation.results[2]?.message).toBe(
      'Chưa có lịch hẹn xe ra còn hiệu lực cho container hoặc cho lệnh xuất hàng của container.',
    );
    expect(db.releaseOrderItem.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          releaseOrder: {
            siteId: 'icd-1',
            status: 'AUTHORIZED',
            OR: [{ validUntil: null }, { validUntil: { gte: now } }],
          },
        }),
      }),
    );
    expect(mockedMatchOutbound).toHaveBeenCalledWith(db, {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      containerNumber: 'MSCU1234565',
      now,
      graceMinutes: 60,
      checkWindow: false,
    });
    expect(evaluation.matchedAppointmentId).toBeNull();
  });

  it('does not require a release order for EXPORT containers', async () => {
    const { db, service } = setup({
      visit: { state: ContainerVisitStatus.IN_YARD, category: ContainerCategory.EXPORT },
      releaseItem: null,
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_PASS, ctx);
    expect(evaluation.results.map((result) => result.status)).toEqual(['PASS', 'PASS', 'PASS']);
    expect(evaluation.results[1]?.message).toBe('Container xuất khẩu không cần lệnh xuất hàng.');
    expect(db.releaseOrderItem.findFirst).not.toHaveBeenCalled();
    expect(evaluation.matchedAppointmentId).toBe('appt-out');
  });

  it('checks GATE_OUT against the gate pass plate inside the slot window', async () => {
    const { db, service } = setup({ visit: { state: ContainerVisitStatus.GATE_PASS_ISSUED } });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_OUT, { ...ctx, gatePassId: 'pass-1' });
    expect(db.gatePass.findFirst).toHaveBeenCalledWith({
      where: { id: 'pass-1', containerVisitId: 'visit-1' },
      select: { vehiclePlate: true },
    });
    expect(mockedMatchOutbound).toHaveBeenCalledWith(db, {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      containerNumber: 'MSCU1234565',
      now,
      graceMinutes: 60,
      checkWindow: true,
      gatePassPlate: '51C-123.45',
    });
    expect(evaluation.results[0]).toMatchObject({ code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'Có lịch hẹn xe ra hợp lệ.' });
    expect(evaluation.matchedAppointmentId).toBe('appt-out');
  });

  it('returns 404 for a visit outside the ICD', async () => {
    const { db, service } = setup({ visit: null });
    await expect(service.evaluate(db as never, CheckpointStage.GATE_IN, ctx)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('CheckpointService.assertPassable', () => {
  it('opens trouble cases for failing checks, commits, then throws 409', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, prisma, troubleCases, service } = setup();

    const error = await service.assertPassable(CheckpointStage.GATE_IN, ctx, actor).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toEqual({
      code: 'CHECKPOINT_FAILED',
      message: 'Container chưa qua được chốt kiểm soát Gate-in.',
      details: {
        stage: 'GATE_IN',
        failures: [
          {
            code: 'APPOINTMENT_MISSING',
            message: 'Không có lịch hẹn xe vào khớp biển số và container.',
            overridable: true,
            troubleCaseId: 'case-APPOINTMENT_MISSING',
          },
        ],
      },
    });
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(troubleCases.openInTx).toHaveBeenCalledWith(
      db,
      {
        siteId: 'icd-1',
        containerVisitId: 'visit-1',
        truckVisitId: 'truck-1',
        stage: 'GATE_IN',
        checkpointCode: 'APPOINTMENT_MISSING',
        overridable: true,
        detailJson: { message: 'Không có lịch hẹn xe vào khớp biển số và container.' },
      },
      'user-1',
    );
    expect(troubleCases.resolveInTx).toHaveBeenCalledWith(
      db,
      { containerVisitId: 'visit-1', stage: 'GATE_IN', codes: ['APPOINTMENT_OUT_OF_WINDOW'], statuses: ['OPEN'] },
      null,
    );
    expect(troubleCases.syncTroubleGate).toHaveBeenCalledWith(db, 'visit-1', 'user-1');
    // Transaction callback resolved (commit) before 409 was thrown.
    await expect(prisma.$transaction.mock.results[0]?.value).resolves.toHaveLength(1);
  });

  it('passes silently and resolves stale open cases', async () => {
    const { troubleCases, service } = setup();
    await expect(service.assertPassable(CheckpointStage.GATE_IN, ctx, actor)).resolves.toBeUndefined();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
    expect(troubleCases.resolveInTx).toHaveBeenCalledWith(
      expect.anything(),
      {
        containerVisitId: 'visit-1',
        stage: 'GATE_IN',
        codes: ['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW'],
        statuses: ['OPEN'],
      },
      null,
    );
    expect(troubleCases.syncTroubleGate).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a visit that is not in an eligible state', async () => {
    const { db, troubleCases, service } = setup({ visit: { state: ContainerVisitStatus.IN_YARD } });
    await expect(service.assertPassable(CheckpointStage.GATE_IN, ctx, actor)).resolves.toBeUndefined();
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(mockedMatchInbound).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
    expect(troubleCases.syncTroubleGate).not.toHaveBeenCalled();
  });

  it('does nothing at GATE_PASS while the visit already holds a valid gate pass', async () => {
    const { db, troubleCases, service } = setup({
      visit: { state: ContainerVisitStatus.GATE_PASS_ISSUED },
      validPasses: 1,
    });
    await expect(service.assertPassable(CheckpointStage.GATE_PASS, ctx, actor)).resolves.toBeUndefined();
    expect(db.gatePass.count).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: 'ACTIVE', expiresAt: { gt: now } },
    });
    expect(db.releaseOrderItem.findFirst).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
  });

  it('does nothing at GATE_OUT when the gate pass is no longer active', async () => {
    const { db, troubleCases, service } = setup({
      visit: { state: ContainerVisitStatus.GATE_PASS_ISSUED },
      validPasses: 0,
    });
    await expect(
      service.assertPassable(CheckpointStage.GATE_OUT, { ...ctx, gatePassId: 'pass-1' }, actor),
    ).resolves.toBeUndefined();
    expect(db.gatePass.count).toHaveBeenCalledWith({
      where: { id: 'pass-1', containerVisitId: 'visit-1', status: 'ACTIVE', expiresAt: { gt: now } },
    });
    expect(mockedMatchOutbound).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
  });
});

describe('CheckpointService.verifyInTx', () => {
  it('throws 409 inside the business transaction without opening cases', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, prisma, troubleCases, service } = setup({
      cases: [{ id: 'case-open', checkpointCode: 'APPOINTMENT_MISSING', status: TroubleCaseStatus.OPEN }],
    });

    const error = await service
      .verifyInTx(db as never, CheckpointStage.GATE_IN, ctx, actor)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'CHECKPOINT_FAILED',
      details: { stage: 'GATE_IN', failures: [{ code: 'APPOINTMENT_MISSING', troubleCaseId: 'case-open' }] },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
    expect(troubleCases.resolveInTx).not.toHaveBeenCalled();
  });

  it('consumes the override and resolves every case of the stage on behalf of the actor', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, troubleCases, service } = setup({
      cases: [{ id: 'case-ovr', checkpointCode: 'APPOINTMENT_OUT_OF_WINDOW', status: TroubleCaseStatus.OVERRIDDEN }],
    });

    const evaluation = await service.verifyInTx(db as never, CheckpointStage.GATE_IN, ctx, actor);

    expect(evaluation.matchedAppointmentId).toBe('appt-late');
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(troubleCases.resolveInTx).toHaveBeenCalledWith(
      db,
      { containerVisitId: 'visit-1', stage: 'GATE_IN', codes: ['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW'] },
      'user-1',
    );
    expect(troubleCases.syncTroubleGate).toHaveBeenCalledWith(db, 'visit-1', 'user-1');
  });
});
