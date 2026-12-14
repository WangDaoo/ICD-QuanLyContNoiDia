import { NotFoundException } from '@nestjs/common';

import {
  AppointmentDirection,
  AppointmentStatus,
  CheckpointStage,
  ContainerCategory,
  ContainerRepairStatus,
  ContainerVisitStatus,
  GatePassStatus,
  ReleaseOrderStatus,
  TroubleCaseStatus,
  WorkInstructionStatus,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import type { WorkflowSettings } from '../types/checkpoint.types';
import type { WorkflowVisitLike } from '../types/workflow-dto.types';
import { CheckpointService } from './checkpoint.service';
import { WorkflowSettingsService } from './workflow-settings.service';
import { WorkflowStageService } from './workflow-stage.service';

const DEFAULT_SETTINGS: WorkflowSettings = {
  requireAppointmentIn: false,
  requireAppointmentOut: false,
  requireReleaseOrder: false,
  requireRepair: false,
  enforcedSince: null,
  appointmentGraceMinutes: 30,
  autoWorkInstructions: false,
};

function makeVisit(overrides: Partial<WorkflowVisitLike> = {}): WorkflowVisitLike {
  return {
    id: 'visit-1',
    state: ContainerVisitStatus.IN_YARD,
    repairStatus: null,
    category: ContainerCategory.IMPORT,
    createdAt: new Date('2024-01-01'),
    container: { containerNumber: 'TEMU1234567' },
    ...overrides,
  };
}

type PrismaMock = {
  containerVisit: { findFirst: jest.Mock; findMany: jest.Mock; groupBy: jest.Mock };
  troubleCase: { findMany: jest.Mock; count: jest.Mock };
  releaseOrderItem: { findMany: jest.Mock };
  truckAppointment: { findFirst: jest.Mock; findMany: jest.Mock };
  workInstruction: { findMany: jest.Mock };
  gatePass: { findFirst: jest.Mock };
  user: { findMany: jest.Mock };
};

function makePrisma(): PrismaMock {
  return {
    containerVisit: { findFirst: jest.fn(), findMany: jest.fn(), groupBy: jest.fn() },
    troubleCase: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    releaseOrderItem: { findMany: jest.fn().mockResolvedValue([]) },
    truckAppointment: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    workInstruction: { findMany: jest.fn().mockResolvedValue([]) },
    gatePass: { findFirst: jest.fn().mockResolvedValue(null) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  };
}

function makeService(prisma: PrismaMock) {
  const settingsService = {
    get: jest.fn().mockResolvedValue(DEFAULT_SETTINGS),
  } as unknown as WorkflowSettingsService;

  const checkpointService = {
    evaluate: jest.fn().mockResolvedValue({ results: [] }),
  } as unknown as CheckpointService;

  const service = new WorkflowStageService(
    prisma as never,
    settingsService,
    checkpointService,
  );

  return { service, settingsService, checkpointService };
}

describe('WorkflowStageService', () => {
  describe('annotateVisits', () => {
    it('returns empty array immediately when visits is empty', async () => {
      const prisma = makePrisma();
      const { service, settingsService } = makeService(prisma);

      const result = await service.annotateVisits('icd-1', []);

      expect(result).toEqual([]);
      expect(settingsService.get).not.toHaveBeenCalled();
    });

    it('annotates IN_YARD visit with IN_YARD stage when release order required but missing', async () => {
      const prisma = makePrisma();
      prisma.releaseOrderItem.findMany.mockResolvedValue([]);
      const { service, settingsService } = makeService(prisma);
      (settingsService.get as jest.Mock).mockResolvedValue({
        ...DEFAULT_SETTINGS,
        requireReleaseOrder: true,
      });
      const visit = makeVisit();

      const result = await service.annotateVisits('icd-1', [visit]);

      expect(result).toHaveLength(1);
      expect(result[0]?.workflowStage).toBe('IN_YARD');
      expect(result[0]?.hasOpenTroubleCase).toBe(false);
    });

    it('marks READY when IN_YARD visit has no release order requirement and no appointment requirement', async () => {
      const prisma = makePrisma();
      prisma.troubleCase.findMany.mockResolvedValue([]);
      const { service } = makeService(prisma);
      const visit = makeVisit({ category: ContainerCategory.EXPORT });

      const result = await service.annotateVisits('icd-1', [visit]);

      expect(result[0]?.workflowStage).toBe('READY');
    });

    it('marks AWAITING_APPOINTMENT for PENDING state', async () => {
      const prisma = makePrisma();
      const { service } = makeService(prisma);
      const visit = makeVisit({ state: ContainerVisitStatus.PENDING });

      const result = await service.annotateVisits('icd-1', [visit]);

      expect(result[0]?.workflowStage).toBe('AWAITING_APPOINTMENT');
    });

    it('marks hasOpenTroubleCase true when visit has OPEN trouble case', async () => {
      const prisma = makePrisma();
      prisma.troubleCase.findMany.mockResolvedValue([
        { containerVisitId: 'visit-1', status: TroubleCaseStatus.OPEN, stage: CheckpointStage.GATE_PASS, checkpointCode: 'REPAIR_PENDING' },
      ]);
      const { service } = makeService(prisma);
      const visit = makeVisit();

      const result = await service.annotateVisits('icd-1', [visit]);

      expect(result[0]?.hasOpenTroubleCase).toBe(true);
    });
  });

  describe('getVisitWorkflow', () => {
    it('throws NotFoundException when visit not found', async () => {
      const prisma = makePrisma();
      prisma.containerVisit.findFirst.mockResolvedValue(null);
      const { service } = makeService(prisma);

      await expect(service.getVisitWorkflow('icd-1', 'visit-1')).rejects.toThrow(NotFoundException);
    });

    it('returns workflow with stage and empty checkpoints/troubleCases for EXITED visit', async () => {
      const prisma = makePrisma();
      prisma.containerVisit.findFirst.mockResolvedValue({
        id: 'visit-1',
        state: ContainerVisitStatus.EXITED,
        repairStatus: null,
        category: ContainerCategory.IMPORT,
        createdAt: new Date('2024-01-01'),
        container: { containerNumber: 'TEMU1234567' },
        truckVisitLinks: [],
      });
      const { service } = makeService(prisma);

      const result = await service.getVisitWorkflow('icd-1', 'visit-1');

      expect(result.visitId).toBe('visit-1');
      expect(result.stage).toBe('EXITED');
      expect(result.troubleCases).toEqual([]);
    });

    it('returns in/out appointments in workflow response', async () => {
      const prisma = makePrisma();
      const inAppt = {
        id: 'appt-in',
        direction: AppointmentDirection.IN,
        status: AppointmentStatus.BOOKED,
        slotStart: new Date('2024-01-01T08:00:00'),
        slotEnd: new Date('2024-01-01T09:00:00'),
        plateNumber: 'ABC123',
        containerNumber: 'TEMU1234567',
        releaseOrderId: null,
      };
      prisma.containerVisit.findFirst.mockResolvedValue({
        id: 'visit-1',
        state: ContainerVisitStatus.IN_YARD,
        repairStatus: null,
        category: ContainerCategory.IMPORT,
        createdAt: new Date('2024-01-01'),
        container: { containerNumber: 'TEMU1234567' },
        truckVisitLinks: [],
      });
      prisma.truckAppointment.findFirst
        .mockResolvedValueOnce(inAppt)
        .mockResolvedValueOnce(null);
      const { service } = makeService(prisma);

      const result = await service.getVisitWorkflow('icd-1', 'visit-1');

      expect(result.appointments.in).not.toBeNull();
      expect(result.appointments.in?.id).toBe('appt-in');
      expect(result.appointments.out).toBeNull();
    });
  });

  describe('getStageSummary', () => {
    it('returns counts with open trouble cases', async () => {
      const prisma = makePrisma();
      prisma.containerVisit.groupBy.mockResolvedValue([
        { state: ContainerVisitStatus.EXITED, _count: { _all: 5 } },
        { state: ContainerVisitStatus.PENDING, _count: { _all: 2 } },
      ]);
      prisma.containerVisit.findMany.mockResolvedValue([]);
      prisma.troubleCase.count.mockResolvedValue(3);
      const { service } = makeService(prisma);

      const result = await service.getStageSummary('icd-1');

      expect(result.counts.EXITED).toBe(5);
      expect(result.counts.AWAITING_APPOINTMENT).toBe(2);
      expect(result.openTroubleCases).toBe(3);
    });
  });
});
