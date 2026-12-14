# Luồng ContPark — Chỉ mục kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement each plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-09-contpark-workflow-design.md`

**Mục tiêu:**
- Biến hẹn giờ xe, M&R, Release Order, Work Instruction và EIR thành chốt chặn bắt buộc của luồng gate-in → bãi → gate pass → gate-out.
- Ngoại lệ đi qua Trouble Case và duyệt vượt.
- Web được tổ chức lại theo module như ContPark.

---

## 1. Các plan và thứ tự

| # | File | Phạm vi (theo spec §16) | Phụ thuộc |
|---|---|---|---|
| 01 | `2026-12-09-contpark-workflow-01-api-core.md` | Bước 1–3: schema, migration, settings có kiểu, `CheckpointService`, `TroubleCaseService`, endpoint override/recheck, móc vào gate-in, gate-pass (và readiness), gate-out, EIR GATE_OUT, hold, chặn clear-trouble-gate | — |
| 02 | `2026-12-09-contpark-workflow-02-api-automation.md` | Bước 4, 5 và 9: WI tự sinh, draft estimate, appointment direction/RO, appointment COMPLETED theo truck visit, `RELEASE_ORDER_IN_USE`, stage, endpoint workflow, stage-summary, trường list, work queue `TROUBLE_CASE`, seed, e2e | 01 |
| 03 | `2026-12-09-contpark-workflow-03-web-module-nav.md` | Bước 6: `ModuleBar` + `ModuleTabs` thay `Sidebar` | Không (làm song song được) |
| 04 | `2026-12-09-contpark-workflow-04-clients-workflow-ui.md` | Bước 7–8: UI workflow trên web và mobile | 01, 02 (03 nếu có) |

Mỗi plan làm xong phải để lại phần mềm chạy được và có test riêng.

---

## 2. Môi trường thực thi (bắt buộc)

- **Nơi chạy:** thực thi trong một phiên có cwd là **main checkout** `D:\Project\Đồ Án 4 +Mobile\icd-management` (nhánh `feat/logistics-interface-refresh`).
  - Worktree `bypass-auth-login-bb9019` đang ở commit cũ `e65c911`.
  - Phiên của worktree đó bị hook chặn ghi vào main.
  - Trước khi bắt đầu, chép `docs/superpowers/specs/2026-12-09-contpark-workflow-design.md` và các file plan này sang main.
