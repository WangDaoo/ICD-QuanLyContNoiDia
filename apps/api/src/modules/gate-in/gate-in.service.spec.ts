/**
 * gate-in.service.spec.ts
 *
 * Unit tests for GateInService.gateIn:
 *   (a) EirRecord creation inside the transaction + eirRecordId in response
 *   (b) TROUBLE_GATE_REDIRECT event + OPERATIONAL_HOLD trouble case when holds are active
 *   (c) GATE_IN checkpoint (assertPassable before, verifyInTx inside the transaction)
 *   (d) Matched IN appointment is marked CHECKED_IN
 */
import { ConflictException } from '@nestjs/common';
import { GateInService } from './gate-in.service';
import { CheckpointStage, ContainerConditionCode, EirType, Prisma, SealStatus } from '../../generated/prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { ContainerVisitTransitionService } from '../containers/services/container-visit-transition.service';
import type { TruckVisitTransitionService } from '../truck-visits/services/truck-visit-transition.service';
import type { MovementOrdersService } from '../movement-orders/movement-orders.service';
import type { GateInPolicy } from './policies/gate-in.policy';
import type { ContainerEventService } from '../containers/services/container-event.service';
import type { EdiOutboxService } from '../edi/services/edi-outbox.service';
import type { TruckAppointmentService } from '../truck-appointments/services/truck-appointment.service';
import type { CheckpointService } from '../workflow/services/checkpoint.service';
import type { TroubleCaseService } from '../workflow/services/trouble-case.service';
import { CONTAINER_EVENT_TYPES } from '../containers/constants/container-event-types.constants';
import { CHECKPOINT_CODES, WORKFLOW_ERROR_CODES } from '../workflow/constants/checkpoint-codes.constants';

const actor: AuthenticatedUser = {
  id: 'user-1',
  icdId: 'site-1',
  sessionId: 'sess-1',
  name: 'Tester',
  email: 'test@test.com',
  roleCodes: ['GATE_STAFF'],
  permissionCodes: ['gate.in'],
  consigneeId: null,
};

const dto = {
  truckVisitId: 'truck-1',
  actualSeal: 'SEAL001',
  conditionCode: ContainerConditionCode.SOUND,
};

function buildMocks(holdCount = 0, matchedAppointmentId: string | null = null) {
  const eirRecord = {
    id: 'eir-1',
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    eirType: EirType.GATE_IN,
    conditionCode: ContainerConditionCode.SOUND,
    sealStatus: SealStatus.INTACT,
    createdAt: new Date(),
  };
  const reception = { id: 'reception-1', receivedAt: new Date() };

  const tx = {
    containerReception: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(reception),
    },
    eirRecord: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(eirRecord),
      update: jest.fn(),
    },
    containerVisit: {
      update: jest.fn().mockResolvedValue({}),
    },
    operationalHold: {
      count: jest.fn().mockResolvedValue(holdCount),
    },
  };

  const prisma = {
    $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(tx)),
    containerReception: {
      findUnique: jest.fn().mockResolvedValue({
        ...reception,
        containerVisit: {
          container: { containerNumber: 'CONT1234567' },
          sealNo: 'SEAL001',
        },
        receivedBy: { id: 'user-1', name: 'Tester' },
        truckVisit: { id: 'truck-1', licensePlate: 'ABC-1234', transporter: null },
        eirRecord: eirRecord,
      }),
    },
  } as unknown as PrismaService;

  const containerTransitionService = {
    lockForGateIn: jest.fn().mockResolvedValue({
      id: 'visit-1',
      state: 'AUTHORIZED',
      expectedSeal: 'SEAL001',
    }),
    markInYardByGateIn: jest.fn().mockResolvedValue(undefined),
  } as unknown as ContainerVisitTransitionService;

  const truckVisitTransitionService = {
    getGateInContextOrThrow: jest.fn().mockResolvedValue({ id: 'truck-1' }),
    markInProgress: jest.fn().mockResolvedValue(undefined),
    completeIfAllContainersGateIn: jest.fn().mockResolvedValue(undefined),
  } as unknown as TruckVisitTransitionService;

  const movementOrdersService = {
    getUsableForGateInOrThrow: jest.fn().mockResolvedValue(undefined),
  } as unknown as MovementOrdersService;

  const gateInPolicy = {
    checkSeal: jest.fn().mockReturnValue({
      actualSeal: 'SEAL001',
      comparison: 'MATCH',
    }),
    assertSealMismatchHasNote: jest.fn(),
  } as unknown as GateInPolicy;

  const containerEventService = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as ContainerEventService;

  const ediOutboxService = {
    enqueueCodecoGateIn: jest.fn().mockResolvedValue(undefined),
  } as unknown as EdiOutboxService;

  const checkpointService = {
    assertPassable: jest.fn().mockResolvedValue(undefined),
    verifyInTx: jest.fn().mockResolvedValue({ stage: CheckpointStage.GATE_IN, results: [], matchedAppointmentId }),
  };

  const troubleCaseService = {
    openInTx: jest.fn().mockResolvedValue({ id: 'case-hold' }),
    syncTroubleGate: jest.fn().mockResolvedValue(true),
  };

  const truckAppointmentService = {
    markCheckedInInTx: jest.fn().mockResolvedValue(undefined),
  };

  const gateInAutomationService = {
    afterGateInTx: jest.fn().mockResolvedValue({ draftEstimateId: null }),
  };

  return {
    prisma,
    tx,
    containerTransitionService,
    truckVisitTransitionService,
    movementOrdersService,
    gateInPolicy,
    containerEventService,
    ediOutboxService,
    checkpointService,
    troubleCaseService,
    truckAppointmentService,
    gateInAutomationService,
  };
}

