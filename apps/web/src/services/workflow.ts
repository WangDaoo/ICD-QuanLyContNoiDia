export const WORKFLOW_STAGES = [
  'AWAITING_APPOINTMENT',
  'IN_YARD',
  'DAMAGED',
  'UNDER_REPAIR',
  'READY',
  'RELEASED',
  'EXITED',
] as const;
export type WorkflowStage = (typeof WORKFLOW_STAGES)[number];

export const WORKFLOW_STAGE_LABELS: Record<WorkflowStage, string> = {
  AWAITING_APPOINTMENT: 'Chờ hẹn',
  IN_YARD: 'Đã vào',
  DAMAGED: 'Hỏng',
  UNDER_REPAIR: 'Đang sửa',
  READY: 'Sẵn sàng',
  RELEASED: 'Đã cấp phiếu ra',
  EXITED: 'Đã ra',
};

export const WORKFLOW_STAGE_TONES: Record<WorkflowStage, string> = {
  AWAITING_APPOINTMENT: 'bg-slate-100 text-slate-700 border-slate-200',
  IN_YARD: 'bg-blue-50 text-blue-700 border-blue-200',
  DAMAGED: 'bg-red-50 text-red-700 border-red-200',
  UNDER_REPAIR: 'bg-amber-50 text-amber-800 border-amber-200',
  READY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  RELEASED: 'bg-violet-50 text-violet-700 border-violet-200',
  EXITED: 'bg-slate-50 text-slate-500 border-slate-200',
};

export function isWorkflowStage(value: unknown): value is WorkflowStage {
  return typeof value === 'string' && (WORKFLOW_STAGES as readonly string[]).includes(value);
}

export function toWorkflowStage(value: unknown): WorkflowStage | null {
  return isWorkflowStage(value) ? value : null;
}

export function workflowStageLabel(value: unknown): string | null {
  return isWorkflowStage(value) ? WORKFLOW_STAGE_LABELS[value] : null;
}

export const CHECKPOINT_STAGES = ['GATE_IN', 'GATE_PASS', 'GATE_OUT'] as const;
export type CheckpointStage = (typeof CHECKPOINT_STAGES)[number];

export const CHECKPOINT_STAGE_LABELS: Record<CheckpointStage, string> = {
  GATE_IN: 'Vào cổng',
  GATE_PASS: 'Cấp phiếu ra',
  GATE_OUT: 'Ra cổng',
};

export function isCheckpointStage(value: unknown): value is CheckpointStage {
  return typeof value === 'string' && (CHECKPOINT_STAGES as readonly string[]).includes(value);
}

export const CHECKPOINT_LABELS: Record<string, string> = {
  APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe',
  APPOINTMENT_OUT_OF_WINDOW: 'Xe đến ngoài khung giờ hẹn',
  OPERATIONAL_HOLD: 'Container đang bị giữ (hold)',
  REPAIR_PENDING: 'Container hỏng chưa sửa xong',
  RELEASE_ORDER_MISSING: 'Chưa có lệnh xuất hàng hợp lệ',
  OUTBOUND_APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe ra còn hiệu lực',
};

export function checkpointLabel(code: string): string {
  return CHECKPOINT_LABELS[code] ?? code;
}

export type CheckpointStatus = 'PASS' | 'FAIL' | 'OVERRIDDEN' | 'SKIPPED';
export const CHECKPOINT_STATUS_LABELS: Record<CheckpointStatus, string> = {
  PASS: 'Đạt',
  FAIL: 'Chặn',
  OVERRIDDEN: 'Đã duyệt vượt',
  SKIPPED: 'Bỏ qua',
};

export type TroubleCaseStatus = 'OPEN' | 'OVERRIDDEN' | 'RESOLVED';

export interface CheckpointResult {
  stage: CheckpointStage;
  code: string;
  status: CheckpointStatus;
  message: string;
  overridable: boolean;
  troubleCaseId: string | null;
}

export interface TroubleCaseActor {
  id: string;
  fullName: string;
}

export interface TroubleCaseDto {
  id: string;
  containerVisitId: string;
  truckVisitId: string | null;
  stage: CheckpointStage;
  checkpointCode: string;
  overridable: boolean;
  status: TroubleCaseStatus;
  detailJson: unknown;
  openedAt: string;
  openedBy: TroubleCaseActor | null;
  overriddenAt: string | null;
  overriddenBy: TroubleCaseActor | null;
  overrideReason: string | null;
  resolvedAt: string | null;
}

export interface AppointmentSummary {
  id: string;
  direction: 'IN' | 'OUT';
  status: string;
  slotStart: string;
  slotEnd: string;
  plateNumber: string | null;
  containerNumber: string | null;
  releaseOrderId: string | null;
}

export interface WorkInstructionSummary {
  id: string;
  wiType: string;
  status: string;
  createdAt: string;
}

