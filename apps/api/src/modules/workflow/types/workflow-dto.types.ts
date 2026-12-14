import type {
  AppointmentDirection,
  CheckpointStage,
  ContainerCategory,
  ContainerRepairStatus,
  ContainerVisitStatus,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { WorkflowStage } from '../utils/workflow-stage.util';
import type { CheckpointResult } from './checkpoint.types';

export type UserRefDto = { id: string; fullName: string };

export type TroubleCaseDto = {
  id: string;
  containerVisitId: string;
  truckVisitId: string | null;
  stage: CheckpointStage;
  checkpointCode: string;
  overridable: boolean;
  status: TroubleCaseStatus;
  detailJson: unknown;
  openedAt: string;
  openedBy: UserRefDto | null;
  overriddenAt: string | null;
  overriddenBy: UserRefDto | null;
  overrideReason: string | null;
  resolvedAt: string | null;
};

export type AppointmentSummaryDto = {
  id: string;
  direction: AppointmentDirection;
  status: string;
  slotStart: string;
  slotEnd: string;
  plateNumber: string | null;
  containerNumber: string | null;
  releaseOrderId: string | null;
};

export type VisitCheckpointsDto = Record<CheckpointStage, CheckpointResult[]>;

export type VisitWorkflowDto = {
  visitId: string;
  stage: WorkflowStage | null;
  hasOpenTroubleCase: boolean;
  checkpoints: VisitCheckpointsDto;
  troubleCases: TroubleCaseDto[];
  openWorkInstructions: { id: string; wiType: string; status: string; createdAt: string }[];
  appointments: { in: AppointmentSummaryDto | null; out: AppointmentSummaryDto | null };
  releaseOrder: { id: string; referenceNumber: string | null; status: string; validUntil: string | null } | null;
};

export type StageSummaryDto = { counts: Record<WorkflowStage, number>; openTroubleCases: number };

/** Minimum visit shape `annotateVisits` needs; list items of `GET /containers` satisfy it. */
export type WorkflowVisitLike = {
  id: string;
  state: ContainerVisitStatus;
  repairStatus: ContainerRepairStatus | null;
  category: ContainerCategory;
  createdAt: Date;
  container: { containerNumber: string };
};

export type WorkflowAnnotation = { workflowStage: WorkflowStage | null; hasOpenTroubleCase: boolean };