function makeService(mocks: ReturnType<typeof buildMocks>): GateInService {
  return new GateInService(
    mocks.prisma,
    mocks.containerTransitionService,
    mocks.truckVisitTransitionService,
    mocks.movementOrdersService,
    mocks.gateInPolicy,
    mocks.containerEventService,
    mocks.ediOutboxService,
    mocks.checkpointService as unknown as CheckpointService,
    mocks.troubleCaseService as unknown as TroubleCaseService,
    mocks.truckAppointmentService as unknown as TruckAppointmentService,
    mocks.gateInAutomationService as never,
  );
}

describe('GateInService.gateIn Phase 2 — EirRecord creation', () => {
  it('creates EirRecord inside transaction and returns eirRecordId', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    const result = await service.gateIn('visit-1', dto, actor);

    const txArg = (mocks.prisma.$transaction as jest.Mock).mock.calls[0];
    expect(txArg).toBeDefined();
    expect(result.eirRecordId).toBe('eir-1');
    expect(result.hasTroubleGate).toBe(false);
    expect(result.nextAction).toBe('YARD_ASSIGN');
    expect(mocks.gateInAutomationService.afterGateInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        conditionCode: ContainerConditionCode.SOUND,
        conditionNotes: null,
      }),
    );
  });

  it('runs READ COMMITTED so the truck visit completion check sees containers settled by other transactions', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect((mocks.prisma.$transaction as jest.Mock).mock.calls[0][1]).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  });

  it('returns nextAction TROUBLE_GATE when activeHoldCount > 0', async () => {
    const mocks = buildMocks(2);
    const service = makeService(mocks);

    const result = await service.gateIn('visit-1', dto, actor);

    expect(result.hasTroubleGate).toBe(true);
    expect(result.nextAction).toBe('TROUBLE_GATE');
    expect(result.eirRecordId).toBe('eir-1');
  });

  it('emits TROUBLE_GATE_REDIRECT event when activeHoldCount > 0', async () => {
    const mocks = buildMocks(3);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.containerEventService.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        containerVisitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_REDIRECT,
      }),
    );
  });

  it('does not emit TROUBLE_GATE_REDIRECT when activeHoldCount is 0', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    const troubleGateCalls = (mocks.containerEventService.record as jest.Mock).mock.calls.filter(
      ([, args]: [unknown, { eventType?: string }]) =>
        args?.eventType === CONTAINER_EVENT_TYPES.TROUBLE_GATE_REDIRECT,
    );
    expect(troubleGateCalls).toHaveLength(0);
  });

  it('throws ConflictException when visit already has a reception', async () => {
    const mocks = buildMocks(0);
    (mocks.prisma.$transaction as jest.Mock).mockImplementation(
      async (cb: (tx: unknown) => unknown) =>
        cb({
          containerReception: {
            findUnique: jest.fn().mockResolvedValue({ id: 'existing-reception' }),
          },
        }),
    );
    const service = makeService(mocks);

    await expect(service.gateIn('visit-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('GateInService.gateIn — EIR recorded on the device before gate-in', () => {
  const preRecorded = {
    id: 'eir-pre',
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    eirType: EirType.GATE_IN,
    conditionCode: ContainerConditionCode.MINOR_DAMAGE,
    sealStatus: SealStatus.INTACT,
    createdAt: new Date(),
  };

  it('reuses the existing GATE_IN EIR instead of creating a second one', async () => {
    const mocks = buildMocks(0);
    mocks.tx.eirRecord.findFirst.mockResolvedValue(preRecorded);
    mocks.tx.eirRecord.update.mockResolvedValue(preRecorded);
    const service = makeService(mocks);

    const result = await service.gateIn('visit-1', dto, actor);

    expect(mocks.tx.eirRecord.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: 'visit-1', siteId: 'site-1', eirType: EirType.GATE_IN },
      }),
    );
    expect(mocks.tx.eirRecord.create).not.toHaveBeenCalled();
    expect(mocks.tx.eirRecord.update).toHaveBeenCalledWith({
      where: { id: 'eir-pre' },
      data: {
        conditionCode: ContainerConditionCode.SOUND,
        sealStatus: SealStatus.INTACT,
        sealNumber: 'SEAL001',
      },
    });
    expect(mocks.tx.containerReception.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ eirRecordId: 'eir-pre' }) }),
    );
    expect(mocks.gateInAutomationService.afterGateInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eirRecordId: 'eir-pre' }),
    );
    expect(result.eirRecordId).toBe('eir-pre');
  });

  it('keeps the condition recorded on the device when gate-in sends none', async () => {
    const mocks = buildMocks(0);
    mocks.tx.eirRecord.findFirst.mockResolvedValue(preRecorded);
    mocks.tx.eirRecord.update.mockResolvedValue(preRecorded);
    const service = makeService(mocks);

    await service.gateIn('visit-1', { ...dto, conditionCode: undefined }, actor);

    expect(mocks.tx.eirRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ conditionCode: ContainerConditionCode.MINOR_DAMAGE }),
      }),
    );
  });

  it('still creates the EIR when none was recorded before gate-in', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    const result = await service.gateIn('visit-1', dto, actor);

    expect(mocks.tx.eirRecord.update).not.toHaveBeenCalled();
    expect(mocks.tx.eirRecord.create).toHaveBeenCalledTimes(1);
    expect(result.eirRecordId).toBe('eir-1');
  });
});