export interface ReleaseOrderSummary {
  id: string;
  referenceNumber: string | null;
  status: string;
  validUntil: string | null;
}

export interface VisitWorkflow {
  visitId: string;
  stage: WorkflowStage | null;
  hasOpenTroubleCase: boolean;
  checkpoints: Record<CheckpointStage, CheckpointResult[]>;
  troubleCases: TroubleCaseDto[];
  openWorkInstructions: WorkInstructionSummary[];
  appointments: { in: AppointmentSummary | null; out: AppointmentSummary | null };
  releaseOrder: ReleaseOrderSummary | null;
}

export interface StageSummary {
  counts: Record<WorkflowStage, number>;
  openTroubleCases: number;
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

type UnknownRecord = Record<string, unknown>;

function asObject(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

// Web ApiError keeps the envelope in `payload`, mobile ApiError in `body`.
// The envelope is `{ error: { code, message, details }, requestId }`.
function errorBody(error: unknown): UnknownRecord | null {
  const root = asObject(error);
  if (!root) return null;
  for (const candidate of [root.payload, root.body, root]) {
    const container = asObject(candidate);
    if (!container) continue;
    const nested = asObject(container.error);
    if (nested && typeof nested.code === 'string') return nested;
    if (typeof container.code === 'string') return container;
  }
  return null;
}

export function apiErrorCode(error: unknown): string | null {
  const body = errorBody(error);
  return body && typeof body.code === 'string' ? body.code : null;
}

export function apiErrorStatus(error: unknown): number | null {
  const root = asObject(error);
  return root && typeof root.status === 'number' ? root.status : null;
}

export function parseCheckpointFailure(error: unknown): CheckpointFailure | null {
  const body = errorBody(error);
  if (!body || body.code !== 'CHECKPOINT_FAILED') return null;
  const details = asObject(body.details);
  if (!details) return null;
  const stage = details.stage;
  if (!isCheckpointStage(stage) || !Array.isArray(details.failures)) return null;
  const failures: CheckpointFailureItem[] = [];
  for (const raw of details.failures) {
    const item = asObject(raw);
    if (!item || typeof item.code !== 'string' || item.code.length === 0) continue;
    failures.push({
      code: item.code,
      message: typeof item.message === 'string' && item.message.trim() ? item.message : checkpointLabel(item.code),
      overridable: item.overridable === true,
      troubleCaseId: typeof item.troubleCaseId === 'string' && item.troubleCaseId ? item.troubleCaseId : null,
    });
  }
  if (failures.length === 0) return null;
  const message =
    typeof body.message === 'string' && body.message.trim()
      ? body.message
      : `Bị chặn tại chốt ${CHECKPOINT_STAGE_LABELS[stage]}`;
  return { stage, message, failures };
}

export const DEFAULT_FORBIDDEN_MESSAGE = 'Tài khoản chưa được cấp quyền cho thao tác này.';

export function workflowErrorMessage(
  error: unknown,
  fallback: string,
  forbiddenMessage: string = DEFAULT_FORBIDDEN_MESSAGE,
): string {
  const code = apiErrorCode(error);
  if (code === 'TROUBLE_CASE_CLOSED') {
    return 'Sự cố đã được xử lý hoặc duyệt trước đó. Danh sách đã được tải lại.';
  }
  if (code === 'TROUBLE_CASE_NOT_FOUND') {
    return 'Không tìm thấy sự cố. Danh sách đã được tải lại.';
  }
  if (code === 'CHECKPOINT_NOT_OVERRIDABLE') {
    return 'Chốt này không thể duyệt vượt. Cần xử lý nguyên nhân gốc (ví dụ gỡ hold) rồi bấm "Kiểm tra lại".';
  }
  if (code === 'TROUBLE_CASE_OPEN') {
    return 'Còn sự cố chốt chặn đang mở. Hãy duyệt vượt hoặc kiểm tra lại từng sự cố trước khi giải quyết cổng.';
  }
  if (apiErrorStatus(error) === 403) return forbiddenMessage;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export const OVERRIDE_REASON_MIN_LENGTH = 10;
export const OVERRIDE_REASON_MAX_LENGTH = 1000;

export function isValidOverrideReason(reason: string): boolean {
  const length = reason.trim().length;
  return length >= OVERRIDE_REASON_MIN_LENGTH && length <= OVERRIDE_REASON_MAX_LENGTH;
}

export function groupWorkQueue<T extends { taskType: string }>(tasks: readonly T[]): { troubleTasks: T[]; otherTasks: T[] } {
  const troubleTasks: T[] = [];
  const otherTasks: T[] = [];
  for (const task of tasks) {
    if (task.taskType === 'TROUBLE_CASE') troubleTasks.push(task);
    else otherTasks.push(task);
  }
  return { troubleTasks, otherTasks };
}
