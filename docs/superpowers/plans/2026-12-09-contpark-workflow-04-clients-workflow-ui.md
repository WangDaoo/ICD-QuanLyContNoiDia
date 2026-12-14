# ContPark Workflow — Plan 04: Giao diện luồng công việc trên web và mobile

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đưa luồng ContPark lên client. Trên web: hiển thị giai đoạn luồng của container, checklist chốt chặn trong Inspector, Cổng sự cố có duyệt vượt (override) và kiểm tra lại (recheck), banner "Bị chặn tại chốt" khi gate-in/gate-out trả 409, lịch hẹn xe vào/ra kèm Release Order, ô KPI theo giai đoạn trên Dashboard, nhóm "Duyệt sự cố" trong Hàng việc, và nhóm cài đặt "Luồng ContPark". Trên mobile: màn hình "Bị chặn" khi gate-in trả 409 và thẻ checklist chốt chặn chỉ đọc trong chi tiết container.

**Architecture:** Logic thuần (đọc lỗi 409 `CHECKPOINT_FAILED`, nhãn giai đoạn/chốt, định nghĩa cài đặt, nhóm hàng việc) nằm trong `apps/web/src/services/workflow.ts`, `apps/web/src/services/setting-definitions.ts` và `apps/web/src/services/mappers/workflow.mapper.ts`, viết theo TDD với `node:test`. Component mới nhỏ, tự tải dữ liệu qua service mới `workflow.service.ts`. File cũ được sửa theo đoạn code trích (anchor), không theo số dòng. `CommandResult` được bổ sung trường `error` để banner đọc được chi tiết lỗi. Mobile có module `workflow-display.ts` không import gì để test được bằng `.cjs`.

**Tech Stack:** React 19, Vite, Tailwind 4, lucide-react, react-router 7 (web); Expo/React Native, react-navigation 7 (mobile); `@icd/api-client`; `node:test` chạy qua `tsx` (web) và `node --test` (mobile).

---

## 0. Môi trường và lệnh

**Thư mục làm việc:** main checkout `D:\Project\Đồ Án 4 +Mobile\icd-management` (đường dẫn trong plan là tương đối với thư mục này). Không commit (xem index).

**Điều kiện trước:**
- Plan 01 (API chốt chặn, trouble case, settings) và plan 02 (work queue `TROUBLE_CASE`, lịch hẹn chiều ra, stage summary) đã có trong working tree. Có thể code UI trước khi API xong vì test của plan này không gọi mạng; riêng Task 18 (kiểm tra trên trình duyệt) cần API của plan 01 và 02.
- Plan 03 (thanh module) không bắt buộc. Plan 03 sửa `apps/web/src/App.tsx`, `apps/web/src/components/Header.tsx` và có thể chuyển chỗ khai báo `NavTabId`. Plan 04 **không** sửa `App.tsx`, `Header.tsx`, và **không** thêm import `NavTabId` mới. Nếu một file đã import `NavTabId`, giữ nguyên dòng import đó như hiện có.

**Lệnh (chạy từ thư mục gốc repo):**

| Mục đích | Lệnh |
|---|---|
| Test web, một file | `pnpm --filter @icd/web exec tsx --test src/<đường-dẫn>.test.ts` |
| Test web, tất cả | `pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` |
| Typecheck web | `pnpm --filter @icd/web typecheck` |
| Test mobile | `pnpm --filter @icd/mobile test` (chạy `node --test tests/*.test.cjs`) |
| Typecheck mobile | `pnpm --filter @icd/mobile typecheck` |
| Dev API (:3000) | `pnpm --filter @icd/api dev` |
| Dev web (:5173) | `pnpm --filter @icd/web dev` |

**Quy ước:**
- Không chạy `pnpm install`, không chạy các script đồng bộ/audit quyền (`audit`, `sync` permission inventory): danh sách quyền được sửa tay.
- Không git commit/stash/checkout/reset/clean/restore. Mỗi task kết thúc bằng bước **Checkpoint**: chạy test, typecheck, ghi danh sách file đã đổi.
- Test render dùng `renderToStaticMarkup` từ `react-dom/server`. React chèn `<!-- -->` giữa hai text node liền nhau, nên text cần kiểm tra phải dựng bằng template string `` `${a} ${b}` `` trong JSX.
- Văn bản hiển thị bằng tiếng Việt, code và tên định danh bằng tiếng Anh.

---

## File Structure

| Hành động | File | Trách nhiệm |
|---|---|---|
| Tạo | `apps/web/src/services/workflow.ts` | Hằng số giai đoạn/chốt, nhãn, parse lỗi 409, thông báo lỗi workflow, kiểm tra lý do duyệt vượt, nhóm hàng việc |
| Tạo | `apps/web/src/services/workflow.test.ts` | Test cho `workflow.ts` |
| Tạo | `apps/web/src/services/mappers/workflow.mapper.ts` | Map DTO trouble case, workflow của visit, stage summary |
| Tạo | `apps/web/src/services/mappers/workflow.mapper.test.ts` | Test mapper |
| Tạo | `apps/web/src/services/api/workflow.service.ts` | `GET /containers/:id/workflow`, `GET /workflow/stage-summary` |
| Sửa | `apps/web/src/services/api/trouble-gate.service.ts` | Thêm `overrideCase`, `recheckCase` |
| Sửa | `apps/web/src/services/api/truck-appointments.service.ts` | Thêm `direction`, `releaseOrderId` |
| Sửa | `apps/web/src/services/api/operation.ts` (+ test) | `CommandResult.error` giữ lỗi gốc |
| Sửa | `apps/web/src/context/AppContext.tsx` | Kiểu trả về của gate-in/gate-pass/gate-out có `error?` |
| Sửa | `apps/web/src/services/permissions.ts` (+ test) | `canOverrideTroubleCase` |
| Sửa | `apps/web/src/services/write-permissions.ts` | Route ghi trouble case |
| Tạo | `apps/web/src/services/write-permissions.test.ts` | Test route ghi mới |
| Sửa | `apps/web/src/navigation.ts` | `NavigationContext.stage`, đích của task `TROUBLE_CASE` |
| Sửa | `apps/web/src/types.ts` | `ContainerVisit.workflowStage`, `hasOpenTroubleCase`, `TaskType` `TROUBLE_CASE` |
| Sửa | `apps/web/src/services/mappers/icd-view.mapper.ts` | Map hai trường mới của container |
| Sửa | `apps/web/src/services/mappers/live-view.mapper.ts` | Nhận task `TROUBLE_CASE` |
| Tạo | `apps/web/src/workflow-navigation.test.ts` | Test điều hướng + mapper liên quan |
| Tạo | `apps/web/src/components/WorkflowStageChip.tsx` (+ render test) | Chip giai đoạn + chấm đỏ sự cố |
| Sửa | `apps/web/src/components/ContainersView.tsx` | Cột chip, bộ lọc giai đoạn |
| Tạo | `apps/web/src/components/CheckpointChecklist.tsx` | Checklist 3 chốt của một visit |
| Sửa | `apps/web/src/components/ContainerInspector.tsx` | Chip ở header, tab "Chốt chặn" |
| Tạo | `apps/web/src/components/OverrideTroubleCaseDialog.tsx` | Hộp thoại duyệt vượt có lý do |
| Thay | `apps/web/src/components/TroubleGateView.tsx` | Cột "Chốt chặn", duyệt vượt, kiểm tra lại, đánh dấu visit đích |
| Tạo | `apps/web/src/components/CheckpointFailureBanner.tsx` (+ render test) | Banner bị chặn có link Cổng sự cố và nút Thử lại |
| Sửa | `apps/web/src/components/GateInView.tsx` | Hiện banner khi gate-in bị chặn, thử lại |
| Sửa | `apps/web/src/components/GatePassView.tsx` | Hiện banner khi cấp phiếu/gate-out bị chặn |
| Sửa | `apps/web/src/components/GateSchedulingView.tsx` | Chiều vào/ra, chọn RO, lọc theo chiều |
| Tạo | `apps/web/src/components/WorkflowStageTiles.tsx` | Ô KPI theo giai đoạn |
| Sửa | `apps/web/src/components/DashboardView.tsx` | Gắn ô KPI, mở danh sách đã lọc |
| Sửa | `apps/web/src/components/WorkQueueView.tsx` | Nhóm "Duyệt sự cố" |
| Tạo | `apps/web/src/services/setting-definitions.ts` (+ test) | Định nghĩa cài đặt, kiểu, kiểm tra, chuyển đổi datetime |
| Thay | `apps/web/src/components/SettingsView.tsx` | Cài đặt theo nhóm, công tắc boolean, datetime |
| Tạo | `apps/mobile/src/features/workflow/workflow-display.ts` | Nhãn, biến thể badge, parse lỗi 409 (không import) |
| Tạo | `apps/mobile/tests/workflow-display.test.cjs` | Test module trên |
| Tạo | `apps/mobile/src/features/workflow/workflow.api.ts` | `workflowApi.visit` |
| Tạo | `apps/mobile/src/features/workflow/WorkflowChecklistCard.tsx` | Thẻ checklist chỉ đọc |
| Tạo | `apps/mobile/src/features/gate-in/screens/GateInBlockedScreen.tsx` | Màn hình gate-in bị chặn |
| Sửa | `apps/mobile/src/navigation/types.ts`, `apps/mobile/src/navigation/GateNavigator.tsx` | Route `GateInBlocked` |
| Sửa | `apps/mobile/src/features/gate-in/components/GateInReceipt.tsx` | Điều hướng sang `GateInBlocked` khi 409 |
| Sửa | `apps/mobile/src/features/containers/screens/ContainerDetailScreen.tsx` | Badge giai đoạn, thẻ checklist |

---

## Danh sách task

1. Logic workflow thuần trên web (`services/workflow.ts`) — TDD
2. Mapper workflow, `workflow.service`, API trouble case, kiểu lịch hẹn
3. `CommandResult.error` và kiểu trả về trong `AppContext`
4. Quyền duyệt vượt và route ghi
5. Điều hướng `stage`/`TROUBLE_CASE`, kiểu container, mapper container và hàng việc
6. `WorkflowStageChip`, cột và bộ lọc trong `ContainersView`, chip ở Inspector
7. `CheckpointChecklist` và tab "Chốt chặn" trong Inspector
8. `OverrideTroubleCaseDialog` và viết lại `TroubleGateView`
9. `CheckpointFailureBanner` và banner trong `GateInView`
10. Banner trong `GatePassView` (cấp phiếu và gate-out)
11. Lịch hẹn xe vào/ra và Release Order trong `GateSchedulingView`
12. `WorkflowStageTiles` trên Dashboard
13. Nhóm "Duyệt sự cố" trong `WorkQueueView`
14. `setting-definitions` và viết lại `SettingsView`
15. Mobile: `workflow-display` (test `.cjs`) và `workflow.api`
16. Mobile: màn hình `GateInBlocked` và điều hướng từ `GateInReceipt`
17. Mobile: `WorkflowChecklistCard` trong `ContainerDetailScreen`
18. Checkpoint cuối và kiểm tra thủ công trên trình duyệt

---

## Task 1: Logic workflow thuần trên web (`services/workflow.ts`)

**Files:**
- Create: `apps/web/src/services/workflow.ts`
- Test: `apps/web/src/services/workflow.test.ts`

Module này là nguồn duy nhất cho tên giai đoạn, nhãn tiếng Việt, kiểu DTO phía client và cách đọc lỗi 409 `CHECKPOINT_FAILED`. API bọc lỗi trong envelope `{ error: { code, message, details }, requestId }`: web `ApiError` giữ envelope ở `payload`, mobile `ApiError` giữ ở `body`. Hàm `parseCheckpointFailure` đọc được cả hai dạng và cả object lỗi trần.

- [ ] **Step 1: Viết test thất bại**

Tạo `apps/web/src/services/workflow.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '@icd/api-client';
import {
  CHECKPOINT_STAGE_LABELS,
  WORKFLOW_STAGES,
  apiErrorCode,
  apiErrorStatus,
  checkpointLabel,
  groupWorkQueue,
  isValidOverrideReason,
  isWorkflowStage,
  parseCheckpointFailure,
  toWorkflowStage,
  workflowErrorMessage,
  workflowStageLabel,
} from './workflow';

const blockedPayload = {
  error: {
    code: 'CHECKPOINT_FAILED',
    message: 'Container bị chặn tại chốt vào cổng',
    details: {
      stage: 'GATE_IN',
      failures: [
        { code: 'APPOINTMENT_MISSING', message: 'Không tìm thấy lịch hẹn', overridable: true, troubleCaseId: 'case-1' },
        { code: 'OPERATIONAL_HOLD', message: '', overridable: false, troubleCaseId: null },
      ],
    },
  },
  requestId: 'req-1',
};

test('workflow stage helpers', () => {
  assert.equal(WORKFLOW_STAGES.length, 7);
  assert.equal(isWorkflowStage('DAMAGED'), true);
  assert.equal(isWorkflowStage('CANCELLED'), false);
  assert.equal(toWorkflowStage('READY'), 'READY');
  assert.equal(toWorkflowStage(undefined), null);
  assert.equal(workflowStageLabel('UNDER_REPAIR'), 'Đang sửa');
  assert.equal(workflowStageLabel('PENDING'), null);
  assert.equal(checkpointLabel('REPAIR_PENDING'), 'Container hỏng chưa sửa xong');
  assert.equal(checkpointLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});

test('parseCheckpointFailure reads web ApiError payload', () => {
  const failure = parseCheckpointFailure(new ApiError('Container bị chặn tại chốt vào cổng', 409, blockedPayload));
  assert.ok(failure);
  assert.equal(failure.stage, 'GATE_IN');
  assert.equal(failure.message, 'Container bị chặn tại chốt vào cổng');
  assert.deepEqual(failure.failures, [
    { code: 'APPOINTMENT_MISSING', message: 'Không tìm thấy lịch hẹn', overridable: true, troubleCaseId: 'case-1' },
    { code: 'OPERATIONAL_HOLD', message: 'Container đang bị giữ (hold)', overridable: false, troubleCaseId: null },
  ]);
});

test('parseCheckpointFailure reads mobile-style body and bare envelope', () => {
  const mobile = parseCheckpointFailure({ status: 409, body: blockedPayload });
  assert.equal(mobile?.failures.length, 2);
  assert.equal(mobile?.failures[0]?.troubleCaseId, 'case-1');
  const bare = parseCheckpointFailure(blockedPayload.error);
  assert.equal(bare?.stage, 'GATE_IN');
});

test('parseCheckpointFailure rejects other errors', () => {
  assert.equal(parseCheckpointFailure(new Error('network')), null);
  assert.equal(parseCheckpointFailure(new ApiError('Conflict', 409, { error: { code: 'TROUBLE_CASE_OPEN' } })), null);
  assert.equal(
    parseCheckpointFailure({ body: { error: { code: 'CHECKPOINT_FAILED', details: { stage: 'YARD', failures: [{ code: 'X' }] } } } }),
    null,
  );
  assert.equal(
    parseCheckpointFailure({ body: { error: { code: 'CHECKPOINT_FAILED', details: { stage: 'GATE_OUT', failures: [] } } } }),
    null,
  );
  assert.equal(parseCheckpointFailure(null), null);
});

test('parseCheckpointFailure falls back to labels', () => {
  const failure = parseCheckpointFailure({
    code: 'CHECKPOINT_FAILED',
    details: { stage: 'GATE_PASS', failures: [{ code: 'RELEASE_ORDER_MISSING', overridable: true }] },
  });
  assert.equal(failure?.message, `Bị chặn tại chốt ${CHECKPOINT_STAGE_LABELS.GATE_PASS}`);
  assert.equal(failure?.failures[0]?.troubleCaseId, null);
  assert.equal(failure?.failures[0]?.message, 'Chưa có Release Order hợp lệ');
});

test('workflowErrorMessage maps workflow codes and 403', () => {
  const closed = new ApiError('x', 409, { error: { code: 'TROUBLE_CASE_CLOSED' } });
  assert.equal(apiErrorCode(closed), 'TROUBLE_CASE_CLOSED');
  assert.equal(apiErrorStatus(new ApiError('x', 403)), 403);
  assert.match(workflowErrorMessage(closed, 'fb'), /đã được xử lý/);
  assert.match(workflowErrorMessage(new ApiError('x', 422, { error: { code: 'CHECKPOINT_NOT_OVERRIDABLE' } }), 'fb'), /nguyên nhân gốc/);
  assert.match(workflowErrorMessage(new ApiError('x', 409, { error: { code: 'TROUBLE_CASE_OPEN' } }), 'fb'), /đang mở/);
  assert.match(workflowErrorMessage(new ApiError('x', 404, { error: { code: 'TROUBLE_CASE_NOT_FOUND' } }), 'fb'), /Không tìm thấy/);
  assert.equal(workflowErrorMessage(new ApiError('Forbidden', 403), 'fb'), 'Tài khoản chưa được cấp quyền cho thao tác này.');
  assert.equal(workflowErrorMessage(new ApiError('Forbidden', 403), 'fb', 'Chỉ quản lý được duyệt vượt.'), 'Chỉ quản lý được duyệt vượt.');
  assert.equal(workflowErrorMessage(new Error('Mất kết nối'), 'fb'), 'Mất kết nối');
  assert.equal(workflowErrorMessage('boom', 'fb'), 'fb');
});

test('override reason needs 10 to 1000 characters after trimming', () => {
  assert.equal(isValidOverrideReason('   ngắn   '), false);
  assert.equal(isValidOverrideReason('Xe đến sớm, đã xác nhận với hãng tàu'), true);
  assert.equal(isValidOverrideReason('x'.repeat(1001)), false);
});

test('groupWorkQueue splits trouble-case tasks and keeps order', () => {
  const { troubleTasks, otherTasks } = groupWorkQueue([
    { id: 'a', taskType: 'GATE_IN' },
    { id: 'b', taskType: 'TROUBLE_CASE' },
    { id: 'c', taskType: 'BILLING' },
  ]);
  assert.deepEqual(troubleTasks.map((task) => task.id), ['b']);
  assert.deepEqual(otherTasks.map((task) => task.id), ['a', 'c']);
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/services/workflow.test.ts`
Expected: FAIL, lỗi không tìm thấy module `./workflow`.

- [ ] **Step 3: Viết module**

Tạo `apps/web/src/services/workflow.ts`:

```ts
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
  RELEASED: 'Đã release',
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
  RELEASE_ORDER_MISSING: 'Chưa có Release Order hợp lệ',
  OUTBOUND_APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe ra',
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
```

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/services/workflow.test.ts`
Expected: PASS, 8 test.

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
File đã đổi: `apps/web/src/services/workflow.ts`, `apps/web/src/services/workflow.test.ts`.

---

## Task 2: Mapper workflow, `workflow.service`, API trouble case, kiểu lịch hẹn

**Files:**
- Create: `apps/web/src/services/mappers/workflow.mapper.ts`
- Test: `apps/web/src/services/mappers/workflow.mapper.test.ts`
- Create: `apps/web/src/services/api/workflow.service.ts`
- Modify: `apps/web/src/services/api/trouble-gate.service.ts`
- Modify: `apps/web/src/services/api/truck-appointments.service.ts`

- [ ] **Step 1: Viết test thất bại cho mapper**

Tạo `apps/web/src/services/mappers/workflow.mapper.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapStageSummaryDto, mapTroubleCaseDto, mapVisitWorkflowDto } from './workflow.mapper';

test('mapTroubleCaseDto fills defaults and actor names', () => {
  const mapped = mapTroubleCaseDto({
    id: 'case-1',
    containerVisitId: 'v1',
    stage: 'GATE_PASS',
    checkpointCode: 'REPAIR_PENDING',
    overridable: true,
    status: 'OVERRIDDEN',
    openedAt: '2026-12-09T01:00:00.000Z',
    openedBy: { id: 'u1', name: 'Nguyễn Văn A' },
    overriddenBy: { id: 'u2', fullName: 'Trần Quản Lý' },
    overrideReason: 'Khách cam kết sửa tại kho',
  });
  assert.equal(mapped.stage, 'GATE_PASS');
  assert.equal(mapped.status, 'OVERRIDDEN');
  assert.equal(mapped.truckVisitId, null);
  assert.equal(mapped.detailJson, null);
  assert.deepEqual(mapped.openedBy, { id: 'u1', fullName: 'Nguyễn Văn A' });
  assert.deepEqual(mapped.overriddenBy, { id: 'u2', fullName: 'Trần Quản Lý' });
  assert.equal(mapped.overrideReason, 'Khách cam kết sửa tại kho');
  assert.equal(mapped.resolvedAt, null);
  assert.equal(mapTroubleCaseDto(null).status, 'OPEN');
});

test('mapVisitWorkflowDto maps three stages and unknown values', () => {
  const workflow = mapVisitWorkflowDto({
    visitId: 'v1',
    stage: 'CANCELLED',
    hasOpenTroubleCase: false,
    checkpoints: {
      GATE_IN: [{ code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'Khớp lịch hẹn', overridable: true }],
      GATE_PASS: [{ code: 'REPAIR_PENDING', status: 'WEIRD', message: 'Chưa sửa', overridable: true, troubleCaseId: 'case-2' }],
    },
    troubleCases: [
      { id: 'case-2', containerVisitId: 'v1', stage: 'GATE_PASS', checkpointCode: 'REPAIR_PENDING', status: 'OPEN', overridable: true },
    ],
    openWorkInstructions: [{ id: 'wi-1', wiType: 'REPAIR', status: 'OPEN', createdAt: '2026-12-09T02:00:00.000Z' }],
    appointments: { in: { id: 'a1', direction: 'IN', status: 'COMPLETED', slotStart: 's', slotEnd: 'e' }, out: null },
    releaseOrder: { id: 'ro-1', referenceNumber: 'RO-001', status: 'AUTHORIZED' },
  });
  assert.equal(workflow.stage, null);
  assert.equal(workflow.hasOpenTroubleCase, true);
  assert.equal(workflow.checkpoints.GATE_IN[0]?.stage, 'GATE_IN');
  assert.equal(workflow.checkpoints.GATE_IN[0]?.troubleCaseId, null);
  assert.equal(workflow.checkpoints.GATE_PASS[0]?.status, 'FAIL');
  assert.equal(workflow.checkpoints.GATE_PASS[0]?.troubleCaseId, 'case-2');
  assert.deepEqual(workflow.checkpoints.GATE_OUT, []);
  assert.equal(workflow.appointments.in?.plateNumber, null);
  assert.equal(workflow.appointments.out, null);
  assert.equal(workflow.releaseOrder?.referenceNumber, 'RO-001');
  assert.equal(workflow.releaseOrder?.validUntil, null);
  assert.equal(workflow.openWorkInstructions[0]?.wiType, 'REPAIR');
});