- **Addendum X-1:**
  - Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore`.
  - Không tạo worktree. Không `pnpm install`. Không `prisma migrate reset` hay force-reset.
  - Bước "Commit" trong template được thay bằng **"Checkpoint"**: chạy test và typecheck liên quan, ghi lại danh sách file đã đổi.
- **Migration:** chạy `prisma migrate dev --create-only`, review SQL, rồi `prisma migrate deploy`. DB thật là MySQL cổng 3309 lấy từ `.env` gốc. Không in secrets.
- **Lệnh:**

  | Mục đích | Lệnh |
  |---|---|
  | API unit | `pnpm --filter @icd/api test -- <đường-dẫn-spec>` |
  | API e2e | `pnpm --filter @icd/api test:e2e -- <file>` |
  | Typecheck API | `pnpm --filter @icd/api exec tsc --noEmit -p tsconfig.json` |
  | Typecheck web | `pnpm --filter @icd/web typecheck` |
  | Typecheck mobile | `pnpm --filter @icd/mobile typecheck` |
  | Test mobile | `pnpm --filter @icd/mobile test` |

  - Script `test:e2e` trỏ DB `icd_management_e2e` ở cổng 3306. Kiểm tra DB này có sẵn trước khi chạy; nếu không có thì báo lại, không tự tạo DB.
  - Typecheck API: nếu `apps/api/package.json` có script `typecheck` thì dùng script đó.

---

## 3. Hợp đồng chung (mọi plan phải dùng đúng các tên này)

### 3.1 Prisma (plan 01)

```prisma
enum AppointmentDirection { IN OUT }
enum CheckpointStage { GATE_IN GATE_PASS GATE_OUT }
enum TroubleCaseStatus { OPEN OVERRIDDEN RESOLVED }
```

- `TruckAppointment` thêm `direction AppointmentDirection @default(IN)`, `releaseOrderId String?` (quan hệ `releaseOrder ReleaseOrder?`) và `@@index([siteId, direction, status, slotStart])`.
- `TroubleCase` (`@@map("trouble_case")`) gồm:
  - `id`, `siteId`, `containerVisitId` (bắt buộc), `truckVisitId?`, `stage CheckpointStage`, `checkpointCode String @db.VarChar(64)`, `overridable Boolean`, `detailJson Json?`, `status TroubleCaseStatus @default(OPEN)`
  - `openedAt`, `openedById`, `overriddenAt?`, `overriddenById?`, `overrideReason String? @db.Text`, `resolvedAt?`, `resolvedById?`
  - `@@index([containerVisitId, status])`, `@@index([siteId, status, openedAt])`
- Tên migration: `contpark_workflow_checkpoints`.

### 3.2 Settings (plan 01) — `apps/api/src/modules/settings/operational-settings.ts`

- Mỗi định nghĩa có thêm `type: 'integer' | 'boolean' | 'datetime'`.
- Key mới:
  - `WORKFLOW_REQUIRE_APPOINTMENT_IN`
  - `WORKFLOW_REQUIRE_APPOINTMENT_OUT`
  - `WORKFLOW_REQUIRE_REPAIR`
  - `WORKFLOW_REQUIRE_RELEASE_ORDER`
  - `WORKFLOW_AUTO_WORK_INSTRUCTIONS`
  - `APPOINTMENT_GRACE_MINUTES`
  - `WORKFLOW_ENFORCED_SINCE`
- Helper: `settingNumber(key, stored)` (đã có), `settingBoolean(key, stored)`, `settingDate(key, stored)`.
- API settings trả thêm `type` cho mỗi item. Giá trị vẫn là chuỗi: `'true'`/`'false'`, ISO-8601, số.

### 3.3 Module `apps/api/src/modules/workflow/`

| File | Nội dung | Plan |
|---|---|---|
| `workflow.module.ts` | `WorkflowModule`, export các service bên dưới | 01 (02 bổ sung) |
| `constants/checkpoint-codes.constants.ts` | `CHECKPOINT_CODES`, `NON_OVERRIDABLE_CODES`, `WORKFLOW_ERROR_CODES` | 01 |
| `types/checkpoint.types.ts` | `CheckpointContext`, `CheckpointStatus`, `CheckpointResult`, `CheckpointEvaluation`, `WorkflowSettings` | 01 |
| `utils/plate.util.ts` | `normalizePlate(plate: string \| null \| undefined): string \| null` | 01 |
| `services/workflow-settings.service.ts` | `WorkflowSettingsService.get(db, icdId): Promise<WorkflowSettings>` | 01 |
| `services/appointment-matcher.ts` | `matchInbound(db, args)`, `matchOutbound(db, args)` → `AppointmentMatch` | 01 |
| `services/checkpoint.service.ts` | `CheckpointService.evaluate(db, stage, ctx)`, `.assertPassable(stage, ctx, actor)`, `.verifyInTx(tx, stage, ctx, actor)` | 01 |
| `services/trouble-case.service.ts` | `TroubleCaseService.openInTx`, `.resolveInTx`, `.override`, `.recheck`, `.syncTroubleGate`, `.findOpenByVisitIds`, `.toDto` | 01 |
| `controllers/trouble-case.controller.ts` | `POST trouble-cases/:id/override`, `POST trouble-cases/:id/recheck` | 01 |
| `dto/override-trouble-case.dto.ts` | `{ reason: string }`, trim, ≥ 10 ký tự | 01 |
| `utils/workflow-stage.util.ts` | `deriveWorkflowStage(input): WorkflowStage \| null` | 02 |
| `services/workflow-stage.service.ts` | `WorkflowStageService.annotateVisits`, `.getVisitWorkflow`, `.getStageSummary` | 02 |
| `controllers/workflow.controller.ts` | `GET containers/:visitId/workflow`, `GET workflow/stage-summary` | 02 |

#### Type dùng chung

```ts
// constants/checkpoint-codes.constants.ts
export const CHECKPOINT_CODES = {
  APPOINTMENT_MISSING: 'APPOINTMENT_MISSING',
  APPOINTMENT_OUT_OF_WINDOW: 'APPOINTMENT_OUT_OF_WINDOW',
  OPERATIONAL_HOLD: 'OPERATIONAL_HOLD',
  REPAIR_PENDING: 'REPAIR_PENDING',
  RELEASE_ORDER_MISSING: 'RELEASE_ORDER_MISSING',
  OUTBOUND_APPOINTMENT_MISSING: 'OUTBOUND_APPOINTMENT_MISSING',
} as const;
export type CheckpointCode = (typeof CHECKPOINT_CODES)[keyof typeof CHECKPOINT_CODES];
export const NON_OVERRIDABLE_CODES: ReadonlySet<CheckpointCode> = new Set([CHECKPOINT_CODES.OPERATIONAL_HOLD]);
export const WORKFLOW_ERROR_CODES = {
  CHECKPOINT_FAILED: 'CHECKPOINT_FAILED',
  CHECKPOINT_NOT_OVERRIDABLE: 'CHECKPOINT_NOT_OVERRIDABLE',
  TROUBLE_CASE_CLOSED: 'TROUBLE_CASE_CLOSED',
  TROUBLE_CASE_OPEN: 'TROUBLE_CASE_OPEN',
  TROUBLE_CASE_NOT_FOUND: 'TROUBLE_CASE_NOT_FOUND',
} as const;

