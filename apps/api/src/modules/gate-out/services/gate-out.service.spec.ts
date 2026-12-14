// src/modules/gate-out/services/gate-out.service.spec.ts
import { ConflictException } from '@nestjs/common';
import {
  CheckpointStage,
  ContainerConditionCode,
  ContainerVisitStatus,
  EirType,
  GatePassStatus,
  SealStatus,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { CheckpointEvaluation } from '../../workflow/types/checkpoint.types';
import { GateOutService } from './gate-out.service';

type Dependencies = ConstructorParameters<typeof GateOutService>;

const actor = { id: 'staff', icdId: 'site' } as never;

function setup(options: { expiresAt?: Date; matchedAppointmentId?: string | null } = {}) {
  const tx = { releaseOrderItem: { findMany: jest.fn().mockResolvedValue([]) } };
  const prisma = { $transaction: jest.fn(async (cb: (client: object) => unknown) => cb(tx)) };
  const lookup = {
    findTargetByQrTokenOrThrow: jest.fn().mockResolvedValue({ id: 'pass', containerVisitId: 'visit' }),
  };
  const gatePasses = {
    lockAndGetOrThrow: jest.fn().mockResolvedValue({
      id: 'pass',
      code: 'GP',
      status: GatePassStatus.ACTIVE,
      expiresAt: options.expiresAt ?? new Date('2100-01-01'),
      vehiclePlate: '51C-12345',
      receiverName: 'Tài xế',
    }),
    markUsed: jest.fn(),
    markExpired: jest.fn(),
  };
  const containers = {
    lockForGateOut: jest.fn().mockResolvedValue({
      id: 'visit',
      state: ContainerVisitStatus.GATE_PASS_ISSUED,
      container: { containerNumber: 'CONT' },
      consignee: null,
      houseBl: {
        consignee: { email: 'customer@example.com' },
        clearingAgent: { active: true, email: 'agent@example.com' },
      },
    }),
    exitByGateOut: jest.fn(),
    restoreInYardAfterGatePassClosed: jest.fn(),
  };
  const readiness = { checkWithDb: jest.fn().mockResolvedValue({ ready: true, blockers: [] }) };
  const yard = { closeCurrentLocation: jest.fn() };
  const events = { record: jest.fn() };
  const edi = { enqueueCodecoGateOut: jest.fn() };
  const notifications = { triggerGateOutNotification: jest.fn() };
  const releaseOrders = { matchContainerToItem: jest.fn() };
  const evaluation: CheckpointEvaluation = {
    stage: CheckpointStage.GATE_OUT,
    results: [],
    matchedAppointmentId: options.matchedAppointmentId ?? null,
  };
  const checkpoints = {
    assertPassable: jest.fn().mockResolvedValue(undefined),
    verifyInTx: jest.fn().mockResolvedValue(evaluation),
  };
  const eir = { createInTx: jest.fn().mockResolvedValue({ id: 'eir-out-1' }) };
  const appointments = { completeInTx: jest.fn().mockResolvedValue(undefined) };
  const workInstructions = { closeOpenInstructions: jest.fn().mockResolvedValue(1) };
  const service = new GateOutService(
    prisma as unknown as Dependencies[0],
    lookup as unknown as Dependencies[1],
    gatePasses as unknown as Dependencies[2],
    containers as unknown as Dependencies[3],
    readiness as unknown as Dependencies[4],
    yard as unknown as Dependencies[5],
    events as unknown as Dependencies[6],
    edi as unknown as Dependencies[7],
    notifications as unknown as Dependencies[8],
    releaseOrders as unknown as Dependencies[9],
    checkpoints as unknown as Dependencies[10],
    eir as unknown as Dependencies[11],
    appointments as unknown as Dependencies[12],
    workInstructions as unknown as Dependencies[13],
  );
  return { tx, prisma, gatePasses, containers, events, notifications, checkpoints, eir, appointments, workInstructions, service };
}

describe('GateOutService', () => {
  it('queues the consignee email alongside the gate event inside the gate-out transaction', async () => {
    const s = setup();

    await s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor);

    expect(s.notifications.triggerGateOutNotification).toHaveBeenCalledWith({
      icdId: 'site',
      containerVisitId: 'visit',
      containerNo: 'CONT',
      userId: 'staff',
      consigneeEmail: 'customer@example.com',
      agentEmail: 'agent@example.com',
    }, s.tx);
    expect(s.workInstructions.closeOpenInstructions).toHaveBeenCalledWith(
      expect.anything(),
      'visit',
      WorkInstructionType.MOVE,
      'staff',
    );
  });

  it('rejects expired passes without attempting writes that would be rolled back', async () => {
    const s = setup({ expiresAt: new Date(0) });

    await expect(
      s.service.confirmGateOut({ visitId: 'visit', qrToken: 'qr' }, actor),
    ).rejects.toMatchObject({ response: { code: 'GATE_PASS_EXPIRED' } });
    expect(s.gatePasses.markExpired).not.toHaveBeenCalled();
    expect(s.containers.restoreInYardAfterGatePassClosed).not.toHaveBeenCalled();
    expect(s.events.record).not.toHaveBeenCalled();
    expect(s.checkpoints.verifyInTx).not.toHaveBeenCalled();
    expect(s.eir.createInTx).not.toHaveBeenCalled();
  });

  it('runs the GATE_OUT checkpoint before opening the transaction', async () => {
    const s = setup();
    s.checkpoints.assertPassable.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );

    await expect(
      s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(s.checkpoints.assertPassable).toHaveBeenCalledWith(
      CheckpointStage.GATE_OUT,
      expect.objectContaining({ icdId: 'site', containerVisitId: 'visit', gatePassId: 'pass' }),
      actor,
    );
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('re-verifies the checkpoint in the transaction before any write', async () => {
    const s = setup();
    s.checkpoints.verifyInTx.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );

    await expect(
      s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(s.checkpoints.verifyInTx).toHaveBeenCalledWith(
      s.tx,
      CheckpointStage.GATE_OUT,
      expect.objectContaining({ icdId: 'site', containerVisitId: 'visit', gatePassId: 'pass' }),
      actor,
    );
    expect(s.gatePasses.markUsed).not.toHaveBeenCalled();
    expect(s.eir.createInTx).not.toHaveBeenCalled();
  });

  it('creates the GATE_OUT EIR in the transaction and completes the matched OUT appointment', async () => {
    const s = setup({ matchedAppointmentId: 'appt-out-1' });

    const result = await s.service.confirmGateOut(
      {
        visitId: 'visit',
        qrToken: 'token',
        conditionCode: ContainerConditionCode.MINOR_DAMAGE,
        sealStatus: SealStatus.INTACT,
        sealNumber: 'SEAL-001',
        overallNotes: 'Trầy nhẹ cửa sau',
      },
      actor,
    );

    expect(s.eir.createInTx).toHaveBeenCalledWith(s.tx, {
      siteId: 'site',
      containerVisitId: 'visit',
      eirType: EirType.GATE_OUT,
      actorId: 'staff',
      conditionCode: ContainerConditionCode.MINOR_DAMAGE,
      sealStatus: SealStatus.INTACT,
      sealNumber: 'SEAL-001',
      overallNotes: 'Trầy nhẹ cửa sau',
    });
    expect(s.appointments.completeInTx).toHaveBeenCalledWith(s.tx, 'appt-out-1');
    expect(result.eirRecordId).toBe('eir-out-1');
    expect(result.status).toBe(ContainerVisitStatus.EXITED);
  });

  it('lets createInTx apply EIR defaults and skips appointment completion when none matched', async () => {
    const s = setup();

    await s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor);

    expect(s.eir.createInTx).toHaveBeenCalledWith(s.tx, {
      siteId: 'site',
      containerVisitId: 'visit',
      eirType: EirType.GATE_OUT,
      actorId: 'staff',
      conditionCode: undefined,
      sealStatus: undefined,
      sealNumber: null,
      overallNotes: null,
    });
    expect(s.appointments.completeInTx).not.toHaveBeenCalled();
  });
});