test('mapStageSummaryDto zero-fills counts and parses numeric strings', () => {
  const summary = mapStageSummaryDto({ counts: { IN_YARD: 12, DAMAGED: '3' }, openTroubleCases: '2' });
  assert.equal(summary.counts.IN_YARD, 12);
  assert.equal(summary.counts.DAMAGED, 3);
  assert.equal(summary.counts.EXITED, 0);
  assert.equal(Object.keys(summary.counts).length, 7);
  assert.equal(summary.openTroubleCases, 2);
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/services/mappers/workflow.mapper.test.ts`
Expected: FAIL, không tìm thấy module `./workflow.mapper`.

- [ ] **Step 3: Viết mapper**

Tạo `apps/web/src/services/mappers/workflow.mapper.ts`:

```ts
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
```

- [ ] **Step 4: Chạy test mapper, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/services/mappers/workflow.mapper.test.ts`
Expected: PASS, 3 test.

- [ ] **Step 5: Tạo `workflow.service.ts`**

Tạo `apps/web/src/services/api/workflow.service.ts`:

```ts
import { apiClient } from './client';
import { unwrapData } from '../mappers/api-response.mapper';
import { mapStageSummaryDto, mapVisitWorkflowDto } from '../mappers/workflow.mapper';
import type { StageSummary, VisitWorkflow } from '../workflow';

export const workflowService = {
  async getVisitWorkflow(visitId: string, signal?: AbortSignal): Promise<VisitWorkflow> {
    const res = await apiClient.get<unknown>(`/containers/${encodeURIComponent(visitId)}/workflow`, { signal });
    return mapVisitWorkflowDto(unwrapData(res));
  },

  async getStageSummary(signal?: AbortSignal): Promise<StageSummary> {
    const res = await apiClient.get<unknown>('/workflow/stage-summary', { signal });
    return mapStageSummaryDto(unwrapData(res));
  },
};
```

- [ ] **Step 6: Thêm `overrideCase`, `recheckCase` vào `trouble-gate.service.ts`**

Trong `apps/web/src/services/api/trouble-gate.service.ts`, thay dòng import:

```ts
import { unwrapPage } from '../mappers/api-response.mapper';
```

bằng:

```ts
import { unwrapData, unwrapPage } from '../mappers/api-response.mapper';
import { mapTroubleCaseDto } from '../mappers/workflow.mapper';
import type { TroubleCaseDto } from '../workflow';
```

Tìm method `clearTroubleGate`. Thân method có dòng ``const res = await apiClient.request<unknown>({ method: 'PUT', url: `/containers/${visitId}/clear-trouble-gate`, data: {} });`` và kết thúc bằng `return res;` rồi `},`. Ngay sau dấu `},` đóng method đó, thêm hai method, cùng mức thụt lề với `clearTroubleGate`:

```ts
  async overrideCase(id: string, reason: string): Promise<TroubleCaseDto> {
    const res = await apiClient.post<unknown>(`/trouble-cases/${encodeURIComponent(id)}/override`, { reason: reason.trim() });
    return mapTroubleCaseDto(unwrapData(res));
  },

  async recheckCase(id: string): Promise<TroubleCaseDto> {
    const res = await apiClient.post<unknown>(`/trouble-cases/${encodeURIComponent(id)}/recheck`, {});
    return mapTroubleCaseDto(unwrapData(res));
  },
```

- [ ] **Step 7: Thêm chiều lịch hẹn vào `truck-appointments.service.ts`**

Trong `apps/web/src/services/api/truck-appointments.service.ts`:

1. Ngay trên dòng khai báo `AppointmentStatus` (dòng bắt đầu bằng `export type AppointmentStatus`), thêm:

```ts
export type AppointmentDirection = 'IN' | 'OUT';
```

2. Trong kiểu tham số query (khối có dòng `  status?: AppointmentStatus;`), ngay sau dòng đó thêm:

```ts
  direction?: AppointmentDirection;
```

3. Trong `CreateTruckAppointmentPayload`, ngay sau dòng `  notes?: string;` thêm:

```ts
  direction?: AppointmentDirection;
  releaseOrderId?: string;
```

Hàm `list(params)` đã truyền nguyên `params` vào `apiClient.get('/truck-appointments', { params })`, nên không phải sửa thân hàm.

- [ ] **Step 8: Checkpoint**

Run: `pnpm --filter @icd/web exec tsx --test "src/services/**/*.test.ts"` → PASS.
Run: `pnpm --filter @icd/web typecheck` → không lỗi.
File đã đổi: `services/mappers/workflow.mapper.ts`, `services/mappers/workflow.mapper.test.ts`, `services/api/workflow.service.ts`, `services/api/trouble-gate.service.ts`, `services/api/truck-appointments.service.ts`.

---
## Task 3: `CommandResult.error` và kiểu trả về trong `AppContext`

**Files:**
- Modify: `apps/web/src/services/api/operation.ts`
- Test: `apps/web/src/services/api/operation.test.ts`
- Modify: `apps/web/src/context/AppContext.tsx`

Hiện `command()` trong `AppContext` chỉ trả `{ success, message }`, nên component không đọc được `details.failures` của lỗi 409. Task này giữ lỗi gốc trong trường `error`.

- [ ] **Step 1: Viết test thất bại**

Nối vào cuối `apps/web/src/services/api/operation.test.ts`. File đã import `ApiError` từ `@icd/api-client` và đang dùng assert ở top-level:

```ts
const blockedError = new ApiError('Bị chặn tại chốt GATE_IN', 409, {
  error: { code: 'CHECKPOINT_FAILED', details: { stage: 'GATE_IN', failures: [] } },
});
const blocked = await executeOperation(
  async () => {
    throw blockedError;
  },
  async () => undefined,
);
assert.equal(blocked.success, false);
assert.equal(blocked.error, blockedError);
assert.equal(blocked.message, 'Bị chặn tại chốt GATE_IN');
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/services/api/operation.test.ts`
Expected: FAIL tại `assert.equal(blocked.error, blockedError)` (`undefined !== ApiError`).

- [ ] **Step 3: Sửa `operation.ts`**

1. Trong interface `CommandResult`, ngay sau dòng `  sent?: number;` thêm:

```ts
  error?: unknown;
```

2. Tìm nhánh trả về khi lỗi đã được xác nhận, có đoạn:

```ts
      rejectedBeforeCommit: status === 400 || status === 422,
      message: message || 'Không thể lưu thao tác. Kiểm tra kết nối backend.',
    };
```

Thêm `error,` ngay sau dòng `message: …` (giữ thụt lề 6 dấu cách). `error` là biến bắt được trong `catch` của `executeOperation`; nếu biến đó tên khác thì dùng đúng tên đó, ví dụ `error: err,`.

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/services/api/operation.test.ts`
Expected: PASS.

- [ ] **Step 5: Mở rộng kiểu trả về trong `AppContext.tsx`**

Trong interface của context (`apps/web/src/context/AppContext.tsx`), sửa ba chữ ký. Phần cài đặt bên dưới không phải đổi vì đã `return command(...)` hoặc trả `{ ...result, ... }`, nên `error` đi kèm sẵn.

1. Gate-in, đoạn:

```ts
    conditionNotes?: string;
  }) => Promise<{ success: boolean; message: string }>;
```

đổi thành:

```ts
    conditionNotes?: string;
  }) => Promise<{ success: boolean; message: string; error?: unknown }>;
```

2. Cấp gate pass, dòng:

```ts
  }) => Promise<{ success: boolean; message: string; gatePass?: GatePass }>;
```

đổi thành:

```ts
  }) => Promise<{ success: boolean; message: string; gatePass?: GatePass; error?: unknown }>;
```

3. Gate-out, dòng:

```ts
  scanAndGateOut: (qrToken: string, expectedVisitId: string) => Promise<{ success: boolean; message: string; containerNumber?: string }>;
```

đổi thành:

```ts
  scanAndGateOut: (qrToken: string, expectedVisitId: string) => Promise<{ success: boolean; message: string; containerNumber?: string; error?: unknown }>;
```

Nếu typecheck báo một trong ba hàm cài đặt dựng object trả về thủ công (không spread `result`), thêm `error: result.error` vào object đó.

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
Run: `pnpm --filter @icd/web exec tsx --test src/services/api/operation.test.ts` → PASS.
File đã đổi: `services/api/operation.ts`, `services/api/operation.test.ts`, `context/AppContext.tsx`.

---

## Task 4: Quyền duyệt vượt và route ghi

**Files:**
- Modify: `apps/web/src/services/permissions.ts`
- Test: `apps/web/src/services/permissions.test.ts`
- Modify: `apps/web/src/services/write-permissions.ts`
- Create: `apps/web/src/services/write-permissions.test.ts`

- [ ] **Step 1: Viết test thất bại**

1. Trong `apps/web/src/services/permissions.test.ts`, đổi dòng:

```ts
import { canAccessWebTab } from './permissions';
```

thành:

```ts
import { canAccessWebTab, canOverrideTroubleCase } from './permissions';
```

và nối vào cuối file:

```ts
assert.equal(canOverrideTroubleCase({ permissionCodes: ['trouble_gate.override'] }), true);
assert.equal(canOverrideTroubleCase({ permissionCodes: ['container.update'] }), false);
assert.equal(canOverrideTroubleCase({ permissionCodes: ['*'] }), true);
assert.equal(canOverrideTroubleCase({}), false);
```

2. Tạo `apps/web/src/services/write-permissions.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requiredWritePermission } from './write-permissions';