// types/checkpoint.types.ts
export type CheckpointContext = { icdId: string; containerVisitId: string; truckVisitId?: string; gatePassId?: string; now: Date };
export type CheckpointStatus = 'PASS' | 'FAIL' | 'OVERRIDDEN' | 'SKIPPED';
export type CheckpointResult = { stage: CheckpointStage; code: CheckpointCode; status: CheckpointStatus; message: string; overridable: boolean; troubleCaseId?: string };
export type CheckpointEvaluation = { stage: CheckpointStage; results: CheckpointResult[]; matchedAppointmentId: string | null };
export type WorkflowSettings = { requireAppointmentIn: boolean; requireAppointmentOut: boolean; requireRepair: boolean; requireReleaseOrder: boolean; autoWorkInstructions: boolean; appointmentGraceMinutes: number; enforcedSince: Date | null };
export type AppointmentMatch = { status: 'MATCHED' | 'OUT_OF_WINDOW' | 'MISSING'; appointmentId: string | null };

// utils/workflow-stage.util.ts (plan 02)
export type WorkflowStage = 'AWAITING_APPOINTMENT' | 'IN_YARD' | 'DAMAGED' | 'UNDER_REPAIR' | 'READY' | 'RELEASED' | 'EXITED';
```

- Kết quả `evaluate` có **một** `CheckpointResult` cho mỗi chốt của stage:
  - **GATE_IN:** một kết quả mã `APPOINTMENT_*`. Khi đạt hoặc bỏ qua, dùng code `APPOINTMENT_MISSING`.
  - **GATE_PASS:** ba kết quả `REPAIR_PENDING`, `RELEASE_ORDER_MISSING`, `OUTBOUND_APPOINTMENT_MISSING`.
  - **GATE_OUT:** một kết quả mã `APPOINTMENT_*`.
- `OPERATIONAL_HOLD` không bao giờ do `evaluate` sinh ra.

### 3.4 Thay đổi ở module khác

| Module | Thay đổi | Plan |
|---|---|---|
| `common/constants/permission-codes.constants.ts` | `TROUBLE_GATE_OVERRIDE: 'trouble_gate.override'`; seed gán cho MANAGER, ADMIN | 01 |
| `containers/constants/container-event-types.constants.ts` | `TROUBLE_CASE_OPENED`, `TROUBLE_CASE_OVERRIDDEN`, `TROUBLE_CASE_RESOLVED` | 01 |
| `truck-appointments` `TruckAppointmentService` | `markCheckedInInTx(tx, appointmentId, truckVisitId)`, `completeInTx(tx, appointmentId)` | 01 |
| `truck-appointments` `TruckAppointmentService` | `completeByTruckVisitInTx(tx, truckVisitId)`; DTO `direction`/`releaseOrderId`; filter `direction` | 02 |
| `eir` `EirService` | `createInTx(tx, input)` | 01 |
| `work-instructions` `WorkInstructionService` | `openSystemInstruction(tx, input)`, `closeOpenInstructions(tx, visitId, wiType, actorId)`, `cancelOpenInstructions(tx, visitId, wiType, actorId)` | 02 |
| `repair` `RepairEstimateService` | `createDraftInTx(tx, input)` | 02 |
| `release-orders` `ReleaseOrderService.cancel` | 409 `RELEASE_ORDER_IN_USE` | 02 |
| `work-queue` | `WORK_QUEUE_TASK_TYPES.TROUBLE_CASE` (MANAGER/ADMIN) | 02 |

### 3.5 Hợp đồng HTTP (client ở plan 04 dùng đúng các dạng này)

```ts
// 409 khi bị chặn
{ code: 'CHECKPOINT_FAILED', message: string,
  details: { stage: 'GATE_IN' | 'GATE_PASS' | 'GATE_OUT',
             failures: { code: string; message: string; overridable: boolean; troubleCaseId: string | null }[] } }

