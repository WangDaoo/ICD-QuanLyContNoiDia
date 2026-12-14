import { asEnum, asNumber, asOptionalString, asRecord, asRecords, asString, isRecord } from './api-response.mapper';
import {
  CHECKPOINT_STAGES,
  WORKFLOW_STAGES,
  isCheckpointStage,
  toWorkflowStage,
  type AppointmentSummary,
  type CheckpointResult,
  type CheckpointStage,
  type CheckpointStatus,
  type ReleaseOrderSummary,
  type StageSummary,
  type TroubleCaseActor,
  type TroubleCaseDto,
  type TroubleCaseStatus,
  type VisitWorkflow,
  type WorkflowStage,
} from '../workflow';

const CHECKPOINT_STATUSES: readonly CheckpointStatus[] = ['PASS', 'FAIL', 'OVERRIDDEN', 'SKIPPED'];
const TROUBLE_CASE_STATUSES: readonly TroubleCaseStatus[] = ['OPEN', 'OVERRIDDEN', 'RESOLVED'];

function nullableString(value: unknown): string | null {
  return asOptionalString(value) ?? null;
}

function mapActor(value: unknown): TroubleCaseActor | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id);
  if (!id) return null;
  return { id, fullName: asString(value.fullName, asString(value.name, id)) };
}

export function mapTroubleCaseDto(input: unknown): TroubleCaseDto {
  const dto = asRecord(input);
  const rawStage = dto.stage;
  const stage: CheckpointStage = isCheckpointStage(rawStage) ? rawStage : 'GATE_IN';
  return {
    id: asString(dto.id),
    containerVisitId: asString(dto.containerVisitId),
    truckVisitId: nullableString(dto.truckVisitId),
    stage,
    checkpointCode: asString(dto.checkpointCode),
    overridable: dto.overridable === true,
    status: asEnum(dto.status, TROUBLE_CASE_STATUSES, 'OPEN'),
    detailJson: dto.detailJson ?? null,
    openedAt: asString(dto.openedAt),
    openedBy: mapActor(dto.openedBy),
    overriddenAt: nullableString(dto.overriddenAt),
    overriddenBy: mapActor(dto.overriddenBy),
    overrideReason: nullableString(dto.overrideReason),
    resolvedAt: nullableString(dto.resolvedAt),
  };
}

export function mapCheckpointResult(input: unknown, stage: CheckpointStage): CheckpointResult {
  const dto = asRecord(input);
  return {
    stage,
    code: asString(dto.code),
    status: asEnum(dto.status, CHECKPOINT_STATUSES, 'FAIL'),
    message: asString(dto.message),
    overridable: dto.overridable === true,
    troubleCaseId: nullableString(dto.troubleCaseId),
  };
}

export function mapAppointmentSummary(input: unknown): AppointmentSummary | null {
  if (!isRecord(input)) return null;
  const id = asString(input.id);
  if (!id) return null;
  return {
    id,
    direction: input.direction === 'OUT' ? 'OUT' : 'IN',
    status: asString(input.status),
    slotStart: asString(input.slotStart),
    slotEnd: asString(input.slotEnd),
    plateNumber: nullableString(input.plateNumber),
    containerNumber: nullableString(input.containerNumber),
    releaseOrderId: nullableString(input.releaseOrderId),
  };
}

function mapReleaseOrderSummary(input: unknown): ReleaseOrderSummary | null {
  if (!isRecord(input)) return null;
  const id = asString(input.id);
  if (!id) return null;
  return {
    id,
    referenceNumber: nullableString(input.referenceNumber),
    status: asString(input.status),
    validUntil: nullableString(input.validUntil),
  };
}

export function mapVisitWorkflowDto(input: unknown): VisitWorkflow {
  const dto = asRecord(input);
  const rawCheckpoints = asRecord(dto.checkpoints);
  const rawAppointments = asRecord(dto.appointments);
  const checkpoints = {} as Record<CheckpointStage, CheckpointResult[]>;
  for (const stage of CHECKPOINT_STAGES) {
    checkpoints[stage] = asRecords(rawCheckpoints[stage]).map((item) => mapCheckpointResult(item, stage));
  }
  const troubleCases = asRecords(dto.troubleCases).map((item) => mapTroubleCaseDto(item));
  return {
    visitId: asString(dto.visitId),
    stage: toWorkflowStage(dto.stage),
    hasOpenTroubleCase: dto.hasOpenTroubleCase === true || troubleCases.some((item) => item.status === 'OPEN'),
    checkpoints,
    troubleCases,
    openWorkInstructions: asRecords(dto.openWorkInstructions).map((item) => ({
      id: asString(item.id),
      wiType: asString(item.wiType),
      status: asString(item.status),
      createdAt: asString(item.createdAt),
    })),
    appointments: {
      in: mapAppointmentSummary(rawAppointments.in),
      out: mapAppointmentSummary(rawAppointments.out),
    },
    releaseOrder: mapReleaseOrderSummary(dto.releaseOrder),
  };
}

export function mapStageSummaryDto(input: unknown): StageSummary {
  const dto = asRecord(input);
  const rawCounts = asRecord(dto.counts);
  const counts = {} as Record<WorkflowStage, number>;
  for (const stage of WORKFLOW_STAGES) counts[stage] = asNumber(rawCounts[stage]);
  return { counts, openTroubleCases: asNumber(dto.openTroubleCases) };
}