describe('GateInService.gateIn — ContPark checkpoint', () => {
  it('stops before the business transaction when the GATE_IN checkpoint fails', async () => {
    const mocks = buildMocks(0);
    mocks.checkpointService.assertPassable.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );
    const service = makeService(mocks);

    await expect(service.gateIn('visit-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(mocks.checkpointService.assertPassable).toHaveBeenCalledWith(
      CheckpointStage.GATE_IN,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1', truckVisitId: 'truck-1' }),
      actor,
    );
    expect(mocks.prisma.$transaction as jest.Mock).not.toHaveBeenCalled();
  });

  it('verifies the GATE_IN checkpoint inside the transaction before creating the EIR', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.checkpointService.verifyInTx).toHaveBeenCalledWith(
      mocks.tx,
      CheckpointStage.GATE_IN,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1', truckVisitId: 'truck-1' }),
      actor,
    );
    const verifyOrder = mocks.checkpointService.verifyInTx.mock.invocationCallOrder[0] ?? 0;
    const eirOrder = mocks.tx.eirRecord.create.mock.invocationCallOrder[0] ?? 0;
    expect(verifyOrder).toBeGreaterThan(0);
    expect(verifyOrder).toBeLessThan(eirOrder);
  });

  it('marks the matched IN appointment CHECKED_IN with the truck visit', async () => {
    const mocks = buildMocks(0, 'appt-in');
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.truckAppointmentService.markCheckedInInTx).toHaveBeenCalledWith(mocks.tx, 'appt-in', 'truck-1');
  });

  it('does not touch appointments when no appointment matched', async () => {
    const mocks = buildMocks(0, null);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.truckAppointmentService.markCheckedInInTx).not.toHaveBeenCalled();
  });

  it('opens a non-overridable OPERATIONAL_HOLD case and syncs the Trouble Gate when holds are active', async () => {
    const mocks = buildMocks(2);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.troubleCaseService.openInTx).toHaveBeenCalledWith(
      mocks.tx,
      {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        truckVisitId: 'truck-1',
        stage: CheckpointStage.GATE_IN,
        checkpointCode: CHECKPOINT_CODES.OPERATIONAL_HOLD,
        overridable: false,
        detailJson: { activeHoldCount: 2 },
      },
      'user-1',
    );
    expect(mocks.troubleCaseService.syncTroubleGate).toHaveBeenCalledWith(mocks.tx, 'visit-1', 'user-1');
    expect(mocks.tx.containerVisit.update).not.toHaveBeenCalled();
  });

  it('opens no case when there is no active hold', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.troubleCaseService.openInTx).not.toHaveBeenCalled();
    expect(mocks.troubleCaseService.syncTroubleGate).not.toHaveBeenCalled();
  });
});