test('trouble-case write routes need the matching permission', () => {
  assert.equal(requiredWritePermission('/trouble-cases/case-1/override', 'POST'), 'trouble_gate.override');
  assert.equal(requiredWritePermission('/trouble-cases/case-1/recheck', 'POST'), 'container.update');
  assert.equal(requiredWritePermission('/truck-appointments', 'POST'), 'truck_appointment.manage');
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/services/permissions.test.ts src/services/write-permissions.test.ts`
Expected: FAIL (`canOverrideTroubleCase` chưa có; route `/trouble-cases/...` trả giá trị khác).

- [ ] **Step 3: Cài đặt**

1. Nối vào cuối `apps/web/src/services/permissions.ts`:

```ts
export const TROUBLE_GATE_OVERRIDE_PERMISSION = 'trouble_gate.override';

export function canOverrideTroubleCase(user: Parameters<typeof hasWebPermission>[0]): boolean {
  return hasWebPermission(user, TROUBLE_GATE_OVERRIDE_PERMISSION);
}
```

2. Trong `apps/web/src/services/write-permissions.ts`, ngay sau dòng:

```ts
  ["POST", "/truck-appointments/:id/cancel", "truck_appointment.manage"],
```

thêm:

```ts
  ["POST", "/trouble-cases/:id/override", "trouble_gate.override"],
  ["POST", "/trouble-cases/:id/recheck", "container.update"],
```

Không chạy script đồng bộ/audit quyền: inventory của script đã cũ và sẽ ghi đè danh sách sửa tay.

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/services/permissions.test.ts src/services/write-permissions.test.ts`
Expected: PASS.

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
File đã đổi: `services/permissions.ts`, `services/permissions.test.ts`, `services/write-permissions.ts`, `services/write-permissions.test.ts`.

---

## Task 5: Điều hướng `stage`/`TROUBLE_CASE`, kiểu container, mapper container và hàng việc

**Files:**
- Modify: `apps/web/src/navigation.ts`
- Modify: `apps/web/src/types.ts`
- Modify: `apps/web/src/services/mappers/icd-view.mapper.ts`
- Modify: `apps/web/src/services/mappers/live-view.mapper.ts`
- Create: `apps/web/src/workflow-navigation.test.ts`

Test để ở file mới `workflow-navigation.test.ts`, không nối vào `navigation.test.ts`, để tránh import trùng khi plan 03 cũng sửa file đó.

- [ ] **Step 1: Viết test thất bại**

Tạo `apps/web/src/workflow-navigation.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeDestination, taskDestination } from './navigation';
import { mapContainerVisitDto } from './services/mappers/icd-view.mapper';
import { mapLiveCollections } from './services/mappers/live-view.mapper';

test('stage and visitId context keys are serialized into the URL', () => {
  assert.equal(makeDestination('containers', undefined, { stage: 'DAMAGED' }), '/app/containers?stage=DAMAGED');
  assert.equal(makeDestination('trouble-gate', undefined, { visitId: 'v1' }), '/app/trouble-gate?visitId=v1');
});

test('TROUBLE_CASE task opens the trouble gate for its visit', () => {
  const destination = taskDestination({
    id: 't1',
    taskType: 'TROUBLE_CASE',
    containerVisitId: 'v1',
  } as unknown as Parameters<typeof taskDestination>[0]);
  assert.equal(destination.tab, 'trouble-gate');
  assert.equal(destination.context?.visitId, 'v1');
});

test('live work queue keeps TROUBLE_CASE tasks for managers', () => {
  const collections = mapLiveCollections(
    {
      workQueue: [
        {
          id: 't1',
          type: 'TROUBLE_CASE',
          entityType: 'TROUBLE_CASE',
          entityId: 'case-1',
          metadata: { containerVisitId: 'v1' },
        },
      ],
    } as unknown as Parameters<typeof mapLiveCollections>[0],
    'ADMIN',
  );
  const task = collections.workQueue[0];
  assert.ok(task);
  assert.equal(task.taskType, 'TROUBLE_CASE');
  assert.equal(task.containerVisitId, 'v1');
  assert.deepEqual(task.roles, ['MANAGER', 'ADMIN']);
});

test('container list rows carry workflow stage and open trouble flag', () => {
  const visit = mapContainerVisitDto({ freeDays: 0, workflowStage: 'UNDER_REPAIR', hasOpenTroubleCase: true });
  assert.equal(visit.workflowStage, 'UNDER_REPAIR');
  assert.equal(visit.hasOpenTroubleCase, true);
  const cancelled = mapContainerVisitDto({ freeDays: 0, workflowStage: 'CANCELLED' });
  assert.equal(cancelled.workflowStage, null);
  assert.equal(cancelled.hasOpenTroubleCase, false);
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/workflow-navigation.test.ts`
Expected: FAIL. Hai test cuối và test `TROUBLE_CASE` fail vì chưa có code; test đầu có thể đã đạt nếu `makeDestination` đã ghi mọi key của context.

- [ ] **Step 3: Sửa `types.ts`**

1. Thêm ở đầu `apps/web/src/types.ts` (file chưa có import nào):

```ts
import type { WorkflowStage } from './services/workflow';
```

2. Trong interface `ContainerVisit`, đoạn duy nhất:

```ts
  freeDays?: number;
  notes?: string;
}
```

đổi thành:

```ts
  freeDays?: number;
  notes?: string;
  workflowStage?: WorkflowStage | null;
  hasOpenTroubleCase?: boolean;
}
```

3. Trong union `TaskType`, đoạn:

```ts
  | 'REPAIR'
  | 'RELEASE_ORDER';
```

đổi thành:

```ts
  | 'REPAIR'
  | 'RELEASE_ORDER'
  | 'TROUBLE_CASE';
```

- [ ] **Step 4: Sửa `icd-view.mapper.ts`**

1. Thêm import ngay dưới khối `import { … } from './api-response.mapper';`:

```ts
import { toWorkflowStage } from '../workflow';
```

2. Trong hàm map container visit, đoạn cuối object trả về:

```ts
    notes: asOptionalString(dto?.notes ?? dto?.cargoDescription ?? houseBl?.cargoDescription),
  };
}
```

đổi thành:

```ts
    notes: asOptionalString(dto?.notes ?? dto?.cargoDescription ?? houseBl?.cargoDescription),
    workflowStage: toWorkflowStage(dto?.workflowStage),
    hasOpenTroubleCase: dto?.hasOpenTroubleCase === true,
  };
}
```

- [ ] **Step 5: Sửa `live-view.mapper.ts`**

1. Trong bảng vai trò theo loại task, dòng:

```ts
  BILLING: ['OPERATOR'], HANDOVER_REVIEW: ['OPERATOR', 'MANAGER'],
```

đổi thành:

```ts
  BILLING: ['OPERATOR'], HANDOVER_REVIEW: ['OPERATOR', 'MANAGER'], TROUBLE_CASE: ['MANAGER', 'ADMIN'],
```

2. Trong danh sách loại task được nhận, đoạn:

```ts
['GATE_IN', 'YARD_ASSIGN', 'YARD_OPERATIONS', 'BILLING', 'GATE_OUT', 'HANDOVER_REVIEW'],
```

đổi thành:

```ts
['GATE_IN', 'YARD_ASSIGN', 'YARD_OPERATIONS', 'BILLING', 'GATE_OUT', 'HANDOVER_REVIEW', 'TROUBLE_CASE'],
```

Mapper đã lấy `containerVisitId` từ `metadata.containerVisitId`, nên không phải đổi gì thêm.

- [ ] **Step 6: Sửa `navigation.ts`**

1. Trong interface `NavigationContext`, ngay sau dòng `  workInstructionId?: string;` thêm:

```ts
  stage?: string;
```

2. Trong `taskDestination`, ngay trước dòng bắt đầu bằng `  if (task.taskType === 'HANDOVER_REVIEW') return { tab: 'handovers',` thêm:

```ts
  if (task.taskType === 'TROUBLE_CASE') return { tab: 'trouble-gate', context: { visitId: task.containerVisitId || undefined } };
```

Không đổi dòng import `NavTabId` ở đầu file.

- [ ] **Step 7: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/workflow-navigation.test.ts`
Expected: PASS, 4 test.

- [ ] **Step 8: Checkpoint**

Run: `pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` → PASS.
Run: `pnpm --filter @icd/web typecheck` → không lỗi. Nếu typecheck báo `Record<TaskType, …>` ở file khác thiếu key `TROUBLE_CASE` (ví dụ bảng nhãn hoặc icon task), thêm key đó với nhãn `'Duyệt sự cố'` hoặc icon `AlertTriangle`.
File đã đổi: `navigation.ts`, `types.ts`, `services/mappers/icd-view.mapper.ts`, `services/mappers/live-view.mapper.ts`, `workflow-navigation.test.ts`.

---
## Task 6: `WorkflowStageChip`, cột và bộ lọc trong `ContainersView`, chip ở Inspector

**Files:**
- Create: `apps/web/src/components/WorkflowStageChip.tsx`
- Test: `apps/web/src/components/WorkflowStageChip.render.test.tsx`
- Modify: `apps/web/src/components/ContainersView.tsx`
- Modify: `apps/web/src/components/ContainerInspector.tsx`

Theo spec §12: visit `CANCELLED` không có chip (API trả `workflowStage: null`), nên chip trả `null` khi giai đoạn không hợp lệ.

- [ ] **Step 1: Viết render test thất bại**

Tạo `apps/web/src/components/WorkflowStageChip.render.test.tsx`:

```tsx
import React from 'react';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkflowStageChip } from './WorkflowStageChip';

test('renders label and stage attribute', () => {
  const html = renderToStaticMarkup(<WorkflowStageChip stage="DAMAGED" />);
  assert.match(html, /data-testid="workflow-stage-chip"/);
  assert.match(html, /data-stage="DAMAGED"/);
  assert.match(html, />Hỏng<\/span>/);
  assert.doesNotMatch(html, /workflow-stage-alert/);
});

test('renders open trouble dot with screen-reader text', () => {
  const html = renderToStaticMarkup(<WorkflowStageChip stage="UNDER_REPAIR" hasOpenTroubleCase />);
  assert.match(html, /data-testid="workflow-stage-alert"/);
  assert.match(html, /có sự cố mở/);
  assert.match(html, /Đang sửa/);
});

test('renders nothing for unknown or cancelled stage', () => {
  assert.equal(renderToStaticMarkup(<WorkflowStageChip stage="CANCELLED" />), '');
  assert.equal(renderToStaticMarkup(<WorkflowStageChip stage={null} hasOpenTroubleCase />), '');
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/components/WorkflowStageChip.render.test.tsx`
Expected: FAIL, không tìm thấy module `./WorkflowStageChip`.

- [ ] **Step 3: Viết component**

Tạo `apps/web/src/components/WorkflowStageChip.tsx`:

```tsx
import { WORKFLOW_STAGE_LABELS, WORKFLOW_STAGE_TONES, toWorkflowStage } from '../services/workflow';

interface WorkflowStageChipProps {
  stage?: string | null;
  hasOpenTroubleCase?: boolean;
  size?: 'sm' | 'md';
}

export function WorkflowStageChip({ stage, hasOpenTroubleCase = false, size = 'sm' }: WorkflowStageChipProps) {
  const known = toWorkflowStage(stage);
  if (!known) return null;
  const label = WORKFLOW_STAGE_LABELS[known];
  const sizing = size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';
  return (
    <span
      data-testid="workflow-stage-chip"
      data-stage={known}
      title={hasOpenTroubleCase ? `${label} – có sự cố chốt chặn đang mở` : label}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-semibold ${sizing} ${WORKFLOW_STAGE_TONES[known]}`}
    >
      {hasOpenTroubleCase ? (
        <span data-testid="workflow-stage-alert" aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-red-500" />
      ) : null}
      {label}
      {hasOpenTroubleCase ? <span className="sr-only"> – có sự cố mở</span> : null}
    </span>
  );
}
```

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/components/WorkflowStageChip.render.test.tsx`
Expected: PASS, 3 test.

- [ ] **Step 5: Gắn chip và bộ lọc giai đoạn vào `ContainersView.tsx`**

`parseDestination` của App bỏ key `stage`, nhưng `useViewQueryState` đọc thẳng `location.search`, nên link `/app/containers?stage=DAMAGED` từ Dashboard vẫn áp dụng được bộ lọc.

1. Ngay sau dòng `import { ContainerInspector } from './ContainerInspector';` thêm:

```tsx
import { WorkflowStageChip } from './WorkflowStageChip';
import { WORKFLOW_STAGES, WORKFLOW_STAGE_LABELS, isWorkflowStage } from '../services/workflow';
```

2. Ngay sau dòng:

```tsx
const [stateFilter, setStateFilter] = useViewQueryState('containers', 'state', 'ALL');
```

thêm:

```tsx
const [stageFilter, setStageFilter] = useViewQueryState('containers', 'stage', 'ALL');
const activeStage = isWorkflowStage(stageFilter) ? stageFilter : 'ALL';
```

(giữ cùng mức thụt lề với dòng `stateFilter`).

3. Trong object `currentFilter`, ngay sau dòng `    state: stateFilter,` thêm:

```tsx
    stage: stageFilter,
```

4. Trong hàm `applyFilter`, ngay sau dòng gọi `setStateFilter(...)`, thêm một dòng `setStageFilter(...)` đọc key `stage` từ cùng biến mà dòng `setStateFilter(...)` đang đọc, mặc định `'ALL'`. Ví dụ nếu dòng hiện có là `setStateFilter(filter.state ?? 'ALL');` thì thêm:

```tsx
    setStageFilter(typeof filter.stage === 'string' ? filter.stage : 'ALL');
```

5. Trong hàm lọc danh sách, ngay sau dòng:

```tsx
if (stateFilter !== 'ALL' && v.state !== stateFilter) return false;
```

thêm:

```tsx
if (activeStage !== 'ALL' && v.workflowStage !== activeStage) return false;
```

Nếu đoạn lọc nằm trong `useMemo`, thêm `activeStage` vào mảng dependency của `useMemo` đó.

6. Thêm select lọc giai đoạn ngay sau đoạn đóng của select trạng thái:

```tsx
          <option value="EXITED">Exited (Đã ra cổng)</option>
          </select>
```

Select mới dùng **đúng chuỗi `className`** của select trạng thái ngay phía trên (chép nguyên). Nếu `onChange` của select trạng thái còn gọi hàm khác (ví dụ `setPage(1)`), gọi giống vậy:

```tsx
          <select
            aria-label="Lọc giai đoạn luồng"
            value={activeStage}
            onChange={(e) => setStageFilter(e.target.value)}
            className="<chép className của select trạng thái>"
          >
            <option value="ALL">Tất cả giai đoạn</option>
            {WORKFLOW_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {WORKFLOW_STAGE_LABELS[stage]}
              </option>
            ))}
          </select>
```

7. Đổi prop:

```tsx
filtered={!!searchTerm || stateFilter !== 'ALL' || hasBlockerOnly}
```

thành:

```tsx
filtered={!!searchTerm || stateFilter !== 'ALL' || activeStage !== 'ALL' || hasBlockerOnly}
```

8. Trong handler `onClear`, ngay sau `setStateFilter('ALL');` thêm `setStageFilter('ALL');`.

9. Trong dòng bảng, thay ô:

```tsx
<td className="py-3 px-4">{getStateBadge(v.state)}</td>
```

bằng:

```tsx
<td className="py-3 px-4">
  <div className="flex flex-wrap items-center gap-1.5">
    {getStateBadge(v.state)}
    <WorkflowStageChip stage={v.workflowStage} hasOpenTroubleCase={v.hasOpenTroubleCase} />
  </div>
</td>
```

Bộ lọc giai đoạn chạy phía client trên các dòng đã tải (giống bộ lọc trạng thái hiện có).

- [ ] **Step 6: Chip ở header của `ContainerInspector.tsx`**

1. Thêm import cạnh các import component khác:

```tsx
import { WorkflowStageChip } from './WorkflowStageChip';
```

2. Ngay sau dòng `            {stateBadge(visit.state)}` thêm:

```tsx
            <WorkflowStageChip stage={visit.workflowStage} hasOpenTroubleCase={visit.hasOpenTroubleCase} size="md" />
```

- [ ] **Step 7: Checkpoint**

Run: `pnpm --filter @icd/web exec tsx --test src/components/WorkflowStageChip.render.test.tsx` → PASS.
Run: `pnpm --filter @icd/web typecheck` → không lỗi.
File đã đổi: `components/WorkflowStageChip.tsx`, `components/WorkflowStageChip.render.test.tsx`, `components/ContainersView.tsx`, `components/ContainerInspector.tsx`.

---

## Task 7: `CheckpointChecklist` và tab "Chốt chặn" trong Inspector

**Files:**
- Create: `apps/web/src/components/CheckpointChecklist.tsx`
- Modify: `apps/web/src/components/ContainerInspector.tsx`

Inspector rộng `w-96`, chữ `text-xs`, nên checklist dùng bố cục gọn: một khối cho mỗi chốt (Vào cổng, Cấp phiếu ra, Ra cổng), mỗi kết quả một dòng có icon trạng thái.

- [ ] **Step 1: Viết component**

Tạo `apps/web/src/components/CheckpointChecklist.tsx`:

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, MinusCircle, RefreshCw, RotateCw, ShieldCheck, XCircle } from 'lucide-react';
import { troubleGateService } from '../services/api/trouble-gate.service';
import { workflowService } from '../services/api/workflow.service';
import {
  CHECKPOINT_STAGES,
  CHECKPOINT_STAGE_LABELS,
  CHECKPOINT_STATUS_LABELS,
  checkpointLabel,
  workflowErrorMessage,
  type AppointmentSummary,
  type CheckpointStatus,
  type VisitWorkflow,
} from '../services/workflow';
import { WorkflowStageChip } from './WorkflowStageChip';

const STATUS_ICON: Record<CheckpointStatus, typeof CheckCircle2> = {
  PASS: CheckCircle2,
  FAIL: XCircle,
  OVERRIDDEN: ShieldCheck,
  SKIPPED: MinusCircle,
};

const STATUS_TONE: Record<CheckpointStatus, string> = {
  PASS: 'text-emerald-600',
  FAIL: 'text-red-600',
  OVERRIDDEN: 'text-violet-600',
  SKIPPED: 'text-slate-400',
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN');
}

function appointmentText(appointment: AppointmentSummary | null): string {
  if (!appointment) return 'Chưa có';
  const plate = appointment.plateNumber ? ` · ${appointment.plateNumber}` : '';
  return `${formatDateTime(appointment.slotStart)} · ${appointment.status}${plate}`;
}

interface CheckpointChecklistProps {
  visitId: string;
  canRecheck: boolean;
}

export function CheckpointChecklist({ visitId, canRecheck }: CheckpointChecklistProps) {
  const [workflow, setWorkflow] = useState<VisitWorkflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rechecking, setRechecking] = useState(false);
  const ticket = useRef(0);

  const load = useCallback(async () => {
    const current = ++ticket.current;
    setLoading(true);
    setError('');
    try {
      const next = await workflowService.getVisitWorkflow(visitId);
      if (current === ticket.current) setWorkflow(next);
    } catch (err) {
      if (current === ticket.current) setError(workflowErrorMessage(err, 'Không tải được chốt chặn của container.'));
    } finally {
      if (current === ticket.current) setLoading(false);
    }
  }, [visitId]);

  useEffect(() => {
    setWorkflow(null);
    setNotice('');
    void load();
    return () => {
      ticket.current += 1;
    };
  }, [load]);

  const openCases = workflow ? workflow.troubleCases.filter((item) => item.status === 'OPEN') : [];

  const recheck = async () => {
    if (openCases.length === 0) return;
    setRechecking(true);
    setError('');
    setNotice('');
    const results = await Promise.allSettled(openCases.map((item) => troubleGateService.recheckCase(item.id)));
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    const resolved = results.filter((result) => result.status === 'fulfilled' && result.value.status === 'RESOLVED').length;
    await load();
    setRechecking(false);
    if (rejected.length > 0) setError(workflowErrorMessage(rejected[0]?.reason, 'Không kiểm tra lại được chốt chặn.'));
    setNotice(`Kiểm tra lại ${results.length} sự cố: ${resolved} đã đạt, ${results.length - resolved - rejected.length} vẫn bị chặn.`);
  };

  if (loading && !workflow) {
    return <div className="py-6 text-center text-slate-400">Đang tải chốt chặn…</div>;
  }

  if (!workflow) {
    return (
      <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
        <p>{error || 'Không tải được chốt chặn của container.'}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-red-300 bg-white px-2 py-1 font-semibold hover:bg-red-50"
        >
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="checkpoint-checklist">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-600">Giai đoạn</span>
          {workflow.stage ? (
            <WorkflowStageChip stage={workflow.stage} hasOpenTroubleCase={workflow.hasOpenTroubleCase} />
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {canRecheck && openCases.length > 0 ? (
            <button
              type="button"
              disabled={rechecking}
              onClick={() => void recheck()}
              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              <RotateCw className={`h-3 w-3 ${rechecking ? 'animate-spin' : ''}`} aria-hidden="true" />
              {rechecking ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Tải lại chốt chặn"
            disabled={loading}
            onClick={() => void load()}
            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {notice ? (
        <p className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-emerald-700">{notice}</p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-red-700">
          {error}
        </p>
      ) : null}

      {CHECKPOINT_STAGES.map((stage) => {
        const results = workflow.checkpoints[stage];
        return (
          <section key={stage} className="rounded-lg border border-slate-200">
            <h4 className="border-b border-slate-100 bg-slate-50 px-2 py-1.5 font-bold text-slate-700">
              {CHECKPOINT_STAGE_LABELS[stage]}
            </h4>
            {results.length === 0 ? (
              <p className="px-2 py-2 text-slate-400">Không có chốt nào áp dụng.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {results.map((result) => {
                  const Icon = STATUS_ICON[result.status];
                  const troubleCase = result.troubleCaseId
                    ? workflow.troubleCases.find((item) => item.id === result.troubleCaseId)
                    : undefined;
                  return (
                    <li key={`${stage}-${result.code}`} className="flex gap-2 px-2 py-2">
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${STATUS_TONE[result.status]}`} aria-hidden="true" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-semibold text-slate-800">{checkpointLabel(result.code)}</span>
                          <span className={`font-semibold ${STATUS_TONE[result.status]}`}>
                            {`· ${CHECKPOINT_STATUS_LABELS[result.status]}`}
                          </span>
                          {result.status === 'FAIL' && !result.overridable ? (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                              Cần xử lý gốc
                            </span>
                          ) : null}
                        </div>
                        {result.message ? <p className="text-slate-500">{result.message}</p> : null}
                        {troubleCase?.status === 'OVERRIDDEN' && troubleCase.overrideReason ? (
                          <p className="text-violet-700">
                            {`Duyệt vượt bởi ${troubleCase.overriddenBy?.fullName ?? 'quản lý'} lúc ${formatDateTime(troubleCase.overriddenAt)}: ${troubleCase.overrideReason}`}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-slate-200 p-2">
        <dt className="text-slate-500">Lịch hẹn vào</dt>
        <dd className="text-slate-800">{appointmentText(workflow.appointments.in)}</dd>
        <dt className="text-slate-500">Lịch hẹn ra</dt>
        <dd className="text-slate-800">{appointmentText(workflow.appointments.out)}</dd>
        <dt className="text-slate-500">Release Order</dt>
        <dd className="text-slate-800">
          {workflow.releaseOrder
            ? `${workflow.releaseOrder.referenceNumber ?? workflow.releaseOrder.id} · ${workflow.releaseOrder.status}`
            : 'Chưa có'}
        </dd>
        <dt className="text-slate-500">Lệnh công việc mở</dt>
        <dd className="text-slate-800">
          {workflow.openWorkInstructions.length === 0
            ? 'Không có'
            : workflow.openWorkInstructions.map((item) => item.wiType).join(', ')}
        </dd>
      </dl>
    </div>
  );
}
```

- [ ] **Step 2: Thêm tab "Chốt chặn" vào `ContainerInspector.tsx`**

1. Thêm import cạnh import `WorkflowStageChip` (Task 6):

```tsx
import { CheckpointChecklist } from './CheckpointChecklist';
```

Inspector phải có `currentUser` (từ `useApp()`) và `hasWebPermission` (từ `../services/permissions`). Nếu file chưa có, thêm `import { hasWebPermission } from '../services/permissions';` và `const { currentUser } = useApp();` ở đầu thân component, cùng chỗ với các hook khác.

2. Đổi dòng:

```tsx
type InspectorTab = 'INFO' | 'EVENTS' | 'HOLDS' | 'BILLING' | 'YARD' | 'DAMAGES';
```

thành:

```tsx
type InspectorTab = 'INFO' | 'EVENTS' | 'HOLDS' | 'BILLING' | 'YARD' | 'DAMAGES' | 'WORKFLOW';
```

3. Trong mảng tab, ngay sau dòng `    { id: 'DAMAGES', label: 'Hư hỏng' },` thêm:

```tsx
    { id: 'WORKFLOW', label: 'Chốt chặn' },
```

4. Ngay trước comment mở khối tab hư hỏng (dòng bắt đầu bằng `        {/* ── DAMAGES`), thêm:

```tsx
        {tab === 'WORKFLOW' && (
          <CheckpointChecklist visitId={visit.id} canRecheck={hasWebPermission(currentUser, 'container.update')} />
        )}
```

Nếu biến state tab trong Inspector không tên `tab`, dùng đúng tên mà các khối `{xxx === 'DAMAGES' && …}` đang dùng.

- [ ] **Step 3: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
Run: `pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` → PASS.
File đã đổi: `components/CheckpointChecklist.tsx`, `components/ContainerInspector.tsx`.

---
## Task 8: Dialog duyệt vượt và màn `TroubleGateView` có chốt chặn

**Files:**
- Create: `apps/web/src/components/OverrideTroubleCaseDialog.tsx`
- Modify (thay toàn bộ nội dung): `apps/web/src/components/TroubleGateView.tsx`

Theo spec §11: mỗi visit trong Cổng sự cố liệt kê các sự cố chốt chặn đang mở (`openCases` từ `GET /trouble-gate`). Quản lý có `trouble_gate.override` duyệt vượt từng sự cố, kèm lý do ≥ 10 ký tự. Chốt không duyệt vượt được (`overridable=false`, ví dụ hold) chỉ có nút "Kiểm tra lại". Nút "Giải quyết" của cổng bị khóa khi còn sự cố mở (API cũng trả `TROUBLE_CASE_OPEN`).

Màn nhận container mục tiêu qua query `?visitId=` (link từ banner chặn ở cổng và từ Work Queue), đọc từ `ViewQueryContext` nên không phải sửa `App.tsx`.

- [ ] **Step 1: Tạo `OverrideTroubleCaseDialog.tsx`**

Parent mount dialog với `key` là id sự cố, nên state lý do tự reset khi đổi sự cố.

```tsx
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ModalOverlay } from './ModalOverlay';
import {
  CHECKPOINT_STAGE_LABELS,
  OVERRIDE_REASON_MAX_LENGTH,
  OVERRIDE_REASON_MIN_LENGTH,
  checkpointLabel,
  isValidOverrideReason,
  type TroubleCaseDto,
} from '../services/workflow';

interface OverrideTroubleCaseDialogProps {
  troubleCase: TroubleCaseDto;
  containerNumber: string;
  pending: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN');
}

export function OverrideTroubleCaseDialog({
  troubleCase,
  containerNumber,
  pending,
  error,
  onCancel,
  onConfirm,
}: OverrideTroubleCaseDialogProps) {
  const [reason, setReason] = useState('');
  const trimmedLength = reason.trim().length;
  const valid = isValidOverrideReason(reason);
  const counter =
    trimmedLength < OVERRIDE_REASON_MIN_LENGTH
      ? `Còn thiếu ${OVERRIDE_REASON_MIN_LENGTH - trimmedLength} ký tự`
      : `${trimmedLength}/${OVERRIDE_REASON_MAX_LENGTH} ký tự`;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || pending) return;
    onConfirm(reason.trim());
  };

  return (
    <ModalOverlay
      aria-labelledby="override-case-title"
      pending={pending}
      onClose={() => {
        if (!pending) onCancel();
      }}
      className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
    >
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 text-xs shadow-xl"
      >
        <h3 id="override-case-title" className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <ShieldCheck className="h-4 w-4 text-violet-600" aria-hidden="true" />
          Duyệt vượt chốt chặn
        </h3>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-slate-500">Container</dt>
          <dd className="font-semibold text-slate-800">{containerNumber}</dd>
          <dt className="text-slate-500">Chốt</dt>
          <dd className="font-semibold text-slate-800">{checkpointLabel(troubleCase.checkpointCode)}</dd>
          <dt className="text-slate-500">Tại</dt>
          <dd className="text-slate-800">{CHECKPOINT_STAGE_LABELS[troubleCase.stage]}</dd>
          <dt className="text-slate-500">Mở lúc</dt>
          <dd className="text-slate-800">
            {`${formatDateTime(troubleCase.openedAt)}${troubleCase.openedBy ? ` · ${troubleCase.openedBy.fullName}` : ''}`}
          </dd>
        </dl>

        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
          Duyệt vượt chỉ áp dụng cho một lần đi qua chốt này. Lý do và người duyệt được ghi vào nhật ký sự kiện của
          container.
        </p>

        <div className="space-y-1">
          <label htmlFor="override-case-reason" className="font-semibold text-slate-700">
            Lý do duyệt vượt
          </label>
          <textarea
            id="override-case-reason"
            value={reason}
            maxLength={OVERRIDE_REASON_MAX_LENGTH}
            rows={4}
            disabled={pending}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ví dụ: Khách hàng đã gửi lịch hẹn qua email, điều độ xác nhận cho vào."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50"
          />
          <p className={valid ? 'text-slate-400' : 'text-amber-700'}>{counter}</p>
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={!valid || pending}
            className="rounded-lg bg-violet-600 px-3 py-2 font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {pending ? 'Đang duyệt…' : 'Xác nhận duyệt vượt'}
          </button>
        </div>
      </form>
    </ModalOverlay>
  );
}
```

Nếu tsconfig không cho dùng namespace `React` toàn cục mà không import (lỗi `Cannot find namespace 'React'`), đổi dòng import đầu thành `import React, { useState } from 'react';`.

- [ ] **Step 2: Thay toàn bộ `TroubleGateView.tsx`**

Bản mới giữ nguyên các phần cũ: bảng, màu hold, nút "Ưu tiên", điều phối hàng loạt, modal xác nhận "Giải quyết", thông điệp và quyền truy cập. Phần thêm vào:
- cột "Chốt chặn";
- dialog duyệt vượt;
- nút "Kiểm tra lại";
- làm nổi bật dòng mục tiêu theo `?visitId=`.

Mọi hook nằm trước lệnh `return` sớm khi không có quyền.

```tsx
import React, { useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle, RefreshCw, Flag, RotateCw, ShieldCheck } from 'lucide-react';
import { troubleGateService } from '../services/api/trouble-gate.service';
import { useApp } from '../context/AppContext';
import { ViewQueryContext } from '../context/useViewQueryState';
import { hasWebPermission, canAccessWebTab, canOverrideTroubleCase } from '../services/permissions';
import { mapTroubleCaseDto } from '../services/mappers/workflow.mapper';
import {
  CHECKPOINT_STAGE_LABELS,
  apiErrorCode,
  checkpointLabel,
  workflowErrorMessage,
  type TroubleCaseDto,
} from '../services/workflow';
import { ModalOverlay } from './ModalOverlay';
import { OverrideTroubleCaseDialog } from './OverrideTroubleCaseDialog';

type HoldType = 'CUSTOMS' | 'SHIPPING_LINE' | 'DAMAGE' | 'SECURITY' | 'DOCUMENT' | 'OTHER';

interface TroubleGateBase {
  id: string;
  troubleGateAt: string;
  priorityFlag?: boolean;
  dispatched?: boolean;
  container?: { containerNumber: string };
  truckVisitLinks?: { truckVisit: { plateNumber?: string; transporter?: { name?: string } } }[];
  operationalHolds?: { holdType: HoldType }[];
}

interface RawTroubleGateRecord extends TroubleGateBase {
  openCases?: unknown;
}

interface TroubleGateRecord extends TroubleGateBase {
  openCases: TroubleCaseDto[];
}

interface OverrideTarget {
  troubleCase: TroubleCaseDto;
  containerNumber: string;
}

const HOLD_LABEL: Record<HoldType, string> = {
  CUSTOMS: 'Hải quan',
  SHIPPING_LINE: 'Hãng tàu',
  DAMAGE: 'Hư hỏng',
  SECURITY: 'An ninh',
  DOCUMENT: 'Chứng từ',
  OTHER: 'Khác',
};

const HOLD_COLOR: Record<HoldType, string> = {
  CUSTOMS: 'bg-amber-100 text-amber-800 border-amber-200',
  SHIPPING_LINE: 'bg-blue-100 text-blue-800 border-blue-200',
  DAMAGE: 'bg-orange-100 text-orange-800 border-orange-200',
  SECURITY: 'bg-red-100 text-red-800 border-red-200',
  DOCUMENT: 'bg-purple-100 text-purple-800 border-purple-200',
  OTHER: 'bg-slate-100 text-slate-700 border-slate-200',
};

const HOLD_BORDER: Record<HoldType, string> = {
  CUSTOMS: 'border-l-amber-500',
  SHIPPING_LINE: 'border-l-blue-500',
  DAMAGE: 'border-l-orange-500',
  SECURITY: 'border-l-red-500',
  DOCUMENT: 'border-l-purple-500',
  OTHER: 'border-l-slate-400',
};

function getRowBorderColor(holds?: { holdType: HoldType }[]): string {
  if (!holds || holds.length === 0) return 'border-l-slate-200';
  return HOLD_BORDER[holds[0].holdType] ?? 'border-l-slate-200';
}

function toTroubleGateRecord(raw: RawTroubleGateRecord): TroubleGateRecord {
  const cases = Array.isArray(raw.openCases) ? raw.openCases.map((item) => mapTroubleCaseDto(item)) : [];
  return { ...raw, openCases: cases.filter((item) => item.status === 'OPEN') };
}

function containerLabel(item: TroubleGateRecord): string {
  return item.container?.containerNumber ?? item.id.slice(0, 8);
}

const OVERRIDE_FORBIDDEN_MESSAGE = 'Chỉ quản lý được cấp quyền duyệt vượt mới thực hiện được.';

export const TroubleGateView: React.FC = () => {
  const { currentUser } = useApp();
  const viewQuery = useContext(ViewQueryContext);
  const targetVisitId =
    viewQuery?.view === 'trouble-gate' ? (new URLSearchParams(viewQuery.search).get('visitId') ?? '') : '';
  const canUpdate = hasWebPermission(currentUser, 'container.update');
  const canOverride = canOverrideTroubleCase(currentUser);

  const [items, setItems] = useState<TroubleGateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [clearing, setClearing] = useState<string | null>(null);
  const [escalating, setEscalating] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmClearId, setConfirmClearId] = useState<string | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<OverrideTarget | null>(null);
  const [overridePending, setOverridePending] = useState(false);
  const [overrideError, setOverrideError] = useState('');
  const [recheckingId, setRecheckingId] = useState<string | null>(null);
  const scrolledTo = useRef('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await troubleGateService.list();
      const rows = ((res as { data?: RawTroubleGateRecord[] }).data ?? []).map(toTroubleGateRecord);
      setItems(rows);
      setSelected(new Set());
    } catch {
      setError('Không tải được danh sách cổng sự cố.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [targetVisitId]);

  useEffect(() => {
    if (!targetVisitId || loading || scrolledTo.current === targetVisitId) return;
    if (!items.some((item) => item.id === targetVisitId)) return;
    scrolledTo.current = targetVisitId;
    document.getElementById(`trouble-row-${targetVisitId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [targetVisitId, loading, items]);

  if (!canAccessWebTab(currentUser, 'trouble-gate')) {
    return <div className="flex items-center justify-center h-32 text-slate-500 text-sm">Không có quyền truy cập.</div>;
  }

  const targetMissing = !!targetVisitId && !loading && !items.some((item) => item.id === targetVisitId);
  const allSelected = items.length > 0 && selected.size === items.length;

  const handleClear = async (visitId: string) => {
    setClearing(visitId);
    setConfirmClearId(null);
    setError('');
    setSuccessMessage('');
    try {
      await troubleGateService.clearTroubleGate(visitId);
      setItems((prev) => prev.filter((item) => item.id !== visitId));
      setSuccessMessage('Đã giải quyết sự cố cổng.');
    } catch (err) {
      if (apiErrorCode(err) === 'TROUBLE_CASE_OPEN') await load();
      setError(workflowErrorMessage(err, 'Không thể giải quyết sự cố.'));
    } finally {
      setClearing(null);
    }
  };

  const handleEscalate = async (visitId: string) => {
    setEscalating(visitId);
    setError('');
    try {
      await troubleGateService.setPriorityFlag(visitId, true);
      setItems((prev) => prev.map((item) => (item.id === visitId ? { ...item, priorityFlag: true } : item)));
    } catch (err) {
      setError(workflowErrorMessage(err, 'Không thể đặt ưu tiên.'));
    } finally {
      setEscalating(null);
    }
  };

  const handleBulkDispatch = () => {
    const count = selected.size;
    setItems((prev) => prev.map((item) => (selected.has(item.id) ? { ...item, dispatched: true } : item)));
    setSelected(new Set());
    setSuccessMessage(`Đã điều phối nhân viên cổng cho ${count} xe.`);
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)));
  };

  const openOverride = (troubleCase: TroubleCaseDto, item: TroubleGateRecord) => {
    setOverrideError('');
    setOverrideTarget({ troubleCase, containerNumber: containerLabel(item) });
  };

  const closeOverride = () => {
    setOverrideTarget(null);
    setOverrideError('');
  };

  const handleOverride = async (reason: string) => {
    if (!overrideTarget) return;
    const target = overrideTarget;
    setOverridePending(true);
    setOverrideError('');
    setError('');
    setSuccessMessage('');
    try {
      await troubleGateService.overrideCase(target.troubleCase.id, reason);
      setOverrideTarget(null);
      await load();
      setSuccessMessage(
        `Đã duyệt vượt chốt "${checkpointLabel(target.troubleCase.checkpointCode)}" cho container ${target.containerNumber}. Xe có thể thao tác lại tại cổng.`,
      );
    } catch (err) {
      const code = apiErrorCode(err);
      const message = workflowErrorMessage(err, 'Không thể duyệt vượt chốt chặn.', OVERRIDE_FORBIDDEN_MESSAGE);
      if (code === 'TROUBLE_CASE_CLOSED' || code === 'TROUBLE_CASE_NOT_FOUND') {
        setOverrideTarget(null);
        await load();
        setError(message);
      } else {
        setOverrideError(message);
      }
    } finally {
      setOverridePending(false);
    }
  };

  const handleRecheck = async (troubleCase: TroubleCaseDto) => {
    setRecheckingId(troubleCase.id);
    setError('');
    setSuccessMessage('');
    try {
      const result = await troubleGateService.recheckCase(troubleCase.id);
      await load();
      if (result.status === 'RESOLVED') setSuccessMessage('Chốt chặn đã đạt, sự cố được đóng.');
      else if (result.status === 'OVERRIDDEN') setSuccessMessage('Sự cố đã được duyệt vượt trước đó.');
      else setError(`Chốt chặn vẫn chưa đạt: ${checkpointLabel(result.checkpointCode)}.`);
    } catch (err) {
      const code = apiErrorCode(err);
      if (code === 'TROUBLE_CASE_CLOSED' || code === 'TROUBLE_CASE_NOT_FOUND') await load();
      setError(workflowErrorMessage(err, 'Không kiểm tra lại được chốt chặn.'));
    } finally {
      setRecheckingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="page-heading flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
            <AlertTriangle className="h-5 w-5 text-amber-500" aria-hidden="true" />
            Cổng sự cố
          </h2>
          <p className="text-xs text-slate-500">
            Danh sách container bị giữ tại cổng do sự cố hoặc chốt chặn cần xử lý.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selected.size > 0 && canUpdate ? (
            <button
              type="button"
              onClick={handleBulkDispatch}
              className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {`Điều phối cổng (${selected.size})`}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Tải lại danh sách cổng sự cố"
            className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {successMessage ? (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-xs text-green-700">{successMessage}</div>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      ) : null}
      {targetMissing ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          Container được mở từ liên kết không còn trong Cổng sự cố (có thể đã được xử lý).
        </div>
      ) : null}

      {loading && items.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">Đang tải...</div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-xs text-slate-500">
          <CheckCircle className="h-8 w-8 text-green-500" aria-hidden="true" />
          Không có sự cố cổng nào.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left text-slate-500 uppercase">
              <tr>
                <th className="w-8 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    disabled={!canUpdate}
                  />
                </th>
                <th className="px-3 py-3">Container</th>
                <th className="px-3 py-3">Loại giữ hàng</th>
                <th className="px-3 py-3">Biển số xe</th>
                <th className="px-3 py-3">Nhà vận chuyển</th>
                <th className="px-3 py-3">Chốt chặn</th>
                <th className="px-3 py-3">Thời điểm sự cố</th>
                <th className="px-3 py-3 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const truckVisit = item.truckVisitLinks?.[0]?.truckVisit;
                const isTarget = item.id === targetVisitId;
                const hasOpenCases = item.openCases.length > 0;
                return (
                  <tr
                    key={item.id}
                    id={`trouble-row-${item.id}`}
                    className={`hover:bg-slate-50 border-l-4 ${getRowBorderColor(item.operationalHolds)} ${
                      isTarget ? 'bg-amber-50 ring-2 ring-inset ring-amber-300' : ''
                    }`}
                  >
                    <td className="px-3 py-3 align-top">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${containerLabel(item)}`}
                        checked={selected.has(item.id)}
                        onChange={() => toggleSelect(item.id)}
                        disabled={!canUpdate}
                      />
                    </td>
                    <td className="px-3 py-3 align-top font-mono font-semibold text-slate-800">
                      <span className="inline-flex items-center gap-1">
                        {item.priorityFlag ? <Flag className="h-3 w-3 text-amber-500" aria-label="Ưu tiên" /> : null}
                        {containerLabel(item)}
                      </span>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="flex flex-wrap gap-1">
                        {(item.operationalHolds ?? []).map((hold, index) => (
                          <span
                            key={`${hold.holdType}-${index}`}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${HOLD_COLOR[hold.holdType] ?? HOLD_COLOR.OTHER}`}
                          >
                            {HOLD_LABEL[hold.holdType] ?? hold.holdType}
                          </span>
                        ))}
                        {(item.operationalHolds ?? []).length === 0 ? <span className="text-slate-400">—</span> : null}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top font-mono">{truckVisit?.plateNumber ?? '—'}</td>
                    <td className="px-3 py-3 align-top">{truckVisit?.transporter?.name ?? '—'}</td>
                    <td className="px-3 py-3 align-top">
                      {hasOpenCases ? (
                        <ul className="space-y-1.5">
                          {item.openCases.map((troubleCase) => (
                            <li key={troubleCase.id} className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-800">{checkpointLabel(troubleCase.checkpointCode)}</span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {CHECKPOINT_STAGE_LABELS[troubleCase.stage]}
                              </span>
                              {!troubleCase.overridable ? (
                                <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                                  Cần xử lý gốc
                                </span>
                              ) : null}
                              {canOverride && troubleCase.overridable ? (
                                <button
                                  type="button"
                                  onClick={() => openOverride(troubleCase, item)}
                                  className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-0.5 font-semibold text-violet-700 hover:bg-violet-100"
                                >
                                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                  Duyệt vượt
                                </button>
                              ) : null}
                              {canUpdate ? (
                                <button
                                  type="button"
                                  disabled={recheckingId === troubleCase.id}
                                  onClick={() => void handleRecheck(troubleCase)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                >
                                  <RotateCw
                                    className={`h-3 w-3 ${recheckingId === troubleCase.id ? 'animate-spin' : ''}`}
                                    aria-hidden="true"
                                  />
                                  Kiểm tra lại
                                </button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top text-slate-600">
                      {new Date(item.troubleGateAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="px-3 py-3 align-top text-right">
                      <div className="flex justify-end gap-1.5">
                        {!item.priorityFlag && canUpdate ? (
                          <button
                            type="button"
                            disabled={escalating === item.id}
                            onClick={() => void handleEscalate(item.id)}
                            className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                          >
                            <Flag className="h-3 w-3" aria-hidden="true" />
                            Ưu tiên
                          </button>
                        ) : null}
                        {canUpdate ? (
                          <button
                            type="button"
                            disabled={clearing === item.id || hasOpenCases}
                            title={hasOpenCases ? 'Còn sự cố chốt chặn đang mở' : undefined}
                            onClick={() => setConfirmClearId(item.id)}
                            className="rounded border border-green-200 bg-green-50 px-2 py-1 font-semibold text-green-700 hover:bg-green-100 disabled:opacity-50"
                          >
                            {clearing === item.id ? 'Đang giải quyết...' : 'Giải quyết'}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {confirmClearId ? (
        <ModalOverlay
          aria-labelledby="trouble-gate-confirm-title"
          pending={clearing === confirmClearId}
          onClose={() => {
            if (!clearing) setConfirmClearId(null);
          }}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 p-4"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-slate-200 text-xs">
            <h3 id="trouble-gate-confirm-title" className="mb-2 text-sm font-bold text-slate-800">
              Giải quyết sự cố cổng
            </h3>
            <p className="mb-4 text-slate-600">
              Xác nhận giải quyết sự cố cho container này? Thao tác này không thể hoàn tác.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={!!clearing}
                onClick={() => setConfirmClearId(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!!clearing}
                onClick={() => void handleClear(confirmClearId)}
                className="rounded-lg bg-green-600 px-3 py-2 font-semibold text-white hover:bg-green-700 disabled:opacity-50"
              >
                {clearing === confirmClearId ? 'Đang xử lý...' : 'Xác nhận Giải quyết'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      ) : null}

      {overrideTarget ? (
        <OverrideTroubleCaseDialog
          key={overrideTarget.troubleCase.id}
          troubleCase={overrideTarget.troubleCase}
          containerNumber={overrideTarget.containerNumber}
          pending={overridePending}
          error={overrideError}
          onCancel={closeOverride}
          onConfirm={(reason) => void handleOverride(reason)}
        />
      ) : null}
    </div>
  );
};
```

Lưu ý khi thay:
- Trước khi ghi đè, mở bản hiện tại so với khối trên. Nếu bản hiện tại có chi tiết không liệt kê ở đây (một className riêng của khung trang, chỉ báo `dispatched` trong dòng, hoặc tên export khác), giữ chi tiết đó.
- Phải giữ named export `TroubleGateView`, vì `App.tsx` import theo tên.
- Không đổi `App.tsx`.

- [ ] **Step 3: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
Run: `pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` → PASS.
File đã đổi: `components/OverrideTroubleCaseDialog.tsx`, `components/TroubleGateView.tsx`.

---
## Task 9: `CheckpointFailureBanner` và chặn gate-in trong `GateInView`

**Files:**
- Create: `apps/web/src/components/CheckpointFailureBanner.tsx`
- Test: `apps/web/src/components/CheckpointFailureBanner.render.test.tsx`
- Modify: `apps/web/src/components/GateInView.tsx`

Theo spec §10, khi API trả `409 CHECKPOINT_FAILED`, màn cổng không hiện lỗi đỏ chung chung. Thay vào đó là banner vàng:
- tên chốt bị chặn;
- từng lý do;
- trạng thái "Chờ quản lý duyệt vượt" hoặc "Cần xử lý gốc";
- link mở Cổng sự cố ở tab mới;
- nút "Thử lại" gửi lại đúng payload cũ sau khi quản lý đã duyệt.

- [ ] **Step 1: Viết render test thất bại**

Tạo `apps/web/src/components/CheckpointFailureBanner.render.test.tsx`:

```tsx
import React from 'react';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { CheckpointFailureBanner } from './CheckpointFailureBanner';
import type { CheckpointFailure } from '../services/workflow';

const failure: CheckpointFailure = {
  stage: 'GATE_IN',
  message: 'Container chưa đạt chốt vào cổng.',
  failures: [
    { code: 'APPOINTMENT_MISSING', message: 'Chưa có lịch hẹn xe vào.', overridable: true, troubleCaseId: 'case-1' },
    { code: 'OPERATIONAL_HOLD', message: 'Container đang bị giữ.', overridable: false, troubleCaseId: null },
  ],
};

test('renders stage title, reasons, badges and trouble gate link', () => {
  const html = renderToStaticMarkup(<CheckpointFailureBanner failure={failure} visitId="v1" />);
  assert.match(html, /role="alert"/);
  assert.match(html, /Bị chặn tại chốt Vào cổng/);
  assert.match(html, /Chưa có lịch hẹn xe vào\./);
  assert.match(html, /Chờ quản lý duyệt vượt/);
  assert.match(html, /Cần xử lý gốc/);
  assert.match(html, /href="\/app\/trouble-gate\?visitId=v1"/);
  assert.match(html, /target="_blank"/);
  assert.doesNotMatch(html, /Thử lại/);
});

test('renders retry button with onRetry and hides link when disabled', () => {
  const html = renderToStaticMarkup(
    <CheckpointFailureBanner failure={failure} visitId="v1" onRetry={() => undefined} showTroubleGateLink={false} />,
  );
  assert.match(html, /Thử lại/);
  assert.doesNotMatch(html, /trouble-gate/);
});

test('hides link when visit id is unknown', () => {
  const html = renderToStaticMarkup(<CheckpointFailureBanner failure={failure} />);
  assert.doesNotMatch(html, /Mở Cổng sự cố/);
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/components/CheckpointFailureBanner.render.test.tsx`
Expected: FAIL, không tìm thấy module `./CheckpointFailureBanner`.

- [ ] **Step 3: Viết component**

Tạo `apps/web/src/components/CheckpointFailureBanner.tsx`:

```tsx
import { AlertTriangle, ExternalLink, RotateCw } from 'lucide-react';
import { makeDestination } from '../navigation';
import { CHECKPOINT_STAGE_LABELS, checkpointLabel, type CheckpointFailure } from '../services/workflow';

interface CheckpointFailureBannerProps {
  failure: CheckpointFailure;
  visitId?: string;
  onRetry?: () => void;
  retrying?: boolean;
  showTroubleGateLink?: boolean;
}

export function CheckpointFailureBanner({
  failure,
  visitId,
  onRetry,
  retrying = false,
  showTroubleGateLink = true,
}: CheckpointFailureBannerProps) {
  const title = `Bị chặn tại chốt ${CHECKPOINT_STAGE_LABELS[failure.stage]}`;
  const hasOverridable = failure.failures.some((item) => item.overridable);
  return (
    <div
      role="alert"
      data-testid="checkpoint-failure-banner"
      className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-bold">{title}</p>
          {failure.message && failure.message !== title ? <p className="text-amber-800">{failure.message}</p> : null}
          <p className="text-xs text-amber-700">
            {hasOverridable
              ? 'Xe chưa được qua cổng. Lý do có thể duyệt vượt đã được chuyển cho quản lý tại Cổng sự cố; lý do cần xử lý gốc phải được gỡ trước.'
              : 'Xe chưa được qua cổng. Cần xử lý nguyên nhân gốc trước khi gửi lại.'}
          </p>
        </div>
      </div>

      <ul className="space-y-1.5">
        {failure.failures.map((item) => {
          const label = checkpointLabel(item.code);
          return (
            <li
              key={item.code}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">{label}</p>
                {item.message && item.message !== label ? <p className="text-xs text-slate-600">{item.message}</p> : null}
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                  item.overridable ? 'bg-violet-100 text-violet-700' : 'bg-red-100 text-red-700'
                }`}
              >
                {item.overridable ? 'Chờ quản lý duyệt vượt' : 'Cần xử lý gốc'}
              </span>
            </li>
          );
        })}
      </ul>

      {(showTroubleGateLink && visitId) || onRetry ? (
        <div className="flex flex-wrap gap-2">
          {showTroubleGateLink && visitId ? (
            <a
              href={makeDestination('trouble-gate', undefined, { visitId })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Mở Cổng sự cố
            </a>
          ) : null}
          {onRetry ? (
            <button
              type="button"
              disabled={retrying}
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <RotateCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
              {retrying ? 'Đang gửi lại…' : 'Thử lại'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/components/CheckpointFailureBanner.render.test.tsx`
Expected: PASS, 3 test.

- [ ] **Step 5: Sửa `GateInView.tsx`**

1. Ngay sau dòng `import { canAccessWebTab } from '../services/permissions';` thêm:

```tsx
import { CheckpointFailureBanner } from './CheckpointFailureBanner';
import { parseCheckpointFailure, type CheckpointFailure } from '../services/workflow';
```

2. Ngay sau dòng `  const [received, setReceived] = useState(false);` thêm:

```tsx
  const [blocked, setBlocked] = useState<CheckpointFailure | null>(null);
  const [lastPayload, setLastPayload] = useState<Parameters<typeof gateInContainer>[0] | null>(null);
```

3. Trong effect phụ thuộc `[visitId]`, thay:

```tsx
    setNotes('');
    setMessage('');
  }, [visitId]);
```

bằng:

```tsx
    setNotes('');
    setMessage('');
    setBlocked(null);
    setLastPayload(null);
  }, [visitId]);
```

4. Ngay trước dòng `  const submit = async (event: React.FormEvent) => {` thêm:

```tsx
  const send = async (payload: Parameters<typeof gateInContainer>[0]) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await gateInContainer(payload);
      const failure = result.success ? null : parseCheckpointFailure(result.error);
      if (failure) {
        setBlocked(failure);
        setLastPayload(payload);
        setReceived(false);
        return;
      }
      setBlocked(null);
      setLastPayload(null);
      setMessage(result.message);
      setReceived(result.success);
    } finally {
      setBusy(false);
    }
  };
```

5. Trong `submit`, thay đoạn cuối:

```tsx
    setBusy(true);
    setMessage('');
    try {
      const result = await gateInContainer({
        visitId: visit.id,
        truckVisitId: truck.id,
        actualSeal: seal.trim().toUpperCase(),
        actualWeightKg: Number(weight),
        vehiclePlate: truck.vehiclePlate,
        driverName: truck.driverName,
        conditionNotes: notes,
      });
      setMessage(result.message);
      setReceived(result.success);
    } finally {
      setBusy(false);
    }
  };
```

bằng:

```tsx
    await send({
      visitId: visit.id,
      truckVisitId: truck.id,
      actualSeal: seal.trim().toUpperCase(),
      actualWeightKg: Number(weight),
      vehiclePlate: truck.vehiclePlate,
      driverName: truck.driverName,
      conditionNotes: notes,
    });
  };
```

6. Ngay trước dòng `      {message ? (` (khối thông báo đầu tiên sau `page-heading`) thêm:

```tsx
      {blocked ? (
        <CheckpointFailureBanner
          failure={blocked}
          visitId={visitId || undefined}
          showTroubleGateLink={canAccessWebTab(currentUser, 'trouble-gate')}
          retrying={busy}
          onRetry={lastPayload ? () => void send(lastPayload) : undefined}
        />
      ) : null}
```

`send` giữ nguyên banner trong lúc gửi lại. Nút "Thử lại" lúc đó bị `disabled` (qua `retrying={busy}`) và icon quay, nên không gửi trùng. Banner chỉ biến mất khi lần gửi kết thúc mà không còn lỗi `CHECKPOINT_FAILED`.

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/web exec tsx --test src/components/CheckpointFailureBanner.render.test.tsx` → PASS.
Run: `pnpm --filter @icd/web typecheck` → không lỗi.
File đã đổi: `components/CheckpointFailureBanner.tsx`, `components/CheckpointFailureBanner.render.test.tsx`, `components/GateInView.tsx`.

---

## Task 10: Banner chặn ở `GatePassView` (cấp phiếu ra và ra cổng)

**Files:**
- Modify: `apps/web/src/components/GatePassView.tsx`

Có hai điểm bị chặn:
- Cấp phiếu (`createGatePass`, chốt `GATE_PASS`), chạy trong modal phát hành. Banner hiện trong modal, không có nút "Thử lại" vì người dùng bấm lại nút phát hành của form.
- Xuất cổng (`scanAndGateOut`, chốt `GATE_OUT`). Banner hiện ở đầu trang, có nút "Thử lại" dùng lại token và visit vừa quét. Trước khi gửi lại vẫn hỏi xác nhận.

Cả hai lệnh đi qua `action.run`, nên `action.notice.error` chứa lỗi API (Task 3).

- [ ] **Step 1: Import**

Ngay sau dòng `import { useGatePassExpiry } from './useGatePassExpiry';` thêm:

```tsx
import { canAccessWebTab } from '../services/permissions';
import { CheckpointFailureBanner } from './CheckpointFailureBanner';
import { parseCheckpointFailure } from '../services/workflow';
```

Nếu file đã import `canAccessWebTab` ở chỗ khác, bỏ dòng import đầu tiên.

- [ ] **Step 2: State lần ra cổng bị chặn**

Ngay sau dòng khai báo:

```tsx
  const [verifiedScan, setVerifiedScan] = useState<{ token: string; pass: GatePass; visitId: string; canGateOut: boolean } | null>(null);
```

thêm:

```tsx
  const [blockedExit, setBlockedExit] = useState<{ token: string; visitId: string } | null>(null);
```

- [ ] **Step 3: Xóa trạng thái chặn khi quét phiếu mới**

Trong `handleFindPass`, thay:

```tsx
    setVerifiedScan(null);
    const result = await scanAction.run(async () => {
```

bằng:

```tsx
    setVerifiedScan(null);
    setBlockedExit(null);
    const result = await scanAction.run(async () => {
```

- [ ] **Step 4: Ghi nhận lần ra cổng bị chặn và thêm `retryExit`**

Trong `handleConfirmExit`, thay:

```tsx
    const res = await action.run(() => scanAndGateOut(verifiedScan.token, verifiedScan.visitId));
    setVerifiedScan(null);
    if (res?.success) {
      setSelectedGatePassId(pass.id);
    }
  };
```

bằng:

```tsx
    const exitScan = { token: verifiedScan.token, visitId: verifiedScan.visitId };
    const res = await action.run(() => scanAndGateOut(exitScan.token, exitScan.visitId));
    setVerifiedScan(null);
    setBlockedExit(res && !res.success && parseCheckpointFailure(res.error) ? exitScan : null);
    if (res?.success) {
      setSelectedGatePassId(pass.id);
    }
  };

  const retryExit = async () => {
    if (!blockedExit || !can('gate_pass.use') || action.isPending() || scanAction.isPending()) return;
    if (!window.confirm('Gửi lại lệnh xuất cổng cho container vừa bị chặn?')) return;
    const exitScan = blockedExit;
    const res = await action.run(() => scanAndGateOut(exitScan.token, exitScan.visitId));
    setBlockedExit(res && !res.success && parseCheckpointFailure(res.error) ? exitScan : null);
  };

  const checkpointFailure = parseCheckpointFailure(action.notice?.error);
  const canOpenTroubleGate = canAccessWebTab(currentUser, 'trouble-gate');
```

`checkpointFailure` và `canOpenTroubleGate` là giá trị tính trong render, không phải hook, nên đặt sau các handler là hợp lệ.

- [ ] **Step 5: Banner ở đầu trang**

Thay dòng:

```tsx
      {!showIssueModal && <CommandNotice notice={action.notice} />}
```

bằng:

```tsx
      {!showIssueModal &&
        (checkpointFailure ? (
          <CheckpointFailureBanner
            failure={checkpointFailure}
            visitId={blockedExit?.visitId ?? (issueVisitId || undefined)}
            showTroubleGateLink={canOpenTroubleGate}
            onRetry={blockedExit ? () => void retryExit() : undefined}
            retrying={action.pending}
          />
        ) : (
          <CommandNotice notice={action.notice} />
        ))}
```

- [ ] **Step 6: Banner trong modal phát hành phiếu**

Thay:

```tsx
              <FormErrors errors={validation.errors} />
              <CommandNotice notice={action.notice} />
```

bằng:

```tsx
              <FormErrors errors={validation.errors} />
              {checkpointFailure ? (
                <CheckpointFailureBanner
                  failure={checkpointFailure}
                  visitId={issueVisitId || undefined}
                  showTroubleGateLink={canOpenTroubleGate}
                />
              ) : (
                <CommandNotice notice={action.notice} />
              )}
```

- [ ] **Step 7: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi. Nếu `res.error` báo không tồn tại, kiểm tra lại Task 3: `CommandResult` phải có `error?: unknown`, và kiểu trả về của `scanAndGateOut` và `createGatePass` trong `AppContext` phải có `error?: unknown`.
Run: `pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` → PASS.
File đã đổi: `components/GatePassView.tsx`.

---
## Task 11: Lịch hẹn xe vào và xe ra trong `GateSchedulingView`

**Files:**
- Modify: `apps/web/src/components/GateSchedulingView.tsx`

Theo spec §5 và §12, lịch hẹn có chiều `IN` hoặc `OUT`:
- Lịch hẹn xe ra cần số container hoặc một Release Order đã duyệt.
- Màn danh sách có bộ lọc theo chiều.
- Mỗi dòng có badge chiều và badge RO.

- [ ] **Step 1: Import**

Thay dòng:

```tsx
import { truckAppointmentsService, type AppointmentStatus } from '../services/api/truck-appointments.service';
```

bằng:

```tsx
import {
  truckAppointmentsService,
  type AppointmentDirection,
  type AppointmentStatus,
} from '../services/api/truck-appointments.service';
import { releaseOrdersService, type ReleaseOrder } from '../services/api/release-orders.service';
```

- [ ] **Step 2: Mở rộng kiểu `Appointment`**

Ngay sau dòng `  truckVisit?: { plateNumber?: string } | null;` thêm:

```tsx
  direction?: AppointmentDirection;
  releaseOrderId?: string | null;
  releaseOrder?: { referenceNumber?: string | null } | null;
```

- [ ] **Step 3: Hằng số và kiểu form**

Ngay sau dòng `const VI_DAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];` thêm:

```tsx
const DIRECTION_LABEL: Record<AppointmentDirection, string> = {
  IN: 'Xe vào',
  OUT: 'Xe ra',
};

const DIRECTION_COLOR: Record<AppointmentDirection, string> = {
  IN: 'bg-sky-100 text-sky-700',
  OUT: 'bg-orange-100 text-orange-700',
};

interface AppointmentForm {
  direction: AppointmentDirection;
  slotStart: string;
  slotEnd: string;
  plateNumber: string;
  containerNumber: string;
  releaseOrderId: string;
  notes: string;
}

const EMPTY_FORM: AppointmentForm = {
  direction: 'IN',
  slotStart: '',
  slotEnd: '',
  plateNumber: '',
  containerNumber: '',
  releaseOrderId: '',
  notes: '',
};

function releaseOrderOptionLabel(order: ReleaseOrder): string {
  const reference = order.referenceNumber || order.id.slice(0, 8);
  const consignee = order.consigneeName ? ` · ${order.consigneeName}` : '';
  const containers = (order.items ?? [])
    .map((item) => item.containerNumber)
    .filter((value): value is string => !!value)
    .join(', ');
  return `${reference}${consignee}${containers ? ` · ${containers}` : ''}`;
}
```

- [ ] **Step 4: State, `load` và effect tải Release Order**

1. Thay dòng:

```tsx
  const [form, setForm] = useState({ slotStart: '', slotEnd: '', plateNumber: '', containerNumber: '', notes: '' });
```

bằng:

```tsx
  const [form, setForm] = useState<AppointmentForm>(EMPTY_FORM);
```

2. Ngay sau dòng `  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);` thêm:

```tsx
  const [directionFilter, setDirectionFilter] = useState<'ALL' | AppointmentDirection>('ALL');
  const [releaseOrders, setReleaseOrders] = useState<ReleaseOrder[]>([]);
  const [releaseOrderError, setReleaseOrderError] = useState('');
  const [formError, setFormError] = useState('');
  const canReadReleaseOrders = hasWebPermission(currentUser, 'release_order.read');
```

3. Trong `load`, thay:

```tsx
      const res = await truckAppointmentsService.list({ pageSize: 100 });
```

bằng:

```tsx
      const res = await truckAppointmentsService.list({
        pageSize: 100,
        direction: directionFilter === 'ALL' ? undefined : directionFilter,
      });
```

4. Thay dòng:

```tsx
  useEffect(() => { void load(); }, []);
```

bằng (effect Release Order phải nằm trước lệnh `return` sớm khi không có quyền):

```tsx
  useEffect(() => { void load(); }, [directionFilter]);

  useEffect(() => {
    if (!showForm || form.direction !== 'OUT' || !canReadReleaseOrders) return;
    let cancelled = false;
    setReleaseOrderError('');
    releaseOrdersService
      .findMany({ status: 'AUTHORIZED', pageSize: 100 })
      .then((res) => {
        if (!cancelled) setReleaseOrders(res.data ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setReleaseOrderError(err instanceof Error ? err.message : 'Không tải được Release Order.');
      });
    return () => {
      cancelled = true;
    };
  }, [showForm, form.direction, canReadReleaseOrders]);
```

- [ ] **Step 5: Viết lại `handleCreate`**

Thay toàn bộ hàm `handleCreate` (từ `  const handleCreate = async (e: React.FormEvent) => {` đến `};` đóng hàm, ngay trước `  return (`) bằng:

```tsx
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.slotStart || !form.slotEnd) return;
    const isOut = form.direction === 'OUT';
    if (isOut && !form.containerNumber.trim() && !form.releaseOrderId) {
      setFormError('Lịch hẹn xe ra cần số container hoặc Release Order.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      // Convert naive datetime-local strings to UTC ISO (browser applies local TZ, Vietnam UTC+7)
      await truckAppointmentsService.create({
        direction: form.direction,
        slotStart: new Date(form.slotStart).toISOString(),
        slotEnd: new Date(form.slotEnd).toISOString(),
        plateNumber: form.plateNumber || undefined,
        containerNumber: form.containerNumber.trim() || undefined,
        releaseOrderId: isOut && form.releaseOrderId ? form.releaseOrderId : undefined,
        notes: form.notes || undefined,
      });
      setShowForm(false);
      setForm(EMPTY_FORM);
      void load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không tạo được lịch hẹn.');
    } finally {
      setSubmitting(false);
    }
  };
```

- [ ] **Step 6: Header: mô tả, bộ lọc chiều, nút đặt lịch**

1. Thay `Quản lý lịch hẹn xe tải vào cổng ICD.` bằng `Quản lý lịch hẹn xe vào và ra cổng ICD.`

2. Ngay sau dòng `        <div className="flex gap-2">` (khối nút ở header, chứa nút tải lại) thêm:

```tsx
          <select
            aria-label="Lọc chiều lịch hẹn"
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value as 'ALL' | AppointmentDirection)}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
          >
            <option value="ALL">Tất cả chiều</option>
            <option value="IN">Xe vào</option>
            <option value="OUT">Xe ra</option>
          </select>
```

3. Thay `onClick={() => setShowForm(true)}` bằng:

```tsx
onClick={() => { setFormError(''); setShowForm(true); }}
```

- [ ] **Step 7: Trường form**

1. Ngay sau dòng `          <h3 className="font-bold text-slate-800">Đặt lịch mới</h3>` thêm:

```tsx
          <fieldset className="flex gap-2">
            <legend className="sr-only">Chiều lịch hẹn</legend>
            {(['IN', 'OUT'] as const).map((direction) => (
              <label
                key={direction}
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  form.direction === direction
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="appointment-direction"
                  value={direction}
                  checked={form.direction === direction}
                  onChange={() =>
                    setForm((f) => ({ ...f, direction, releaseOrderId: direction === 'OUT' ? f.releaseOrderId : '' }))
                  }
                  className="sr-only"
                />
                {DIRECTION_LABEL[direction]}
              </label>
            ))}
          </fieldset>
```

2. Ngay sau dòng input `<input placeholder="Số container" … />` (dòng có `placeholder="Số container"`) thêm:

```tsx
          {form.direction === 'OUT' ? (
            canReadReleaseOrders ? (
              <div>
                <label htmlFor="appointment-release-order" className="block text-xs text-slate-500 mb-1">
                  Release Order
                </label>
                <select
                  id="appointment-release-order"
                  value={form.releaseOrderId}
                  onChange={(e) => setForm((f) => ({ ...f, releaseOrderId: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="">Không chọn</option>
                  {releaseOrders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {releaseOrderOptionLabel(order)}
                    </option>
                  ))}
                </select>
                {releaseOrderError ? <p className="mt-1 text-xs text-red-600">{releaseOrderError}</p> : null}
                <p className="mt-1 text-xs text-slate-400">
                  Chỉ liệt kê Release Order đã duyệt. Lịch hẹn xe ra cần số container hoặc Release Order.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Tài khoản không xem được Release Order; nhập số container cho lịch hẹn xe ra.
              </p>
            )
          ) : null}
          {formError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </p>
          ) : null}
```

- [ ] **Step 8: Badge chiều và RO ở từng dòng**

Ngay sau khối:

```tsx
                            <div className="text-slate-400">
                              → {new Date(appt.slotEnd).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                            </div>
```

thêm:

```tsx
                            <div className="mt-1 flex flex-wrap gap-1">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${DIRECTION_COLOR[appt.direction ?? 'IN']}`}>
                                {DIRECTION_LABEL[appt.direction ?? 'IN']}
                              </span>
                              {appt.releaseOrderId ? (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-violet-50 text-violet-700">
                                  {`RO ${appt.releaseOrder?.referenceNumber ?? appt.releaseOrderId.slice(0, 8)}`}
                                </span>
                              ) : null}
                            </div>
```

- [ ] **Step 9: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
File đã đổi: `components/GateSchedulingView.tsx`.

---

## Task 12: Thẻ KPI theo giai đoạn trên Dashboard

**Files:**
- Create: `apps/web/src/components/WorkflowStageTiles.tsx`
- Modify: `apps/web/src/components/DashboardView.tsx`

`App.tsx` đã truyền `handleNavigate(tab, contextId?, explicit?: NavigationContext)` vào `DashboardView`. Chỉ cần nới kiểu prop là Dashboard truyền được `{ stage }`. Bấm một thẻ mở `/app/containers?stage=<STAGE>` (Task 5 đã cho `makeDestination` ghi key `stage`). Bấm thẻ "Sự cố mở" mở Cổng sự cố.

- [ ] **Step 1: Tạo `WorkflowStageTiles.tsx`**

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Layers, RefreshCw } from 'lucide-react';
import { workflowService } from '../services/api/workflow.service';
import {
  WORKFLOW_STAGES,
  WORKFLOW_STAGE_LABELS,
  WORKFLOW_STAGE_TONES,
  apiErrorStatus,
  type StageSummary,
  type WorkflowStage,
} from '../services/workflow';

interface WorkflowStageTilesProps {
  onOpenStage?: (stage: WorkflowStage) => void;
  onOpenTroubleGate?: () => void;
}

export function WorkflowStageTiles({ onOpenStage, onOpenTroubleGate }: WorkflowStageTilesProps) {
  const [summary, setSummary] = useState<StageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    setError('');
    try {
      const next = await workflowService.getStageSummary(current.signal);
      if (!current.signal.aborted) setSummary(next);
    } catch (err) {
      if (current.signal.aborted) return;
      if (apiErrorStatus(err) === 403) setForbidden(true);
      else setError(err instanceof Error && err.message ? err.message : 'Không tải được số liệu luồng container.');
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  if (forbidden) return null;

  const countText = (value: number | undefined) => (loading && !summary ? '…' : String(value ?? 0));

  return (
    <section
      aria-labelledby="workflow-stage-tiles-title"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="workflow-stage-tiles-title" className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Layers className="h-4 w-4 text-blue-600" aria-hidden="true" />
          Luồng container theo giai đoạn
        </h3>
        <button
          type="button"
          aria-label="Tải lại số liệu luồng container"
          disabled={loading}
          onClick={() => void load()}
          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="font-semibold underline">
            Thử lại
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {WORKFLOW_STAGES.map((stage) => (
            <button
              key={stage}
              type="button"
              data-testid={`stage-tile-${stage}`}
              aria-label={`${WORKFLOW_STAGE_LABELS[stage]}: ${countText(summary?.counts[stage])} container`}
              disabled={!onOpenStage}
              onClick={() => onOpenStage?.(stage)}
              className={`flex flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left transition hover:shadow-sm disabled:cursor-default disabled:hover:shadow-none ${WORKFLOW_STAGE_TONES[stage]}`}
            >
              <span className="text-[11px] font-semibold">{WORKFLOW_STAGE_LABELS[stage]}</span>
              <span className="text-xl font-bold">{countText(summary?.counts[stage])}</span>
            </button>
          ))}
          <button
            type="button"
            data-testid="stage-tile-TROUBLE"
            aria-label={`Sự cố mở: ${countText(summary?.openTroubleCases)}`}
            disabled={!onOpenTroubleGate}
            onClick={() => onOpenTroubleGate?.()}
            className="flex flex-col items-start gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-red-700 transition hover:shadow-sm disabled:cursor-default disabled:hover:shadow-none"
          >
            <span className="flex items-center gap-1 text-[11px] font-semibold">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Sự cố mở
            </span>
            <span className="text-xl font-bold">{countText(summary?.openTroubleCases)}</span>
          </button>
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 2: Sửa `DashboardView.tsx`**

1. Ngay sau dòng `import { canAccessWebTab } from '../services/permissions';` thêm:

```tsx
import type { NavigationContext } from '../navigation';
import { WorkflowStageTiles } from './WorkflowStageTiles';
```

Không đổi dòng `import { NavTabId } from './Sidebar';` (plan 03 có thể dời nguồn của `NavTabId`).

2. Thay:

```tsx
interface DashboardViewProps {
  onNavigate: (tab: NavTabId) => void;
}
```

bằng:

```tsx
interface DashboardViewProps {
  onNavigate: (tab: NavTabId, contextId?: string, context?: NavigationContext) => void;
}
```

3. Ngay trước dòng `      {/* Main Operations Grid */}` thêm:

```tsx
      {canAccessWebTab(currentUser, 'containers') ? (
        <WorkflowStageTiles
          onOpenStage={(stage) => onNavigate('containers', undefined, { stage })}
          onOpenTroubleGate={canAccessWebTab(currentUser, 'trouble-gate') ? () => onNavigate('trouble-gate') : undefined}
        />
      ) : null}
```

- [ ] **Step 3: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
Run: `pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` → PASS.
File đã đổi: `components/WorkflowStageTiles.tsx`, `components/DashboardView.tsx`.

---

## Task 13: Nhóm "Duyệt sự cố" trong `WorkQueueView`

**Files:**
- Modify: `apps/web/src/components/WorkQueueView.tsx`

Task có `taskType === 'TROUBLE_CASE'` được tách khỏi danh sách phân trang và hiện thành một khối màu hổ phách ở đầu danh sách. `groupWorkQueue` (Task 1) giữ nguyên thứ tự server trả về. Nút "Duyệt tại Cổng sự cố" dùng `handleAction(task)`, nên đi qua `taskDestination` (Task 5 đã trả `trouble-gate` kèm `visitId`). Bộ lọc loại nghiệp vụ có thêm lựa chọn `TROUBLE_CASE`.

- [ ] **Step 1: Thêm icon và import**

1. Thay:

```tsx
  CheckCircle2,
} from 'lucide-react';
```

bằng:

```tsx
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
```

2. Ngay sau dòng `import { taskDestination, type NavigationContext } from '../navigation';` thêm:

```tsx
import { groupWorkQueue } from '../services/workflow';
```

- [ ] **Step 2: Tách task sự cố khỏi phân trang**

Thay:

```tsx
  const pageSize = 25;
  const pageCount = Math.max(1,Math.ceil(filteredTasks.length/pageSize));
  const currentPage = Math.min(page,pageCount);
  const pageRows = filteredTasks.slice((currentPage-1)*pageSize,currentPage*pageSize);
```

bằng:

```tsx
  const { troubleTasks, otherTasks } = groupWorkQueue(filteredTasks);
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(otherTasks.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = otherTasks.slice((currentPage - 1) * pageSize, currentPage * pageSize);
```

Dòng đếm `Hiển thị {filteredTasks.length} / {workQueue.length} tác vụ` và `CollectionState` giữ nguyên, vì task sự cố vẫn là một phần của kết quả lọc.

- [ ] **Step 3: Thêm lựa chọn lọc**

Ngay sau dòng:

```tsx
            <option value="HANDOVER_REVIEW">Duyệt bàn giao đối tác (Review POD)</option>
```

thêm:

```tsx
            <option value="TROUBLE_CASE">Duyệt sự cố chốt chặn</option>
```

- [ ] **Step 4: Hiện khối "Duyệt sự cố"**

Ngay trước dòng `        {filteredTasks.length === 0 ? (` (dòng ngay dưới `<CollectionState resource="workQueue" … />`) thêm:

```tsx
        {troubleTasks.length > 0 ? (
          <section
            aria-labelledby="work-queue-trouble-title"
            className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/60 p-4"
          >
            <div>
              <h3
                id="work-queue-trouble-title"
                className="flex items-center gap-2 text-sm font-bold text-amber-900"
              >
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                {`Duyệt sự cố (${troubleTasks.length})`}
              </h3>
              <p className="mt-1 text-xs text-amber-800">
                Container đang bị chặn tại chốt. Quản lý mở Cổng sự cố để duyệt vượt, hoặc kiểm tra lại sau khi đã xử lý nguyên nhân.
              </p>
            </div>
            {troubleTasks.map((task) => (
              <div
                key={task.id}
                data-testid={`trouble-task-${task.id}`}
                className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-white p-3 md:flex-row md:items-center md:justify-between"
              >
                <div className="flex items-start gap-3">
                  <div className="pt-1">{getUrgencyBadge(task.urgency)}</div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{task.title}</span>
                      <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-bold text-slate-700">
                        {task.containerNumber}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{task.subtitle}</p>
                    <p className="mt-1 flex items-center text-caption text-slate-500">
                      <Clock className="mr-1 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {`Thời hạn: ${task.timeRemainingText}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canAccessWebTab(currentUser, taskDestination(task).tab)}
                  onClick={() => handleAction(task)}
                  className="flex shrink-0 items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Duyệt tại Cổng sự cố</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </section>
        ) : null}
```

Khi chỉ có task sự cố, nhánh `pageRows.map(...)` không render gì và khối trên là nội dung duy nhất. Khi `filteredTasks` rỗng, trạng thái trống cũ vẫn hiện như trước.

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
Run: `pnpm --filter @icd/web exec tsx --test src/services/workflow.test.ts` → PASS (có test `groupWorkQueue`).
File đã đổi: `components/WorkQueueView.tsx`.

---

## Task 14: `setting-definitions` và viết lại `SettingsView`

**Files:**
- Create: `apps/web/src/services/setting-definitions.ts`
- Test: `apps/web/src/services/setting-definitions.test.ts`
- Replace: `apps/web/src/components/SettingsView.tsx`

Theo spec §4, API lưu mọi giá trị dạng chuỗi: `'true'`/`'false'`, số nguyên, ISO-8601. Plan 01 cho API trả thêm `type`, nhưng web vẫn dùng định nghĩa tĩnh để có nhãn tiếng Việt, khoảng giá trị và câu cảnh báo. Bộ đọc chấp nhận cả giá trị kiểu `boolean`/`number` (phòng khi API đổi), và bỏ qua dòng hỏng thay vì làm hỏng cả màn hình như hiện nay. `WORKFLOW_ENFORCED_SINCE` không có mặc định cố định (API ghi mốc lúc migrate), nên không có nút khôi phục.

- [ ] **Step 1: Viết test thất bại**

Tạo `apps/web/src/services/setting-definitions.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SETTING_DEFINITIONS,
  SETTING_GROUPS,
  defaultSettingValue,
  formatSettingValue,
  fromDraftValue,
  isSettingOn,
  parseSettingRows,
  settingDefinition,
  toDraftValue,
  validateSettingValue,
  type SettingDefinition,
} from './setting-definitions';

function definition(key: string): SettingDefinition {
  const found = settingDefinition(key);
  if (!found) throw new Error(`missing setting definition ${key}`);
  return found;
}

test('definitions cover operational and workflow keys exactly once', () => {
  const keys = SETTING_DEFINITIONS.map((item) => item.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(
    SETTING_DEFINITIONS.filter((item) => item.group === 'OPERATIONS').map((item) => item.key),
    [
      'BILLING_FREE_STORAGE_DAYS',
      'GATE_PASS_TTL_HOURS',
      'GATE_IN_SLA_MINUTES',
      'YARD_ASSIGN_SLA_MINUTES',
      'OVERDUE_DEBT_DAYS',
    ],
  );
  assert.deepEqual(
    SETTING_DEFINITIONS.filter((item) => item.group === 'WORKFLOW').map((item) => item.key),
    [
      'WORKFLOW_REQUIRE_APPOINTMENT_IN',
      'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
      'WORKFLOW_REQUIRE_REPAIR',
      'WORKFLOW_REQUIRE_RELEASE_ORDER',
      'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
      'APPOINTMENT_GRACE_MINUTES',
      'WORKFLOW_ENFORCED_SINCE',
    ],
  );
  assert.deepEqual(
    SETTING_GROUPS.map((group) => group.label),
    ['Vận hành', 'Luồng ContPark'],
  );
});

test('integer validation keeps the existing range message', () => {
  const ttl = definition('GATE_PASS_TTL_HOURS');
  assert.equal(validateSettingValue(ttl, '24'), null);
  assert.equal(validateSettingValue(ttl, ' 48 '), null);
  assert.equal(validateSettingValue(ttl, '0'), 'Nhập số nguyên từ 1 đến 168.');
  assert.equal(validateSettingValue(ttl, '2.5'), 'Nhập số nguyên từ 1 đến 168.');
  assert.equal(validateSettingValue(ttl, ''), 'Nhập số nguyên từ 1 đến 168.');
  const grace = definition('APPOINTMENT_GRACE_MINUTES');
  assert.equal(validateSettingValue(grace, '0'), null);
  assert.equal(validateSettingValue(grace, '1440'), null);
  assert.equal(validateSettingValue(grace, '1441'), 'Nhập số nguyên từ 0 đến 1440.');
});

test('boolean and datetime validation', () => {
  const repair = definition('WORKFLOW_REQUIRE_REPAIR');
  assert.equal(validateSettingValue(repair, 'true'), null);
  assert.equal(validateSettingValue(repair, 'false'), null);
  assert.equal(validateSettingValue(repair, 'yes'), 'Giá trị bật/tắt không hợp lệ.');
  const since = definition('WORKFLOW_ENFORCED_SINCE');
  assert.equal(validateSettingValue(since, '2026-12-09T08:30'), null);
  assert.equal(validateSettingValue(since, ''), 'Nhập ngày giờ hợp lệ.');
  assert.equal(validateSettingValue(since, 'abc'), 'Nhập ngày giờ hợp lệ.');
  assert.equal(validateSettingValue(since, '2026-13-40T99:99'), 'Nhập ngày giờ hợp lệ.');
});

test('draft values fall back to defaults and trim on save', () => {
  assert.equal(toDraftValue(definition('GATE_PASS_TTL_HOURS'), undefined), '24');
  assert.equal(toDraftValue(definition('GATE_PASS_TTL_HOURS'), '72'), '72');
  assert.equal(toDraftValue(definition('WORKFLOW_REQUIRE_REPAIR'), undefined), 'true');
  assert.equal(toDraftValue(definition('WORKFLOW_REQUIRE_REPAIR'), 'false'), 'false');
  assert.equal(fromDraftValue(definition('GATE_PASS_TTL_HOURS'), ' 48 '), '48');
});

test('datetime drafts round-trip through local time', () => {
  const since = definition('WORKFLOW_ENFORCED_SINCE');
  const iso = '2026-12-09T01:30:00.000Z';
  const draft = toDraftValue(since, iso);
  assert.match(draft, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(fromDraftValue(since, draft), iso);
  assert.equal(toDraftValue(since, undefined), '');
  assert.equal(toDraftValue(since, 'not-a-date'), '');
});

test('parseSettingRows tolerates typed values and skips broken rows', () => {
  assert.deepEqual(
    parseSettingRows([
      { key: 'GATE_PASS_TTL_HOURS', value: '48', type: 'integer' },
      { key: 'WORKFLOW_REQUIRE_REPAIR', value: false },
      { key: 'APPOINTMENT_GRACE_MINUTES', value: 30 },
      { key: 'BROKEN', value: { nested: true } },
      { value: '1' },
      null,
      'GATE_IN_SLA_MINUTES',
    ]),
    {
      GATE_PASS_TTL_HOURS: '48',
      WORKFLOW_REQUIRE_REPAIR: 'false',
      APPOINTMENT_GRACE_MINUTES: '30',
    },
  );
});

test('defaults, switch state and readable values', () => {
  const repair = definition('WORKFLOW_REQUIRE_REPAIR');
  assert.equal(defaultSettingValue(repair), 'true');
  assert.equal(defaultSettingValue(definition('APPOINTMENT_GRACE_MINUTES')), '60');
  assert.equal(defaultSettingValue(definition('WORKFLOW_ENFORCED_SINCE')), null);
  assert.equal(formatSettingValue(repair, 'true'), 'Bật');
  assert.equal(formatSettingValue(repair, 'false'), 'Tắt');
  assert.equal(formatSettingValue(definition('GATE_PASS_TTL_HOURS'), '24'), '24');
  assert.equal(formatSettingValue(definition('WORKFLOW_ENFORCED_SINCE'), undefined), 'Chưa đặt');
  if (repair.type !== 'boolean') throw new Error('WORKFLOW_REQUIRE_REPAIR must be boolean');
  assert.equal(isSettingOn(repair, undefined), true);
  assert.equal(isSettingOn(repair, 'false'), false);
  assert.equal(isSettingOn(repair, 'true'), true);
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/web exec tsx --test src/services/setting-definitions.test.ts`
Expected: FAIL, lỗi không tìm thấy module `./setting-definitions`.

- [ ] **Step 3: Viết `setting-definitions.ts`**

Tạo `apps/web/src/services/setting-definitions.ts`:

```ts
export type SettingType = 'integer' | 'boolean' | 'datetime';
export type SettingGroupId = 'OPERATIONS' | 'WORKFLOW';

interface SettingDefinitionBase {
  key: string;
  label: string;
  description?: string;
  group: SettingGroupId;
}

export interface IntegerSettingDefinition extends SettingDefinitionBase {
  type: 'integer';
  defaultValue: number;
  min: number;
  max: number;
}

export interface BooleanSettingDefinition extends SettingDefinitionBase {
  type: 'boolean';
  defaultValue: boolean;
  /** Câu hỏi xác nhận khi người dùng tắt công tắc. */
  disableWarning?: string;
}

export interface DatetimeSettingDefinition extends SettingDefinitionBase {
  type: 'datetime';
  /** API ghi mốc lúc migrate nên không có mặc định cố định và không có nút khôi phục. */
  defaultValue: null;
  /** Câu hỏi xác nhận trước khi lưu giá trị mới. */
  changeWarning?: string;
}

export type SettingDefinition =
  | IntegerSettingDefinition
  | BooleanSettingDefinition
  | DatetimeSettingDefinition;

export interface SettingGroup {
  id: SettingGroupId;
  label: string;
  description: string;
}

export const SETTING_GROUPS: readonly SettingGroup[] = [
  { id: 'OPERATIONS', label: 'Vận hành', description: 'Thời hạn lưu bãi, hiệu lực phiếu, SLA và cảnh báo công nợ.' },
  {
    id: 'WORKFLOW',
    label: 'Luồng ContPark',
    description: 'Bật hoặc tắt các chốt chặn tại cổng và việc tự sinh Work Instruction.',
  },
];

export const SETTING_DEFINITIONS: readonly SettingDefinition[] = [
  {
    key: 'BILLING_FREE_STORAGE_DAYS',
    label: 'Lưu bãi miễn phí (ngày)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 5,
    min: 0,
    max: 36500,
  },
  {
    key: 'GATE_PASS_TTL_HOURS',
    label: 'Hiệu lực Gate Pass (giờ)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 24,
    min: 1,
    max: 168,
  },
  {
    key: 'GATE_IN_SLA_MINUTES',
    label: 'SLA tiếp nhận cổng (phút)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 120,
    min: 1,
    max: 525600,
  },
  {
    key: 'YARD_ASSIGN_SLA_MINUTES',
    label: 'SLA xếp vị trí (phút)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 60,
    min: 1,
    max: 525600,
  },
  {
    key: 'OVERDUE_DEBT_DAYS',
    label: 'Cảnh báo sau số ngày quá hạn nợ',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 30,
    min: 1,
    max: 36500,
  },
  {
    key: 'WORKFLOW_REQUIRE_APPOINTMENT_IN',
    label: 'Bắt buộc lịch hẹn khi xe vào',
    description: 'Gate-in bị chặn nếu xe không có lịch hẹn chiều vào khớp biển số hoặc số container trong khung giờ.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt lịch hẹn xe vào? Xe không có lịch hẹn sẽ được gate-in bình thường.',
  },
  {
    key: 'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
    label: 'Bắt buộc lịch hẹn khi xe ra',
    description: 'Cấp Gate Pass và gate-out bị chặn nếu không có lịch hẹn chiều ra còn hiệu lực.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt lịch hẹn xe ra? Gate Pass và gate-out sẽ không còn kiểm tra lịch hẹn.',
  },
  {
    key: 'WORKFLOW_REQUIRE_REPAIR',
    label: 'Container hỏng phải sửa xong mới xuất',
    description: 'Chặn cấp Gate Pass khi container còn hư hỏng hoặc lệnh sửa chưa hoàn tất.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt sửa chữa? Container hỏng sẽ được cấp Gate Pass mà không cần sửa xong.',
  },
  {
    key: 'WORKFLOW_REQUIRE_RELEASE_ORDER',
    label: 'Bắt buộc Release Order trước Gate Pass',
    description: 'Chỉ cấp Gate Pass khi container có Release Order đã duyệt.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt Release Order? Gate Pass sẽ được cấp mà không cần Release Order.',
  },
  {
    key: 'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
    label: 'Tự sinh Work Instruction',
    description: 'Tự tạo và tự đóng lệnh tác nghiệp theo sự kiện cổng, bãi và sửa chữa.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt tự sinh Work Instruction? Điều độ sẽ phải tạo lệnh tác nghiệp thủ công.',
  },
  {
    key: 'APPOINTMENT_GRACE_MINUTES',
    label: 'Biên dung sai lịch hẹn (phút)',
    description: 'Xe đến sớm hơn giờ bắt đầu hoặc trễ hơn giờ kết thúc trong khoảng này vẫn được tính là đúng hẹn.',
    group: 'WORKFLOW',
    type: 'integer',
    defaultValue: 60,
    min: 0,
    max: 1440,
  },
  {
    key: 'WORKFLOW_ENFORCED_SINCE',
    label: 'Áp dụng chốt chặn từ thời điểm',
    description: 'Visit tạo trước mốc này được miễn mọi chốt.',
    group: 'WORKFLOW',
    type: 'datetime',
    defaultValue: null,
    changeWarning: 'Đổi mốc áp dụng chốt chặn? Visit tạo trước mốc mới sẽ được miễn mọi chốt.',
  },
];

export function settingDefinition(key: string): SettingDefinition | undefined {
  return SETTING_DEFINITIONS.find((item) => item.key === key);
}

/** Giá trị mặc định dạng chuỗi như API lưu; `null` khi không có mặc định cố định. */
export function defaultSettingValue(definition: SettingDefinition): string | null {
  if (definition.type === 'datetime') return null;
  return String(definition.defaultValue);
}

export function normalizeSettingValue(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** Đọc danh sách `{ key, value }` từ `GET /admin/settings`, bỏ qua dòng không đọc được. */
export function parseSettingRows(rows: readonly unknown[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const row of rows) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) continue;
    const { key, value } = row as { key?: unknown; value?: unknown };
    if (typeof key !== 'string' || !key) continue;
    const normalized = normalizeSettingValue(value);
    if (normalized !== null) values[key] = normalized;
  }
  return values;
}

export function isSettingOn(definition: BooleanSettingDefinition, stored: string | undefined): boolean {
  if (stored === undefined) return definition.defaultValue;
  return stored === 'true';
}

const pad = (value: number) => String(value).padStart(2, '0');
const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/;

function isValidLocalDatetime(value: string): boolean {
  const match = LOCAL_DATETIME_PATTERN.exec(value);
  if (!match) return false;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date.getHours() === hour &&
    date.getMinutes() === minute
  );
}

/** Chuyển giá trị đã lưu sang giá trị của ô nhập. Datetime đổi ISO → `YYYY-MM-DDTHH:mm` theo giờ máy. */
export function toDraftValue(definition: SettingDefinition, stored: string | undefined): string {
  if (definition.type !== 'datetime') return stored ?? String(definition.defaultValue);
  if (!stored) return '';
  const date = new Date(stored);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Chuyển giá trị ô nhập sang chuỗi gửi API. Gọi sau `validateSettingValue` trả `null`. */
export function fromDraftValue(definition: SettingDefinition, draft: string): string {
  const trimmed = draft.trim();
  if (definition.type !== 'datetime') return trimmed;
  return new Date(trimmed).toISOString();
}

export function validateSettingValue(definition: SettingDefinition, draft: string): string | null {
  const value = draft.trim();
  switch (definition.type) {
    case 'integer': {
      const parsed = Number(value);
      const valid =
        /^\d+$/.test(value) &&
        Number.isSafeInteger(parsed) &&
        parsed >= definition.min &&
        parsed <= definition.max;
      return valid ? null : `Nhập số nguyên từ ${definition.min} đến ${definition.max}.`;
    }
    case 'boolean':
      return value === 'true' || value === 'false' ? null : 'Giá trị bật/tắt không hợp lệ.';
    case 'datetime':
      return isValidLocalDatetime(value) ? null : 'Nhập ngày giờ hợp lệ.';
  }
}

export function formatSettingValue(definition: SettingDefinition, value: string | null | undefined): string {
  if (definition.type === 'boolean') return value === 'true' ? 'Bật' : 'Tắt';
  if (definition.type === 'datetime') {
    if (!value) return 'Chưa đặt';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Chưa đặt' : date.toLocaleString('vi-VN');
  }
  return value ?? '';
}
```

`isValidLocalDatetime` dựng lại `Date` từ các thành phần và so sánh ngược, nên `2026-13-40T99:99` bị loại thay vì bị JS tự cộng dồn sang tháng sau.

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/web exec tsx --test src/services/setting-definitions.test.ts`
Expected: PASS 7 test.

- [ ] **Step 5: Viết lại `SettingsView.tsx`**

Mở file hiện tại và đối chiếu trước khi thay: phải giữ export tên `SettingsView` (được `App.tsx` import), quyền `settings.manage`, endpoint `GET /admin/settings`, `PATCH /admin/settings/:key` với body `{ value }`, `DELETE /admin/settings/:key`, và các chuỗi "Cấu hình vận hành", "Thử lại", "Đang tải cấu hình…", "Đã lưu …", "Khôi phục mặc định (…)". Nếu file có chi tiết khác ngoài những thứ trên, giữ lại chi tiết đó trong bản mới.

Thay toàn bộ `apps/web/src/components/SettingsView.tsx` bằng:

```tsx
import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../services/api/client';
import { hasWebPermission } from '../services/permissions';
import { useApp } from '../context/AppContext';
import { unwrapList } from '../services/mappers/api-response.mapper';
import {
  SETTING_DEFINITIONS,
  SETTING_GROUPS,
  defaultSettingValue,
  formatSettingValue,
  fromDraftValue,
  isSettingOn,
  parseSettingRows,
  toDraftValue,
  validateSettingValue,
  type BooleanSettingDefinition,
  type SettingDefinition,
} from '../services/setting-definitions';

type InputSettingDefinition = Exclude<SettingDefinition, BooleanSettingDefinition>;

function initialDrafts(saved: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    SETTING_DEFINITIONS.map((definition) => [definition.key, toDraftValue(definition, saved[definition.key])]),
  );
}

function canReset(definition: SettingDefinition, stored: string | undefined): boolean {
  const fallback = defaultSettingValue(definition);
  return fallback !== null && stored !== undefined && stored !== fallback;
}

export function SettingsView() {
  const { currentUser } = useApp();
  const canWrite = hasWebPermission(currentUser, 'settings.manage');
  const [saved, setSaved] = useState<Record<string, string>>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const busy = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    setSaved(undefined);
    setError('');
    apiClient
      .get('/admin/settings', { signal: abort.signal })
      .then((body) => {
        if (abort.signal.aborted) return;
        const values = parseSettingRows(unwrapList(body));
        setSaved(values);
        setDraft(initialDrafts(values));
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được cấu hình.');
      });
    return () => abort.abort();
  }, [currentUser.id, retry]);

  /** `value === null` nghĩa là khôi phục mặc định (DELETE). */
  async function persist(definition: SettingDefinition, value: string | null) {
    if (!canWrite || busy.current || !saved) return;
    busy.current = true;
    setPending(definition.key);
    setError('');
    setNotice('');
    try {
      const path = '/admin/settings/' + definition.key;
      if (value === null) await apiClient.delete(path);
      else await apiClient.patch(path, { value });
      const next = { ...saved };
      if (value === null) delete next[definition.key];
      else next[definition.key] = value;
      setSaved(next);
      setDraft((old) => ({ ...old, [definition.key]: toDraftValue(definition, next[definition.key]) }));
      setNotice('Đã lưu ' + definition.label + '.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được cấu hình.');
    } finally {
      busy.current = false;
      setPending('');
    }
  }

  function submit(definition: InputSettingDefinition) {
    const current = draft[definition.key] ?? '';
    const problem = validateSettingValue(definition, current);
    if (problem) {
      setNotice('');
      setError(problem);
      return;
    }
    if (definition.type === 'datetime' && definition.changeWarning && !window.confirm(definition.changeWarning)) return;
    void persist(definition, fromDraftValue(definition, current));
  }

  function reset(definition: SettingDefinition) {
    const fallback = defaultSettingValue(definition);
    if (fallback === null) return;
    if (!window.confirm('Khôi phục ' + definition.label + ' về ' + formatSettingValue(definition, fallback) + '?')) return;
    void persist(definition, null);
  }

  function toggle(definition: BooleanSettingDefinition, values: Record<string, string>) {
    const nextOn = !isSettingOn(definition, values[definition.key]);
    if (!nextOn && definition.disableWarning && !window.confirm(definition.disableWarning)) return;
    void persist(definition, nextOn ? 'true' : 'false');
  }

  function renderResetButton(definition: SettingDefinition, values: Record<string, string>) {
    if (!canWrite || !canReset(definition, values[definition.key])) return null;
    return (
      <button type="button" className="px-3 py-2 underline" disabled={!!pending} onClick={() => reset(definition)}>
        {`Khôi phục mặc định (${formatSettingValue(definition, defaultSettingValue(definition))})`}
      </button>
    );
  }

  function renderSwitch(definition: BooleanSettingDefinition, values: Record<string, string>) {
    const on = isSettingOn(definition, values[definition.key]);
    const labelId = `setting-${definition.key}-label`;
    const hintId = `setting-${definition.key}-hint`;
    return (
      <div
        key={definition.key}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4"
      >
        <div className="min-w-0 flex-1">
          <p id={labelId} className="text-sm font-medium">
            {definition.label}
          </p>
          {definition.description ? (
            <p id={hintId} className="mt-1 text-xs text-slate-500">
              {definition.description}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby={labelId}
            aria-describedby={definition.description ? hintId : undefined}
            disabled={!canWrite || !!pending}
            onClick={() => toggle(definition, values)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-60 ${
              on ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${
                on ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
          <span className="w-20 text-sm text-slate-700">
            {pending === definition.key ? 'Đang lưu…' : on ? 'Đang bật' : 'Đang tắt'}
          </span>
          {renderResetButton(definition, values)}
        </div>
      </div>
    );
  }

  function renderInput(definition: InputSettingDefinition, values: Record<string, string>) {
    const current = draft[definition.key] ?? '';
    const dirty = current !== toDraftValue(definition, values[definition.key]);
    const hintId = `setting-${definition.key}-hint`;
    const onChange = (value: string) => setDraft((old) => ({ ...old, [definition.key]: value }));
    return (
      <form
        key={definition.key}
        onSubmit={(e) => {
          e.preventDefault();
          submit(definition);
        }}
        className="flex flex-wrap gap-3 items-end rounded-xl border bg-white p-4"
      >
        <label className="grid gap-1 text-sm font-medium">
          {definition.label}
          {definition.type === 'integer' ? (
            <input
              className="rounded-md border px-3 py-2"
              type="number"
              required
              min={definition.min}
              max={definition.max}
              step={1}
              value={current}
              aria-describedby={definition.description ? hintId : undefined}
              disabled={!canWrite || !!pending}
              onChange={(e) => onChange(e.target.value)}
            />
          ) : (
            <input
              className="rounded-md border px-3 py-2"
              type="datetime-local"
              required
              value={current}
              aria-describedby={definition.description ? hintId : undefined}
              disabled={!canWrite || !!pending}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
        </label>
        {canWrite && (
          <>
            <button className="px-3 py-2 text-blue-700 underline" disabled={!!pending || !dirty}>
              {pending === definition.key ? 'Đang lưu…' : 'Lưu'}
            </button>
            {renderResetButton(definition, values)}
          </>
        )}
        {definition.description ? (
          <p id={hintId} className="basis-full text-xs text-slate-500">
            {definition.type === 'datetime'
              ? `${definition.description} Giá trị đang lưu: ${formatSettingValue(definition, values[definition.key])}.`
              : definition.description}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <section className="space-y-4">
      <h2 className="text-page font-semibold">Cấu hình vận hành</h2>
      {error && (
        <p role="alert" className="text-rose-800">
          {error}{' '}
          {!saved && (
            <button className="underline" onClick={() => setRetry((n) => n + 1)}>
              Thử lại
            </button>
          )}
        </p>
      )}
      {notice && (
        <p role="status" className="text-emerald-800">
          {notice}
        </p>
      )}
      {!error && !saved && <p role="status">Đang tải cấu hình…</p>}
      {saved &&
        SETTING_GROUPS.map((group) => (
          <section key={group.id} aria-labelledby={`settings-group-${group.id}`} className="space-y-3">
            <div>
              <h3 id={`settings-group-${group.id}`} className="text-base font-semibold text-slate-800">
                {group.label}
              </h3>
              <p className="text-xs text-slate-500">{group.description}</p>
            </div>
            {SETTING_DEFINITIONS.filter((definition) => definition.group === group.id).map((definition) =>
              definition.type === 'boolean' ? renderSwitch(definition, saved) : renderInput(definition, saved),
            )}
          </section>
        ))}
    </section>
  );
}
```

Khác bản cũ có chủ đích:
- Công tắc boolean lưu ngay khi bấm. Tắt một chốt phải xác nhận qua `window.confirm(disableWarning)`. Bật lại không hỏi.
- Đổi `WORKFLOW_ENFORCED_SINCE` phải xác nhận. Ô datetime-local giữ chuỗi giờ máy trong draft, chỉ đổi sang ISO lúc gửi.
- Nút "Khôi phục mặc định" chỉ hiện khi giá trị đang lưu khác mặc định. Migration của plan 01 ghi sẵn 7 key, nên nếu hiện mọi lúc thì nút sẽ luôn có mặt dù không có gì để khôi phục.
- Dòng dữ liệu hỏng bị bỏ qua (dùng mặc định) thay vì ném 'Dữ liệu cấu hình không hợp lệ.' cho cả trang.

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/web exec tsx --test src/services/setting-definitions.test.ts` → PASS.
Run: `pnpm --filter @icd/web typecheck` → không lỗi.
File đã đổi: `services/setting-definitions.ts`, `services/setting-definitions.test.ts`, `components/SettingsView.tsx`.

---

## Task 15: Mobile — `workflow-display` (test `.cjs`) và `workflow.api`

**Files:**
- Create: `apps/mobile/src/features/workflow/workflow-display.ts`
- Test: `apps/mobile/tests/workflow-display.test.cjs`
- Create: `apps/mobile/src/features/workflow/workflow.api.ts`

Test mobile nạp file TS bằng `ts.transpileModule` rồi `Module._compile` (xem `tests/inspection-display.test.cjs`), nên `workflow-display.ts` **không được có import**. Biến thể badge được khai báo lại thành union cùng giá trị với `StatusVariant` trong `components/StatusBadge.tsx`, để gán sang được mà không cần import. `ApiError` mobile giữ envelope ở `body`.

- [ ] **Step 1: Viết test thất bại**

Tạo `apps/mobile/tests/workflow-display.test.cjs`:

```js
/* global require, __dirname, module */
/* eslint-disable @typescript-eslint/no-require-imports -- Node regression harness uses CommonJS. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');

function loadDisplay() {
  const filename = path.resolve(__dirname, '../src/features/workflow/workflow-display.ts');
  assert.ok(fs.existsSync(filename), 'Workflow display helper must exist');
  const source = fs.readFileSync(filename, 'utf8');
  assert.equal(/^\s*import\s/m.test(source), false, 'workflow-display.ts must stay import-free');
  const loaded = new Module(filename, module);
  loaded._compile(
    ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    filename,
  );
  return loaded.exports;
}

test('stage display maps labels and badge variants', () => {
  const { workflowStageDisplay } = loadDisplay();
  assert.deepEqual(workflowStageDisplay('DAMAGED'), { label: 'Hỏng', variant: 'danger' });
  assert.deepEqual(workflowStageDisplay('UNDER_REPAIR'), { label: 'Đang sửa', variant: 'warning' });
  assert.deepEqual(workflowStageDisplay('READY'), { label: 'Sẵn sàng', variant: 'success' });
  assert.deepEqual(workflowStageDisplay('RELEASED'), { label: 'Đã release', variant: 'primary' });
  assert.deepEqual(workflowStageDisplay('IN_YARD'), { label: 'Đã vào', variant: 'info' });
  assert.deepEqual(workflowStageDisplay('AWAITING_APPOINTMENT'), { label: 'Chờ hẹn', variant: 'neutral' });
  assert.deepEqual(workflowStageDisplay('EXITED'), { label: 'Đã ra', variant: 'neutral' });
  assert.equal(workflowStageDisplay(null), null);
  assert.equal(workflowStageDisplay(undefined), null);
  assert.equal(workflowStageDisplay('UNKNOWN'), null);
});

test('parseCheckpointFailure reads the mobile ApiError body envelope', () => {
  const { parseCheckpointFailure } = loadDisplay();
  const error = Object.assign(new Error('Bị chặn'), {
    status: 409,
    body: {
      error: {
        code: 'CHECKPOINT_FAILED',
        message: 'Bị chặn tại chốt vào cổng',
        details: {
          stage: 'GATE_IN',
          failures: [
            { code: 'APPOINTMENT_MISSING', message: '', overridable: true, troubleCaseId: 'tc-1' },
            { code: '', message: 'dòng hỏng bị bỏ qua' },
          ],
        },
      },
      requestId: 'req-1',
    },
  });
  assert.deepEqual(parseCheckpointFailure(error), {
    stage: 'GATE_IN',
    message: 'Bị chặn tại chốt vào cổng',
    failures: [
      { code: 'APPOINTMENT_MISSING', message: 'Chưa có lịch hẹn xe', overridable: true, troubleCaseId: 'tc-1' },
    ],
  });
});

test('parseCheckpointFailure falls back to a stage message and ignores other errors', () => {
  const { parseCheckpointFailure } = loadDisplay();
  assert.deepEqual(
    parseCheckpointFailure({
      status: 409,
      body: {
        error: {
          code: 'CHECKPOINT_FAILED',
          details: { stage: 'GATE_OUT', failures: [{ code: 'APPOINTMENT_OUT_OF_WINDOW', message: 'Trễ 2 giờ' }] },
        },
      },
    }),
    {
      stage: 'GATE_OUT',
      message: 'Bị chặn tại chốt Ra cổng',
      failures: [{ code: 'APPOINTMENT_OUT_OF_WINDOW', message: 'Trễ 2 giờ', overridable: false, troubleCaseId: null }],
    },
  );
  assert.equal(parseCheckpointFailure(new Error('offline')), null);
  assert.equal(parseCheckpointFailure(null), null);
  assert.equal(parseCheckpointFailure({ status: 409, body: { error: { code: 'TROUBLE_CASE_OPEN', message: 'x' } } }), null);
  assert.equal(
    parseCheckpointFailure({ status: 409, body: { error: { code: 'CHECKPOINT_FAILED', details: { stage: 'NOPE', failures: [] } } } }),
    null,
  );
});

test('checkpointRows flattens stages in gate order with readable labels', () => {
  const { checkpointRows } = loadDisplay();
  const rows = checkpointRows({
    visitId: 'v1',
    stage: 'DAMAGED',
    hasOpenTroubleCase: true,
    checkpoints: {
      GATE_PASS: [{ code: 'REPAIR_PENDING', status: 'FAIL', message: 'Còn lệnh sửa', overridable: false, troubleCaseId: 'tc-2' }],
      GATE_IN: [{ code: 'APPOINTMENT_MISSING', status: 'OVERRIDDEN', message: '', overridable: true }],
      GATE_OUT: [{ code: 'APPOINTMENT_MISSING', status: 'WHATEVER' }],
    },
  });
  assert.deepEqual(
    rows.map((row) => [row.stage, row.code, row.statusLabel, row.variant]),
    [
      ['GATE_IN', 'APPOINTMENT_MISSING', 'Đã duyệt vượt', 'warning'],
      ['GATE_PASS', 'REPAIR_PENDING', 'Chặn', 'danger'],
    ],
  );
  assert.equal(rows[0].label, 'Chưa có lịch hẹn xe');
  assert.equal(rows[0].stageLabel, 'Vào cổng');
  assert.equal(rows[0].message, '');
  assert.equal(rows[1].message, 'Còn lệnh sửa');
  assert.deepEqual(checkpointRows(null), []);
  assert.deepEqual(checkpointRows({ checkpoints: 'broken' }), []);
});

test('openTroubleCaseCount counts only OPEN cases', () => {
  const { openTroubleCaseCount } = loadDisplay();
  assert.equal(openTroubleCaseCount({ troubleCases: [{ status: 'OPEN' }, { status: 'OVERRIDDEN' }, { status: 'OPEN' }] }), 2);
  assert.equal(openTroubleCaseCount({ troubleCases: 'broken' }), 0);
  assert.equal(openTroubleCaseCount(null), 0);
});

test('unwrapWorkflowResponse accepts a bare DTO or a data envelope', () => {
  const { unwrapWorkflowResponse } = loadDisplay();
  const dto = { visitId: 'v1', stage: 'READY', hasOpenTroubleCase: false, checkpoints: {} };
  assert.equal(unwrapWorkflowResponse(dto), dto);
  assert.equal(unwrapWorkflowResponse({ data: dto }), dto);
  assert.equal(unwrapWorkflowResponse(null), null);
  assert.equal(unwrapWorkflowResponse('oops'), null);
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/mobile test`
Expected: FAIL ở `workflow-display.test.cjs` với "Workflow display helper must exist". Các test khác vẫn PASS.

- [ ] **Step 3: Viết `workflow-display.ts`**

Tạo `apps/mobile/src/features/workflow/workflow-display.ts`:

```ts
// Import-free on purpose: tests/workflow-display.test.cjs loads this file with ts.transpileModule.

export type WorkflowStage =
  | 'AWAITING_APPOINTMENT'
  | 'IN_YARD'
  | 'DAMAGED'
  | 'UNDER_REPAIR'
  | 'READY'
  | 'RELEASED'
  | 'EXITED';
export type CheckpointStage = 'GATE_IN' | 'GATE_PASS' | 'GATE_OUT';
export type CheckpointStatus = 'PASS' | 'FAIL' | 'OVERRIDDEN' | 'SKIPPED';
/** Same values as `StatusVariant` in components/StatusBadge.tsx. */
export type BadgeVariant = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export type CheckpointResultDto = {
  stage?: string;
  code: string;
  status: string;
  message?: string;
  overridable?: boolean;
  troubleCaseId?: string | null;
};

export type TroubleCaseSummaryDto = {
  id: string;
  stage: string;
  checkpointCode: string;
  status: string;
  overrideReason?: string | null;
  openedAt?: string;
};

export type VisitWorkflowDto = {
  visitId: string;
  stage: WorkflowStage | null;
  hasOpenTroubleCase: boolean;
  checkpoints: Partial<Record<CheckpointStage, CheckpointResultDto[]>>;
  troubleCases?: TroubleCaseSummaryDto[];
};

export type CheckpointFailureItem = {
  code: string;
  message: string;
  overridable: boolean;
  troubleCaseId: string | null;
};

export type CheckpointFailure = {
  stage: CheckpointStage;
  message: string;
  failures: CheckpointFailureItem[];
};

export type CheckpointRow = {
  stage: CheckpointStage;
  stageLabel: string;
  code: string;
  label: string;
  status: CheckpointStatus;
  statusLabel: string;
  variant: BadgeVariant;
  message: string;
};

const WORKFLOW_STAGE_LABELS: Record<WorkflowStage, string> = {
  AWAITING_APPOINTMENT: 'Chờ hẹn',
  IN_YARD: 'Đã vào',
  DAMAGED: 'Hỏng',
  UNDER_REPAIR: 'Đang sửa',
  READY: 'Sẵn sàng',
  RELEASED: 'Đã release',
  EXITED: 'Đã ra',
};

const WORKFLOW_STAGE_VARIANTS: Record<WorkflowStage, BadgeVariant> = {
  AWAITING_APPOINTMENT: 'neutral',
  IN_YARD: 'info',
  DAMAGED: 'danger',
  UNDER_REPAIR: 'warning',
  READY: 'success',
  RELEASED: 'primary',
  EXITED: 'neutral',
};

export const CHECKPOINT_STAGES: readonly CheckpointStage[] = ['GATE_IN', 'GATE_PASS', 'GATE_OUT'];

export const CHECKPOINT_STAGE_LABELS: Record<CheckpointStage, string> = {
  GATE_IN: 'Vào cổng',
  GATE_PASS: 'Cấp phiếu ra',
  GATE_OUT: 'Ra cổng',
};

const CHECKPOINT_LABELS: Record<string, string> = {
  APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe',
  APPOINTMENT_OUT_OF_WINDOW: 'Xe đến ngoài khung giờ hẹn',
  OPERATIONAL_HOLD: 'Container đang bị giữ (hold)',
  REPAIR_PENDING: 'Container hỏng chưa sửa xong',
  RELEASE_ORDER_MISSING: 'Chưa có Release Order hợp lệ',
  OUTBOUND_APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe ra',
};

const CHECKPOINT_STATUS_LABELS: Record<CheckpointStatus, string> = {
  PASS: 'Đạt',
  FAIL: 'Chặn',
  OVERRIDDEN: 'Đã duyệt vượt',
  SKIPPED: 'Bỏ qua',
};

const CHECKPOINT_STATUS_VARIANTS: Record<CheckpointStatus, BadgeVariant> = {
  PASS: 'success',
  FAIL: 'danger',
  OVERRIDDEN: 'warning',
  SKIPPED: 'neutral',
};

type UnknownRecord = Record<string, unknown>;

function asObject(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

function isWorkflowStage(value: unknown): value is WorkflowStage {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(WORKFLOW_STAGE_LABELS, value);
}

function isCheckpointStage(value: unknown): value is CheckpointStage {
  return typeof value === 'string' && (CHECKPOINT_STAGES as readonly string[]).includes(value);
}

function isCheckpointStatus(value: unknown): value is CheckpointStatus {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CHECKPOINT_STATUS_LABELS, value);
}

export function workflowStageDisplay(stage: unknown): { label: string; variant: BadgeVariant } | null {
  if (!isWorkflowStage(stage)) return null;
  return { label: WORKFLOW_STAGE_LABELS[stage], variant: WORKFLOW_STAGE_VARIANTS[stage] };
}

export function checkpointLabel(code: string): string {
  return CHECKPOINT_LABELS[code] ?? code;
}

// Mobile ApiError keeps the envelope `{ error: { code, message, details }, requestId }` in `body`.
function errorBody(error: unknown): UnknownRecord | null {
  const root = asObject(error);
  if (!root) return null;
  for (const candidate of [root.body, root.payload, root]) {
    const container = asObject(candidate);
    if (!container) continue;
    const nested = asObject(container.error);
    if (nested && typeof nested.code === 'string') return nested;
    if (typeof container.code === 'string') return container;
  }
  return null;
}

export function parseCheckpointFailure(error: unknown): CheckpointFailure | null {
  const body = errorBody(error);
  if (!body || body.code !== 'CHECKPOINT_FAILED') return null;
  const details = asObject(body.details);
  if (!details || !isCheckpointStage(details.stage) || !Array.isArray(details.failures)) return null;
  const stage = details.stage;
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

export function checkpointRows(workflow: unknown): CheckpointRow[] {
  const checkpoints = asObject(asObject(workflow)?.checkpoints);
  if (!checkpoints) return [];
  const rows: CheckpointRow[] = [];
  for (const stage of CHECKPOINT_STAGES) {
    const list = checkpoints[stage];
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const item = asObject(raw);
      if (!item || typeof item.code !== 'string' || !item.code || !isCheckpointStatus(item.status)) continue;
      rows.push({
        stage,
        stageLabel: CHECKPOINT_STAGE_LABELS[stage],
        code: item.code,
        label: checkpointLabel(item.code),
        status: item.status,
        statusLabel: CHECKPOINT_STATUS_LABELS[item.status],
        variant: CHECKPOINT_STATUS_VARIANTS[item.status],
        message: typeof item.message === 'string' ? item.message.trim() : '',
      });
    }
  }
  return rows;
}

export function openTroubleCaseCount(workflow: unknown): number {
  const cases = asObject(workflow)?.troubleCases;
  if (!Array.isArray(cases)) return 0;
  return cases.filter((item) => asObject(item)?.status === 'OPEN').length;
}

/** `GET /containers/:visitId/workflow` may return the DTO directly or wrapped in `{ data }`. */
export function unwrapWorkflowResponse(raw: unknown): VisitWorkflowDto | null {
  const root = asObject(raw);
  if (!root) return null;
  if (!('checkpoints' in root)) {
    const data = asObject(root.data);
    if (data) return data as unknown as VisitWorkflowDto;
  }
  return root as unknown as VisitWorkflowDto;
}
```

- [ ] **Step 4: Tạo `workflow.api.ts`**

Tạo `apps/mobile/src/features/workflow/workflow.api.ts`:

```ts
import { apiClient } from '../../services/api/api-client';
import { unwrapWorkflowResponse, type VisitWorkflowDto } from './workflow-display';

export const workflowApi = {
  async visit(visitId: string): Promise<VisitWorkflowDto | null> {
    const raw = await apiClient.get<unknown>('/containers/' + encodeURIComponent(visitId) + '/workflow');
    return unwrapWorkflowResponse(raw);
  },
};
```

- [ ] **Step 5: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/mobile test` → PASS toàn bộ, gồm 6 test mới trong `workflow-display.test.cjs`.
Run: `pnpm --filter @icd/mobile typecheck` → không lỗi.

- [ ] **Step 6: Checkpoint**

File đã đổi: `src/features/workflow/workflow-display.ts`, `src/features/workflow/workflow.api.ts`, `tests/workflow-display.test.cjs`.

---

## Task 16: Mobile — màn hình `GateInBlocked` và điều hướng từ `GateInReceipt`

**Files:**
- Test: `apps/mobile/tests/workflow-screens.test.cjs`
- Create: `apps/mobile/src/features/gate-in/screens/GateInBlockedScreen.tsx`
- Modify: `apps/mobile/src/navigation/types.ts`
- Modify: `apps/mobile/src/navigation/GateNavigator.tsx`
- Modify: `apps/mobile/src/features/gate-in/components/GateInReceipt.tsx`

Khi `gateInApi.confirm` ném lỗi 409 `CHECKPOINT_FAILED`, `GateInReceipt` mở màn `GateInBlocked` (push, không replace), nên "QUAY LẠI BIỂU MẪU" trả về biểu mẫu với dữ liệu đã nhập. Mobile không có thao tác duyệt vượt. Theo spec §14, phạm vi mobile chỉ gồm gate-in; gate-out trên mobile vẫn hiện lỗi như cũ.

- [ ] **Step 1: Viết test thất bại**

Tạo `apps/mobile/tests/workflow-screens.test.cjs`:

```js
/* global require, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports -- Node regression harness uses CommonJS. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

function read(relative) {
  const filename = path.resolve(__dirname, '..', relative);
  assert.ok(fs.existsSync(filename), relative + ' must exist');
  return fs.readFileSync(filename, 'utf8');
}

test('gate-in receipt routes checkpoint failures to the blocked screen', () => {
  const receipt = read('src/features/gate-in/components/GateInReceipt.tsx');
  assert.match(receipt, /parseCheckpointFailure\(err\)/);
  assert.match(receipt, /navigation\.navigate\('GateInBlocked'/);
  const navigator = read('src/navigation/GateNavigator.tsx');
  assert.match(navigator, /name="GateInBlocked" component=\{GateInBlockedScreen\}/);
  const types = read('src/navigation/types.ts');
  assert.match(types, /GateInBlocked:\s*\{/);
  const screen = read('src/features/gate-in/screens/GateInBlockedScreen.tsx');
  assert.match(screen, /QUAY LẠI BIỂU MẪU/);
  assert.match(screen, /VỀ MÀN QUÉT/);
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/mobile test`
Expected: FAIL ở `workflow-screens.test.cjs` (chưa có `parseCheckpointFailure(err)` trong `GateInReceipt.tsx`).

- [ ] **Step 3: Thêm route vào `navigation/types.ts`**

Trong `GateStackParamList`, thay:

```ts
  GateInSuccess: {
    visitId: string;
    containerNumber: string;
  };
```

bằng:

```ts
  GateInSuccess: {
    visitId: string;
    containerNumber: string;
  };
  GateInBlocked: {
    visitId: string;
    containerNumber: string;
    stage: 'GATE_IN' | 'GATE_PASS' | 'GATE_OUT';
    message: string;
    failures: Array<{ code: string; message: string; overridable: boolean; troubleCaseId: string | null }>;
  };
```

- [ ] **Step 4: Tạo `GateInBlockedScreen.tsx`**

Tạo `apps/mobile/src/features/gate-in/screens/GateInBlockedScreen.tsx`:

```tsx
import { Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { CompositeNavigationProp, RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenLayout, Card, Notice, useFieldStyles } from '../../../components/ScreenLayout';
import { PrimaryButton } from '../../../components/PrimaryButton';
import { StatusBadge } from '../../../components/StatusBadge';
import { CHECKPOINT_STAGE_LABELS, checkpointLabel } from '../../workflow/workflow-display';
import type { MainTabParamList, GateStackParamList } from '../../../navigation/types';

export function GateInBlockedScreen() {
  const fieldStyles = useFieldStyles();
  const navigation =
    useNavigation<
      CompositeNavigationProp<NativeStackNavigationProp<GateStackParamList>, BottomTabNavigationProp<MainTabParamList>>
    >();
  const { params } = useRoute<RouteProp<GateStackParamList, 'GateInBlocked'>>();
  const stageLabel = CHECKPOINT_STAGE_LABELS[params.stage] ?? params.stage;
  return (
    <ScreenLayout title="Bị chặn tại chốt" subtitle={params.containerNumber} onBack={() => navigation.goBack()}>
      <Notice message={params.message} />
      <Card title={`Chốt ${stageLabel}`}>
        {params.failures.map((failure) => {
          const label = checkpointLabel(failure.code);
          return (
            <View key={failure.code} style={{ gap: 6 }}>
              <Text style={fieldStyles.value}>{label}</Text>
              {failure.message && failure.message !== label ? (
                <Text style={fieldStyles.muted}>{failure.message}</Text>
              ) : null}
              <StatusBadge
                label={failure.overridable ? 'Quản lý có thể duyệt vượt' : 'Không thể duyệt vượt'}
                variant={failure.overridable ? 'warning' : 'danger'}
              />
            </View>
          );
        })}
      </Card>
      <Card title="Cần làm gì">
        <Text style={fieldStyles.muted}>
          Gate-in chưa được ghi nhận. Báo quản lý xử lý tại Cổng sự cố trên web, hoặc bổ sung thông tin còn thiếu (ví dụ lịch hẹn xe) rồi xác nhận lại.
        </Text>
      </Card>
      <PrimaryButton title="QUAY LẠI BIỂU MẪU" onPress={() => navigation.goBack()} />
      <PrimaryButton
        title="VỀ MÀN QUÉT"
        variant="secondary"
        onPress={() => navigation.reset({ index: 0, routes: [{ name: 'GateInScan' }] })}
      />
    </ScreenLayout>
  );
}
```

- [ ] **Step 5: Đăng ký màn hình trong `GateNavigator.tsx`**

1. Ngay sau dòng `import { DamageEntryScreen } from '../features/gate-in/screens/DamageEntryScreen';` thêm:

```tsx
import { GateInBlockedScreen } from '../features/gate-in/screens/GateInBlockedScreen';
```

2. Ngay sau dòng `          <Stack.Screen name="DamageEntry" component={DamageEntryScreen} />` thêm:

```tsx
          <Stack.Screen name="GateInBlocked" component={GateInBlockedScreen} />
```

Màn hình nằm trong nhánh `canGateIn`, cùng quyền với biểu mẫu gate-in.

- [ ] **Step 6: Điều hướng từ `GateInReceipt.tsx`**

1. Ngay sau dòng `import { TruckArrival } from './TruckArrival';` thêm:

```tsx
import { parseCheckpointFailure } from '../../workflow/workflow-display';
```

2. Trong hàm `confirm`, thay:

```tsx
    } catch (err) {
      setConfirmOpen(false);
      setError(err instanceof Error ? err.message : 'Không thể xác nhận gate-in.');
    } finally {
```

bằng:

```tsx
    } catch (err) {
      setConfirmOpen(false);
      const blocked = parseCheckpointFailure(err);
      if (blocked) {
        setError(blocked.message);
        navigation.navigate('GateInBlocked', {
          visitId,
          containerNumber: context?.containerVisit.container.containerNumber ?? visitId,
          stage: blocked.stage,
          message: blocked.message,
          failures: blocked.failures,
        });
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể xác nhận gate-in.');
    } finally {
```

`return` trong `catch` vẫn chạy `finally { setBusy(false); }`. `setError(blocked.message)` giữ thông báo trên biểu mẫu khi người dùng quay lại.

- [ ] **Step 7: Chạy test và typecheck**

Run: `pnpm --filter @icd/mobile test` → PASS.
Run: `pnpm --filter @icd/mobile typecheck` → không lỗi.

- [ ] **Step 8: Checkpoint**

File đã đổi: `tests/workflow-screens.test.cjs`, `src/features/gate-in/screens/GateInBlockedScreen.tsx`, `src/navigation/types.ts`, `src/navigation/GateNavigator.tsx`, `src/features/gate-in/components/GateInReceipt.tsx`.

---

## Task 17: Mobile — `WorkflowChecklistCard` trong `ContainerDetailScreen`

**Files:**
- Create: `apps/mobile/src/features/workflow/WorkflowChecklistCard.tsx`
- Modify: `apps/mobile/src/features/containers/screens/ContainerDetailScreen.tsx`
- Test: `apps/mobile/tests/workflow-screens.test.cjs` (thêm test)

Màn chi tiết đã tải các phần phụ song song bằng `Promise.allSettled` và ghi lỗi từng phần vào `sectionErrors`. Workflow được thêm thành một phần như vậy. Giống `readiness`, kết quả chốt chặn thay đổi theo thời gian, nên **không** ghi vào cache offline.

- [ ] **Step 1: Thêm test thất bại**

Thêm vào cuối `apps/mobile/tests/workflow-screens.test.cjs`:

```js
test('container detail loads the workflow section but never caches it', () => {
  const screen = read('src/features/containers/screens/ContainerDetailScreen.tsx');
  assert.match(screen, /key: 'workflow', label: 'Chốt chặn'/);
  assert.equal((screen.match(/workflow: _workflow/g) || []).length, 2);
  assert.match(screen, /<WorkflowChecklistCard workflow=\{sections\.workflow\} \/>/);
  const card = read('src/features/workflow/WorkflowChecklistCard.tsx');
  assert.match(card, /Chỉ xem\. Duyệt vượt và kiểm tra lại thực hiện trên web tại Cổng sự cố\./);
});
```

Run: `pnpm --filter @icd/mobile test` → FAIL ở test mới.

- [ ] **Step 2: Tạo `WorkflowChecklistCard.tsx`**

Tạo `apps/mobile/src/features/workflow/WorkflowChecklistCard.tsx`:

```tsx
import { Text, View } from 'react-native';
import { Card, useFieldStyles } from '../../components/ScreenLayout';
import { StatusBadge } from '../../components/StatusBadge';
import {
  checkpointRows,
  openTroubleCaseCount,
  workflowStageDisplay,
  type VisitWorkflowDto,
} from './workflow-display';

export function WorkflowChecklistCard({ workflow }: { workflow: VisitWorkflowDto }) {
  const styles = useFieldStyles();
  const rows = checkpointRows(workflow);
  const stage = workflowStageDisplay(workflow.stage);
  const openCases = openTroubleCaseCount(workflow);
  return (
    <Card title="Chốt chặn">
      {stage ? <StatusBadge label={`Giai đoạn: ${stage.label}`} variant={stage.variant} /> : null}
      {openCases > 0 ? <StatusBadge label={`${openCases} sự cố đang mở`} variant="danger" /> : null}
      {rows.length ? (
        rows.map((row) => (
          <View key={`${row.stage}:${row.code}`} style={{ gap: 4 }}>
            <Text style={styles.value}>{`${row.stageLabel} · ${row.label}`}</Text>
            <StatusBadge label={row.statusLabel} variant={row.variant} size="sm" />
            {row.message && row.message !== row.label ? <Text style={styles.muted}>{row.message}</Text> : null}
          </View>
        ))
      ) : (
        <Text style={styles.muted}>Chưa có kết quả kiểm tra chốt cho container này.</Text>
      )}
      <Text style={styles.muted}>Chỉ xem. Duyệt vượt và kiểm tra lại thực hiện trên web tại Cổng sự cố.</Text>
    </Card>
  );
}
```

- [ ] **Step 3: Sửa `ContainerDetailScreen.tsx`**

1. Ngay sau dòng `import { displayCode } from '../../../presentation/labels';` thêm:

```tsx
import { workflowApi } from '../../workflow/workflow.api';
import { WorkflowChecklistCard } from '../../workflow/WorkflowChecklistCard';
import { workflowStageDisplay, type VisitWorkflowDto } from '../../workflow/workflow-display';
```

2. Trong dòng khai báo `type Sections = { … }`, thay đoạn cuối:

```tsx
location?: ContainerRecord['currentLocation'] };
```

bằng:

```tsx
location?: ContainerRecord['currentLocation']; workflow?: VisitWorkflowDto | null };
```

3. Ngay sau dòng:

```tsx
        { key: 'passes', label: 'Phiếu ra cổng', run: () => containerApi.gatePasses(visitId) },
```

thêm:

```tsx
        { key: 'workflow', label: 'Chốt chặn', run: () => workflowApi.visit(visitId) },
```

4. Thay:

```tsx
      // Readiness is intentionally never cached: it authorizes a time-sensitive gate action.
      const { readiness: _readiness, ...cachedSections } = next;
```

bằng:

```tsx
      // Readiness and workflow checkpoints are intentionally never cached: both gate time-sensitive actions.
      const { readiness: _readiness, workflow: _workflow, ...cachedSections } = next;
```

5. Thay:

```tsx
        const { readiness: _readiness, ...safeSections } = cached.data.sections;
```

bằng:

```tsx
        const { readiness: _readiness, workflow: _workflow, ...safeSections } = cached.data.sections;
```

6. Ngay sau dòng `  const readiness = sections.readiness;` thêm:

```tsx
  const stageBadge = workflowStageDisplay(sections.workflow?.stage);
```

7. Trong card đầu (dòng dài bắt đầu bằng `      <Card title={record.container.containerNumber}>`), thay:

```tsx
<StatusBadge label={displayCode(record.state)} variant="info" />
```

bằng:

```tsx
<StatusBadge label={displayCode(record.state)} variant="info" />{stageBadge ? <StatusBadge label={stageBadge.label} variant={stageBadge.variant} /> : null}
```

8. Ngay trước dòng bắt đầu bằng `      {canReadBilling && readiness ? <Card title="Tình trạng phí">` thêm:

```tsx
      {sections.workflow ? <WorkflowChecklistCard workflow={sections.workflow} /> : null}
```

Nếu API trả 403 hoặc 404 cho endpoint workflow, phần này rơi vào `sectionErrors` với nhãn "Chốt chặn" như các phần khác, và các phần còn lại vẫn hiện.

- [ ] **Step 4: Chạy test và typecheck**

Run: `pnpm --filter @icd/mobile test` → PASS.
Run: `pnpm --filter @icd/mobile typecheck` → không lỗi.

- [ ] **Step 5: Checkpoint**

File đã đổi: `src/features/workflow/WorkflowChecklistCard.tsx`, `src/features/containers/screens/ContainerDetailScreen.tsx`, `tests/workflow-screens.test.cjs`.

---

## Task 18: Checkpoint cuối và kiểm tra thủ công trên trình duyệt

**Files:** không tạo hay sửa file. Lỗi phát hiện ở đây được sửa trong task tương ứng, rồi chạy lại Step 1.

- [ ] **Step 1: Chạy toàn bộ kiểm tra tự động**

Run: `pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"`
Expected: PASS toàn bộ, gồm các file mới `services/workflow.test.ts`, `services/mappers/workflow.mapper.test.ts`, `services/write-permissions.test.ts`, `workflow-navigation.test.ts`, `services/setting-definitions.test.ts`, và các render test của `WorkflowStageChip`, `CheckpointFailureBanner`.

Run: `pnpm --filter @icd/web typecheck` → không lỗi.
Run: `pnpm --filter @icd/mobile test` → PASS, gồm `workflow-display.test.cjs` và `workflow-screens.test.cjs`.
Run: `pnpm --filter @icd/mobile typecheck` → không lỗi.

- [ ] **Step 2: Khởi động API và web**

Nếu cổng 3000 và 5173 đã có dev server của repo này đang chạy thì dùng lại. Nếu chưa, chạy nền hai lệnh:

```bash
pnpm --filter @icd/api dev
pnpm --filter @icd/web dev
```

Đợi API báo đang lắng nghe ở :3000 và Vite in địa chỉ Local, rồi mở `http://127.0.0.1:5173` trong trình duyệt tích hợp.

Tài khoản thử: lấy một tài khoản vai trò MANAGER hoặc ADMIN và một tài khoản OPERATOR từ dữ liệu seed trong `apps/api/prisma/seed/`. Không chép mật khẩu vào báo cáo, log hay ảnh chụp.

- [ ] **Step 3: Chuẩn bị dữ liệu**

1. Đăng nhập MANAGER/ADMIN, mở **Cài đặt**, nhóm "Luồng ContPark". Kỳ vọng: bốn công tắc `WORKFLOW_REQUIRE_*` và `WORKFLOW_AUTO_WORK_INSTRUCTIONS` ở trạng thái "Bật". `WORKFLOW_ENFORCED_SINCE` hiện thời điểm chạy migration của plan 01.
2. Chọn container để thử: một visit tạo **sau** mốc `WORKFLOW_ENFORCED_SINCE` và chưa có lịch hẹn xe vào. Visit tạo trước mốc có chốt ở trạng thái "Bỏ qua", nên không dùng để thử chặn.
3. Ghi lại số container. Các bước sau gọi nó là `C1`.

- [ ] **Step 4: Đi qua checklist**

| # | Thao tác | Kết quả mong đợi |
|---|---|---|
| 1 | OPERATOR: Cổng vào → nhập gate-in cho `C1` → xác nhận | Gate-in không được ghi. Banner `checkpoint-failure-banner` hiện chốt "Vào cổng" với dòng "Chưa có lịch hẹn xe" và link "Mở Cổng sự cố". Banner lỗi chung của app có thể hiện cùng thông báo (xem Rủi ro). |
| 2 | Bấm "Mở Cổng sự cố" | Mở Cổng sự cố với `?visitId=` của `C1`, dòng của `C1` được đánh dấu. OPERATOR chỉ thấy "Kiểm tra lại", không thấy "Duyệt vượt". "Giải quyết" bị khóa vì còn sự cố mở. |
| 3 | Đăng nhập MANAGER → Cổng sự cố → "Duyệt vượt" sự cố của `C1` | Hộp thoại "Duyệt vượt chốt chặn". Lý do dưới 10 ký tự không gửi được. Lý do hợp lệ → sự cố hiện "Duyệt vượt bởi … lúc …: …". |
| 4 | OPERATOR quay lại Cổng vào → "Thử lại" | Gửi lại đúng payload cũ, nút bị khóa trong lúc gửi. Gate-in thành công, banner biến mất. |
| 5 | Containers: xem cột chip giai đoạn, chọn "Lọc giai đoạn luồng" = "Đã vào" | `C1` hiện chip "Đã vào". Bộ lọc chỉ giữ các dòng đúng giai đoạn trong dữ liệu đã tải. Container có sự cố mở có chấm đỏ `workflow-stage-alert`. |
| 6 | Mở Inspector của `C1` → tab "Chốt chặn" | Header có chip giai đoạn. Checklist ba chốt theo thứ tự Vào cổng → Cấp phiếu ra → Ra cổng. Chốt vào cổng ở trạng thái "Đã duyệt vượt". Nút "Tải lại chốt chặn" hoạt động. |
| 7 | Tạo một container `C2` bị chặn vì thiếu lịch hẹn, sau đó tạo lịch hẹn xe vào hợp lệ cho `C2` rồi bấm "Kiểm tra lại" ở Cổng sự cố | Thông báo "Kiểm tra lại N sự cố: … đã đạt, … vẫn bị chặn." Sự cố của `C2` đóng, không cần duyệt vượt. |
| 8 | Lịch hẹn: dùng "Lọc chiều lịch hẹn" giữa "Xe vào" và "Xe ra". Tạo lịch hẹn "Xe ra" cho `C1`, chọn Release Order | Danh sách lọc đúng chiều. Dòng lịch hẹn xe ra hiện badge `RO <số tham chiếu>`. Lưu lịch hẹn xe ra khi thiếu cả số container lẫn RO → báo "Lịch hẹn xe ra cần số container hoặc Release Order." |
| 9 | Cổng ra: cấp phiếu ra cho một container chưa có Release Order hợp lệ | Banner trong modal phát hành hiện chốt "Cấp phiếu ra" với "Chưa có Release Order hợp lệ". Không có nút "Thử lại"; người dùng bấm lại nút phát hành. |
| 10 | Cổng ra: quét phiếu của container chưa có lịch hẹn xe ra | Banner đầu trang hiện chốt "Ra cổng" với "Chưa có lịch hẹn xe ra". Sau khi quản lý duyệt vượt, "Thử lại" hỏi xác nhận lại rồi dùng lại token vừa quét. |
| 11 | Dashboard | Có các ô `stage-tile-<STAGE>` và ô `stage-tile-TROUBLE`. Số trên ô khớp với danh sách Containers lọc cùng giai đoạn. Bấm ô mở Containers đã lọc. Nút "Tải lại số liệu luồng container" tải lại số liệu. |
| 12 | Hàng việc | Nhóm "Duyệt sự cố (N)" nằm trên các việc khác, mỗi thẻ `trouble-task-<id>`. Bộ lọc có "Duyệt sự cố chốt chặn". "Duyệt tại Cổng sự cố" mở Cổng sự cố với `visitId` của task. |
| 13 | Cài đặt (MANAGER/ADMIN): tắt `WORKFLOW_REQUIRE_REPAIR` | Hỏi xác nhận bằng cảnh báo tắt, lưu ngay, hiện "Đã lưu …". Nút "Khôi phục mặc định (…)" xuất hiện vì giá trị khác mặc định. Bật lại ngay sau khi thử. |
| 14 | Cài đặt: nhập `2000` cho `APPOINTMENT_GRACE_MINUTES` | Báo "Nhập số nguyên từ 0 đến 1440." và không gửi PATCH. |
| 15 | Cài đặt: đổi `WORKFLOW_ENFORCED_SINCE`, bấm hủy ở hộp xác nhận | Không gửi PATCH, giá trị giữ nguyên. Không thử lưu giá trị mới trên dữ liệu dùng chung. |
| 16 | OPERATOR mở Cài đặt | Vẫn bị chặn theo quyền `settings.manage` như trước. |

Đối chiếu tab Network: các lệnh duyệt vượt và kiểm tra lại gọi đúng endpoint trouble case của plan 01. Không có request lỗi 404 tới `/containers/:id/workflow` hay `/workflow/stage-summary`.

- [ ] **Step 5: Mobile (khi có emulator hoặc Expo Go)**

Chạy `pnpm --filter @icd/mobile start`, dùng cấu hình URL API hiện có của app mobile.

1. Gate-in một container bị chặn vì thiếu lịch hẹn. Kỳ vọng: mở màn "Bị chặn tại chốt" với chốt "Vào cổng", từng lỗi có badge "Quản lý có thể duyệt vượt" hoặc "Không thể duyệt vượt".
2. Bấm "QUAY LẠI BIỂU MẪU". Kỳ vọng: biểu mẫu còn nguyên dữ liệu và hiện thông báo lỗi.
3. Mở chi tiết container đó. Kỳ vọng: có badge giai đoạn và thẻ "Chốt chặn" chỉ đọc. Bật chế độ máy bay rồi mở lại: thẻ "Chốt chặn" không hiện từ cache.

Nếu không có thiết bị, ghi "chưa kiểm tra mobile trên thiết bị" trong báo cáo. Kiểm tra tự động ở Step 1 vẫn bắt buộc.

- [ ] **Step 6: Dọn dẹp**

- Bật lại mọi cài đặt đã tắt khi thử và xác nhận `WORKFLOW_ENFORCED_SINCE` không đổi.
- Dừng các dev server do task này khởi động. Không dừng server đã chạy sẵn trước đó.
- Không xóa dữ liệu thử bằng `prisma migrate reset` hay reset cưỡng bức. Lịch hẹn và sự cố tạo khi thử được giữ lại.

- [ ] **Step 7: Checkpoint cuối**

Báo cáo gồm:
- kết quả bốn lệnh ở Step 1;
- bảng checklist Step 4 với Đạt/Không đạt từng dòng, kèm ghi chú cho dòng không đạt;
- kết quả Step 5, hoặc ghi rõ là chưa kiểm tra;
- danh sách file đã tạo/sửa, đối chiếu với bảng File Structure.

---

## Lệch hợp đồng và câu hỏi mở

1. **Envelope lỗi.** Web đọc chi tiết 409 từ `ApiError.payload.error`, mobile đọc từ `ApiError.body.error`. Cả hai parser chấp nhận thêm envelope ở gốc đối tượng lỗi, phòng khi client đổi cách bọc.
2. **Kiểu cài đặt.** Web dùng định nghĩa tĩnh trong `setting-definitions.ts` thay vì trường `type` mà plan 01 thêm vào từng dòng. Loader bỏ qua dòng hỏng và chấp nhận giá trị không phải chuỗi. **Câu hỏi mở cho plan 01:** khoảng hợp lệ của `APPOINTMENT_GRACE_MINUTES` (plan này đặt 0–1440, mặc định 60) phải khớp với kiểm tra phía API.
3. **Endpoint trouble case** được gọi trực tiếp từ `trouble-gate.service.ts`. Các route ghi tương ứng được thêm tay vào `write-permissions.ts`, không chạy script đồng bộ quyền.
4. **`parseDestination` bỏ `stage`.** Vì vậy `ContainersView` đọc `stage` trực tiếp từ query string.
5. **Phạm vi mobile.** Mobile bỏ qua task `TROUBLE_CASE` và không xử lý chặn ở gate-out. Spec §14 chỉ yêu cầu gate-in.
6. **EIR khi gate-out.** Các trường EIR mới của gate-out (nếu plan 01/02 thêm) không được đưa lên UI trong plan này.
7. **Task `TROUBLE_CASE`** được giả định mang `metadata.containerVisitId`. Nếu plan 02 dùng tên khác, sửa ở `live-view.mapper.ts` và `navigation.ts` (Task 5).
8. **Route đọc** (`GET` workflow, stage summary) không được thêm vào danh sách quyền phía web. Lỗi 403 hiện thành thông báo trong từng thành phần.
9. **`WORKFLOW_ENFORCED_SINCE`** không có nút khôi phục mặc định, vì mặc định là thời điểm migrate chứ không phải một hằng số.
10. **Container đích của Cổng sự cố** đến từ query `visitId` qua `ViewQueryContext`, không qua state của `App.tsx`.
11. **`TROUBLE_CASE_NOT_FOUND`** (cùng `TROUBLE_CASE_CLOSED`) được client xử lý bằng cách tải lại danh sách Cổng sự cố và báo "Không tìm thấy sự cố. Danh sách đã được tải lại." Mã này cần có trong hợp đồng lỗi của plan 01.
12. **Release Order trong lịch hẹn.** `GateSchedulingView` hiện `releaseOrder?.referenceNumber`; khi API không trả số tham chiếu thì hiện 8 ký tự đầu của `releaseOrderId`.
13. **Nút khôi phục mặc định** chỉ hiện khi giá trị đang lưu khác mặc định.
14. **Phản hồi workflow trên mobile** được mở bọc mềm: chấp nhận DTO trần hoặc `{ data }`.

## Rủi ro

- **Xung đột với plan 03** ở dòng import `NavTabId`, props của `DashboardView` và `navigation.ts`. Plan 04 không sửa `App.tsx` và `Header.tsx`. Nếu plan 03 chạy trước và đổi chỗ khai báo `NavTabId`, sửa đường dẫn import trong các file plan 04 chạm tới.
- **Phụ thuộc plan 01/02.** Tên endpoint, mã lỗi và dạng DTO lấy theo hợp đồng trong spec. Test của plan này không gọi mạng nên không phát hiện lệch hợp đồng; chỉ Task 18 phát hiện được.
- **Kiểm tra thủ công** cần API ở :3000 và web ở :5173 chạy với migration của plan 01.
- **Bộ lọc giai đoạn** ở Containers chỉ lọc trên các dòng đã tải. Danh sách phân trang phía server có thể thiếu dòng.
- **Thông báo trùng.** Banner lỗi chung của app có thể hiện cùng nội dung `CHECKPOINT_FAILED` với banner chốt chặn.
- **Link Cổng sự cố mở tab mới** dựa vào việc phiên đăng nhập được khôi phục ở tab mới.
- **Tên icon lucide** khác nhau giữa các phiên bản. Nếu typecheck báo thiếu icon, thay bằng icon tương đương có trong phiên bản đang cài.
- **Thay toàn bộ `TroubleGateView.tsx` và `SettingsView.tsx`** có thể làm mất chi tiết chưa được ghi trong plan. Task 8 liệt kê các phần cũ phải giữ; Task 14 yêu cầu mở file hiện tại và đối chiếu trước khi thay.
- **Thử lại gate-out** dùng lại token QR vừa quét. Nếu token hết hạn hoặc là token dùng một lần, lần thử lại thất bại và người dùng phải quét lại.
- **Mobile:** endpoint workflow trả 403 cho một vai trò sẽ hiện thành lỗi phần "Chốt chặn" trên màn chi tiết container.

## Self-review

- **Độ phủ spec:** chip giai đoạn và bộ lọc (Task 5–6), checklist Inspector (Task 7), Cổng sự cố có duyệt vượt và kiểm tra lại (Task 4, 8), banner chặn gate-in, cấp phiếu, gate-out (Task 3, 9, 10), lịch hẹn vào/ra kèm RO (Task 2, 11), KPI theo giai đoạn (Task 12), nhóm "Duyệt sự cố" trong Hàng việc (Task 5, 13), cài đặt "Luồng ContPark" (Task 14), mobile gate-in bị chặn và checklist chỉ đọc (Task 15–17), kiểm tra cuối (Task 18).
- **Placeholder:** không có "TBD", "TODO" hay "tương tự Task N". Mọi file mới có code đầy đủ. File cũ được sửa theo đoạn code trích.
- **Nhất quán tên:** đã đối chiếu tên export và import giữa các task: `parseCheckpointFailure`, `groupWorkQueue`, `workflowErrorMessage`, `CHECKPOINT_STAGE_LABELS`, `WORKFLOW_STAGE_TONES`, `apiErrorStatus`, `mapTroubleCaseDto`, `workflowService`, `canOverrideTroubleCase`, các hàm trong `setting-definitions.ts`. Trên mobile đã đối chiếu `useFieldStyles` (`value`, `muted`), `Notice`, `ScreenLayout.onBack`, `PrimaryButton.variant="secondary"`, `StatusBadge.size="sm"` với component hiện có.
- **Thứ tự phụ thuộc:** Task 1–5 là nền (logic, mapper, service, kiểu, quyền, điều hướng). Task 6–14 dùng nền đó và độc lập với nhau, trừ Task 9 phải xong trước Task 10 vì cùng dùng `CheckpointFailureBanner`. Task 15 phải xong trước Task 16–17.
