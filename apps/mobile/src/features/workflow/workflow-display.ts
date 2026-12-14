export type WorkflowStage =
  | 'AWAITING_APPOINTMENT'
  | 'IN_YARD'
  | 'DAMAGED'
  | 'UNDER_REPAIR'
  | 'READY'
  | 'RELEASED'
  | 'EXITED';

export type CheckpointStage = 'GATE_IN' | 'GATE_PASS' | 'GATE_OUT';

export type CheckpointStatus = 'PENDING' | 'PASSED' | 'BLOCKED' | 'OVERRIDDEN';

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface CheckpointResultDto {
  stage: CheckpointStage;
  status: CheckpointStatus;
  passedAt?: string | null;
  overriddenAt?: string | null;
}

export interface TroubleCaseSummaryDto {
  id: string;
  status: 'OPEN' | 'OVERRIDDEN' | 'RESOLVED';
  failureCode: string;
}

export interface VisitWorkflowDto {
  visitId: string;
  workflowStage: WorkflowStage;
  checkpoints: CheckpointResultDto[];
  openTroubleCases: TroubleCaseSummaryDto[];
}

export interface CheckpointFailureItem {
  code: string;
  message: string;
  overridable: boolean;
  troubleCaseId: string | null;
}

export interface CheckpointFailure {
  stage: CheckpointStage;
  message: string;
  failures: CheckpointFailureItem[];
}

export interface CheckpointRow {
  stage: CheckpointStage;
  label: string;
  status: CheckpointStatus;
  statusLabel: string;
  variant: BadgeVariant;
  passedAt?: string | null;
}

export const WORKFLOW_STAGE_LABELS: Record<WorkflowStage, string> = {
  AWAITING_APPOINTMENT: 'Chờ hẹn',
  IN_YARD: 'Trong bãi',
  DAMAGED: 'Hỏng',
  UNDER_REPAIR: 'Đang sửa',
  READY: 'Sẵn sàng',
  RELEASED: 'Đã cấp phép',
  EXITED: 'Đã ra',
};

export const WORKFLOW_STAGE_VARIANTS: Record<WorkflowStage, BadgeVariant> = {
  AWAITING_APPOINTMENT: 'neutral',
  IN_YARD: 'info',
  DAMAGED: 'danger',
  UNDER_REPAIR: 'warning',
  READY: 'success',
  RELEASED: 'success',
  EXITED: 'neutral',
};

export const CHECKPOINT_STAGES: readonly CheckpointStage[] = ['GATE_IN', 'GATE_PASS', 'GATE_OUT'];

export const CHECKPOINT_STAGE_LABELS: Record<CheckpointStage, string> = {
  GATE_IN: 'Cổng vào',
  GATE_PASS: 'Gate Pass',
  GATE_OUT: 'Cổng ra',
};

export const CHECKPOINT_LABELS: Record<CheckpointStage, string> = {
  GATE_IN: 'Chốt vào',
  GATE_PASS: 'Chốt Gate Pass',
  GATE_OUT: 'Chốt ra',
};

export const CHECKPOINT_STATUS_LABELS: Record<CheckpointStatus, string> = {
  PENDING: 'Chưa qua',
  PASSED: 'Đã qua',
  BLOCKED: 'Bị chặn',
  OVERRIDDEN: 'Duyệt vượt',
};

export const CHECKPOINT_STATUS_VARIANTS: Record<CheckpointStatus, BadgeVariant> = {
  PENDING: 'neutral',
  PASSED: 'success',
  BLOCKED: 'danger',
  OVERRIDDEN: 'warning',
};

export function workflowStageDisplay(stage: WorkflowStage): { label: string; variant: BadgeVariant } {
  return { label: WORKFLOW_STAGE_LABELS[stage], variant: WORKFLOW_STAGE_VARIANTS[stage] };
}

export function checkpointLabel(stage: CheckpointStage): string {
  return CHECKPOINT_LABELS[stage];
}

function errorBody(root: unknown): unknown {
  if (root === null || typeof root !== 'object') return root;
  const r = root as Record<string, unknown>;
  if (r['body'] !== undefined) return r['body'];
  if (r['payload'] !== undefined) return r['payload'];
  return root;
}

export function parseCheckpointFailure(err: unknown): CheckpointFailure | null {
  if (err === null || err === undefined) return null;
  const body = errorBody(err);
  if (body === null || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b['type'] !== 'CHECKPOINT_BLOCKED') return null;
  const stage = b['stage'];
  const message = b['message'];
  const failures = b['failures'];
  if (typeof stage !== 'string' || typeof message !== 'string' || !Array.isArray(failures))
    return null;
  const items: CheckpointFailureItem[] = [];
  for (const item of failures) {
    if (item === null || typeof item !== 'object') continue;
    const { code, message: msg, overridable, troubleCaseId } = item as Record<string, unknown>;
    if (typeof code !== 'string' || typeof msg !== 'string') continue;
    items.push({
      code,
      message: msg,
      overridable: overridable === true,
      troubleCaseId: typeof troubleCaseId === 'string' ? troubleCaseId : null,
    });
  }
  return { stage: stage as CheckpointStage, message, failures: items };
}

export function checkpointRows(workflow: VisitWorkflowDto): CheckpointRow[] {
  return CHECKPOINT_STAGES.map((stage) => {
    const cp = workflow.checkpoints.find((c) => c.stage === stage);
    const status: CheckpointStatus = cp?.status ?? 'PENDING';
    return {
      stage,
      label: CHECKPOINT_LABELS[stage],
      status,
      statusLabel: CHECKPOINT_STATUS_LABELS[status],
      variant: CHECKPOINT_STATUS_VARIANTS[status],
      passedAt: cp?.passedAt,
    };
  });
}

export function openTroubleCaseCount(workflow: VisitWorkflowDto): number {
  return workflow.openTroubleCases.filter((tc) => tc.status === 'OPEN').length;
}

export function unwrapWorkflowResponse(raw: unknown): VisitWorkflowDto | null {
  if (raw === null || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const data = r['data'] !== undefined ? r['data'] : raw;
  if (data === null || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d['visitId'] !== 'string') return null;
  if (typeof d['workflowStage'] !== 'string') return null;
  if (!Array.isArray(d['checkpoints'])) return null;
  if (!Array.isArray(d['openTroubleCases'])) return null;
  return data as unknown as VisitWorkflowDto;
}