type TroubleCaseDto = {
  id: string; containerVisitId: string; truckVisitId: string | null;
  stage: 'GATE_IN' | 'GATE_PASS' | 'GATE_OUT'; checkpointCode: string; overridable: boolean;
  status: 'OPEN' | 'OVERRIDDEN' | 'RESOLVED'; detailJson: unknown | null;
  openedAt: string; openedBy: { id: string; fullName: string } | null;
  overriddenAt: string | null; overriddenBy: { id: string; fullName: string } | null; overrideReason: string | null;
  resolvedAt: string | null;
};

type AppointmentSummaryDto = { id: string; direction: 'IN' | 'OUT'; status: string; slotStart: string; slotEnd: string; plateNumber: string | null; containerNumber: string | null; releaseOrderId: string | null };

type VisitWorkflowDto = {
  visitId: string; stage: WorkflowStage | null; hasOpenTroubleCase: boolean;
  checkpoints: { GATE_IN: CheckpointResult[]; GATE_PASS: CheckpointResult[]; GATE_OUT: CheckpointResult[] };
  troubleCases: TroubleCaseDto[];
  openWorkInstructions: { id: string; wiType: string; status: string; createdAt: string }[];
  appointments: { in: AppointmentSummaryDto | null; out: AppointmentSummaryDto | null };
  releaseOrder: { id: string; referenceNumber: string | null; status: string; validUntil: string | null } | null;
};

