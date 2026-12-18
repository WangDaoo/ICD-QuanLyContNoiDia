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

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

/**
 * ApiError.body is the raw API response. GlobalExceptionFilter wraps every error as
 * { error: { code, message, details }, requestId }; accept that envelope or a bare { code, ... }.
 */
function errorBody(root: unknown): UnknownRecord | null {
  const record = asRecord(root);
  if (!record) return null;
  for (const candidate of [record['payload'], record['body'], record]) {
    const container = asRecord(candidate);
    if (!container) continue;
    const nested = asRecord(container['error']);
    if (nested && typeof nested['code'] === 'string') return nested;
    if (typeof container['code'] === 'string') return container;
  }
  return null;
}

function isCheckpointStage(value: unknown): value is CheckpointStage {
  return typeof value === 'string' && (CHECKPOINT_STAGES as readonly string[]).includes(value);
}

/** Reads the API's 409 CHECKPOINT_FAILED error (CheckpointService.checkpointFailed). */
export function parseCheckpointFailure(err: unknown): CheckpointFailure | null {
  const body = errorBody(err);
  if (!body || body['code'] !== 'CHECKPOINT_FAILED') return null;
  const details = asRecord(body['details']);
  if (!details) return null;
  const stage = details['stage'];
  const failures = details['failures'];
  if (!isCheckpointStage(stage) || !Array.isArray(failures)) return null;
  const items: CheckpointFailureItem[] = [];
  for (const raw of failures) {
    const item = asRecord(raw);
    if (!item || typeof item['code'] !== 'string' || !item['code']) continue;
    const msg = item['message'];
    const troubleCaseId = item['troubleCaseId'];
    items.push({
      code: item['code'],
      message: typeof msg === 'string' && msg.trim() ? msg : item['code'],
      overridable: item['overridable'] === true,
      troubleCaseId: typeof troubleCaseId === 'string' && troubleCaseId ? troubleCaseId : null,
    });
  }
  if (items.length === 0) return null;
  const message = typeof body['message'] === 'string' && body['message'].trim()
    ? body['message']
    : 'Bị chặn tại ' + CHECKPOINT_LABELS[stage].toLowerCase();
  return { stage, message, failures: items };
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
