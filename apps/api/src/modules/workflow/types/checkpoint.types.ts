// src/modules/workflow/types/checkpoint.types.ts
import type { CheckpointStage, Prisma, TroubleCaseStatus } from '../../../generated/prisma/client';
import type { CheckpointCode } from '../constants/checkpoint-codes.constants';

/** Client dùng cho mọi truy vấn của workflow: `PrismaService` hoặc transaction client. */
export type WorkflowDb = Prisma.TransactionClient;

export type CheckpointContext = {
  icdId: string;
  containerVisitId: string;
  truckVisitId?: string;
  gatePassId?: string;
  now: Date;
};

export type CheckpointStatus = 'PASS' | 'FAIL' | 'OVERRIDDEN' | 'SKIPPED';

export type CheckpointResult = {
  stage: CheckpointStage;
  code: CheckpointCode;
  status: CheckpointStatus;
  message: string;
  overridable: boolean;
  troubleCaseId?: string;
};

export type CheckpointEvaluation = {
  stage: CheckpointStage;
  results: CheckpointResult[];
  matchedAppointmentId: string | null;
};

export type WorkflowSettings = {
  requireAppointmentIn: boolean;
  requireAppointmentOut: boolean;
  requireRepair: boolean;
  requireReleaseOrder: boolean;
  autoWorkInstructions: boolean;
  appointmentGraceMinutes: number;
  enforcedSince: Date | null;
};

export type AppointmentMatch = { status: 'MATCHED' | 'OUT_OF_WINDOW' | 'MISSING'; appointmentId: string | null };

/** Một phần tử của `details.failures` trong 409 `CHECKPOINT_FAILED` (index §3.5). */
export type CheckpointFailure = {
  code: string;
  message: string;
  overridable: boolean;
  troubleCaseId: string | null;
};

/** Dạng trả về của Trouble Case qua HTTP (index §3.5). */
export type TroubleCaseDto = {
  id: string;
  containerVisitId: string;
  truckVisitId: string | null;
  stage: CheckpointStage;
  checkpointCode: string;
  overridable: boolean;
  status: TroubleCaseStatus;
  detailJson: unknown | null;
  openedAt: string;
  openedBy: { id: string; fullName: string } | null;
  overriddenAt: string | null;
  overriddenBy: { id: string; fullName: string } | null;
  overrideReason: string | null;
  resolvedAt: string | null;
};