type StageSummaryDto = { counts: Record<WorkflowStage, number>; openTroubleCases: number };
```

| Endpoint | Body / thay đổi | Trả về |
|---|---|---|
| `POST /trouble-cases/:id/override` | `{ reason }` | `TroubleCaseDto` |
| `POST /trouble-cases/:id/recheck` | — | `TroubleCaseDto` |
| `GET /trouble-gate` | mỗi item thêm `openCases` | `openCases: TroubleCaseDto[]` |
| `GET /containers/:visitId/workflow` | — | `VisitWorkflowDto` |
| `GET /workflow/stage-summary` | — | `StageSummaryDto` |
| `GET /containers` | mỗi item thêm hai trường | `workflowStage: WorkflowStage \| null`, `hasOpenTroubleCase: boolean` |
| `POST /truck-appointments` | thêm `direction?: 'IN' \| 'OUT'` (mặc định IN), `releaseOrderId?: string` | response thêm `direction`, `releaseOrderId` |
| `GET /truck-appointments` | query thêm `direction` | — |
| `POST /gate-out/...` (endpoint confirm hiện có) | body thêm tuỳ chọn `conditionCode`, `sealNumber`, `sealStatus`, `overallNotes` | — |

**Nhãn giai đoạn tiếng Việt** (client tự map):

| `WorkflowStage` | Nhãn |
|---|---|
| `AWAITING_APPOINTMENT` | Chờ hẹn |
| `IN_YARD` | Đã vào |
| `DAMAGED` | Hỏng |
| `UNDER_REPAIR` | Đang sửa |
| `READY` | Sẵn sàng |
| `RELEASED` | Đã release |
| `EXITED` | Đã ra |

## 4. Kết quả rà chéo các plan (2026-12-09)

Các điểm nối đã khớp giữa plan 01, 02, 03 và 04:
- `APPOINTMENT_GRACE_MINUTES`: số nguyên 0–1440, mặc định 60. API (plan 01 Task 2) và web (plan 04) kiểm tra cùng một khoảng.
- `TROUBLE_CASE_NOT_FOUND` trả 404 (plan 01 Task 10). Web xử lý bằng cách tải lại Cổng sự cố.
- Lỗi chốt chặn: service ném `{ code, message, details: { stage, failures[] } }`. `GlobalExceptionFilter` bọc thành `{ error: { code, message, details } }`. Web đọc `ApiError.payload.error`, mobile đọc `ApiError.body.error`.
- Task `TROUBLE_CASE` trong hàng việc (plan 02 Task 12) mang `metadata.containerVisitId`, đúng như plan 04 Task 5 cần.
- Quan hệ `TroubleCase.containerVisit` và trường `siteId` (plan 01 Task 1) được plan 02 dùng đúng tên.
- Gate-in (plan 01 Task 13) gọi `markCheckedInInTx` trước `completeIfAllContainersGateIn`. Plan 02 Task 8 dựa vào thứ tự này để hoàn tất lịch IN khi truck visit COMPLETED.
- Gate-out (plan 01 Task 15) tự hoàn tất lịch OUT bằng `completeInTx`.
- Lịch OUT `CHECKED_IN` được tính là còn hiệu lực ở cả `matchOutbound` (plan 01) và `annotateVisits` (plan 02). Spec §5.1 đã sửa cho khớp.

Bổ sung ngoài §3 (có ghi trong từng plan, không đổi tên mục nào của §3):
- Plan 01: thêm export phụ (`WorkflowDb`, `CheckpointFailure`, `STAGE_CHECKPOINT_CODES`, `releaseItemFilter`, `CreateEirInTxInput`, `GatePassReadinessOptions`). Readiness Gate Pass thêm 3 blocker và `details.checkpoints`. Response gate-out thêm `eirRecordId`. 409 khi clear Trouble Gate kèm `openCaseCount`.
- Plan 02: thêm `GateInAutomationService`, 3 mã lỗi `TRUCK_APPOINTMENT_*`, và hằng `TROUBLE_CASE_SLA_MINUTES = 30`. Chỉ chặn huỷ RO AUTHORIZED khi còn Gate Pass ACTIVE.

Còn để ngỏ:
- **Quyền recheck:** spec §10 yêu cầu `container.update`. MANAGER không có quyền này, nên MANAGER duyệt vượt được nhưng không bấm "Kiểm tra lại" được. Plan giữ đúng spec: nhân viên hiện trường kiểm tra lại; ADMIN có cả hai quyền.
- **EIR gate-out trên UI:** API nhận 4 trường EIR tuỳ chọn. Plan 04 chưa đưa chúng lên form gate-out, nên EIR dùng giá trị mặc định (`SOUND` / `NOT_APPLICABLE`).
- **Thứ tự gộp:** sau plan 01, hai e2e `core-lifecycle*` sẽ hỏng cho đến khi plan 02 xong. Chạy plan 01 và 02 liền nhau rồi mới kiểm tra e2e.
