# ContPark Workflow — Plan 02: API tự động hoá & đọc — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Plan này làm các bước 4, 5 và 9 ở spec §16:
- Work Instruction tự sinh và tự đóng ở mọi mốc của luồng ContPark.
- Draft estimate khi gate-in container hỏng.
- Lịch hẹn xe có `direction` và `releaseOrderId`; lịch IN tự COMPLETED khi truck visit hoàn tất.
- Chặn huỷ Release Order còn gắn Gate Pass bằng 409 `RELEASE_ORDER_IN_USE`.
- Tính giai đoạn workflow, endpoint workflow/stage-summary, thêm trường cho list `GET /containers`.
- Task `TROUBLE_CASE` trong work queue.
- Seed demo và e2e cho toàn luồng.

**Architecture:** Mọi thay đổi ghi dữ liệu đều chạy *trong* transaction nghiệp vụ sẵn có (gate-in, gán bãi, báo giá, lệnh sửa, gate pass, gate-out, truck visit), qua các API "InTx" nhận `Prisma.TransactionClient`. Phần đọc tập trung ở `WorkflowStageService` (module `workflow` của plan 01). Service này dùng `CheckpointService.evaluate` (chỉ đọc) và tối đa 3 truy vấn gộp cho mỗi trang list. `ContainersController` gọi `WorkflowStageService` qua `forwardRef` để gắn `workflowStage`/`hasOpenTroubleCase`.

**Tech Stack:** NestJS 11, Prisma 7 (MySQL/MariaDB adapter), class-validator, Jest + ts-jest, supertest.

---

## 0. Môi trường và lệnh

- **Nơi thực thi:** checkout chính `D:\Project\Đồ Án 4 +Mobile\icd-management`, nhánh `feat/logistics-interface-refresh`. Mọi đường dẫn trong plan tương đối với `apps/api` nếu không ghi khác.
- **Tiền đề:** plan 01 đã xong, tức là đã có:
  - schema `AppointmentDirection`, `CheckpointStage`, `TroubleCaseStatus`, `TruckAppointment.direction/releaseOrderId`, model `TroubleCase`; migration đã chạy và đã `prisma generate`;
  - `src/modules/workflow/` với `WorkflowModule`, `WorkflowSettingsService`, `CheckpointService`, `TroubleCaseService`, `CHECKPOINT_CODES`, `NON_OVERRIDABLE_CODES`, các type ở `types/checkpoint.types.ts`;
  - `TruckAppointmentService.markCheckedInInTx`/`completeInTx`, `PERMISSION_CODES.TROUBLE_GATE_OVERRIDE`, các event `TROUBLE_CASE_*`.
- **Không commit.** Mỗi bước "Checkpoint" nghĩa là chạy test và typecheck nêu trong bước, rồi liệt kê file đã đổi.
- **Cấm:** `git commit/stash/checkout/reset/clean/restore`, tạo worktree, `pnpm install`, `prisma migrate reset` hay mọi lệnh force-reset DB, in secret từ `.env`.
- **Lệnh:**

| Mục đích | Lệnh (chạy ở gốc repo) |
|---|---|
| Unit test một file | `pnpm --filter @icd/api test -- <đường-dẫn-spec>` |
| E2E một file | `pnpm --filter @icd/api test:e2e -- <tên-file-e2e>` |
| Typecheck | `pnpm --filter @icd/api typecheck` |

- **E2E** dùng DB `icd_management_e2e` trên cổng 3306; `assertE2EDatabase` kiểm tra tên DB. Trước khi chạy e2e, xác nhận DB đã tồn tại bằng `pnpm --filter @icd/api test:e2e -- core-lifecycle-failures.e2e-spec.ts`. Nếu lệnh báo DB không tồn tại thì **dừng và báo lại**, không tự tạo.
- **Định vị chỗ chèn** bằng mốc ngữ nghĩa (tên hàm, comment, câu lệnh), không theo số dòng, vì plan 01 đã sửa nhiều file này.

---

## File Structure

**Tạo mới**

| File | Trách nhiệm |
|---|---|
| `src/modules/gate-in/services/gate-in-automation.service.ts` | `GateInAutomationService.afterGateInTx`: mở WI MOVE, khi hỏng nặng thì tạo draft estimate và WI SURVEY |
| `src/modules/gate-in/services/gate-in-automation.service.spec.ts` | Unit test của service trên |
| `src/modules/gate-pass/services/gate-pass-work-instruction.spec.ts` | Unit test: huỷ Gate Pass thì huỷ WI MOVE |
| `src/modules/truck-appointments/services/truck-appointment-direction.spec.ts` | Unit test: direction/RO, validate, `completeByTruckVisitInTx` |
| `src/modules/truck-visits/services/truck-visit-transition.service.spec.ts` | Unit test: truck visit COMPLETED thì appointment IN COMPLETED |
| `src/modules/workflow/utils/workflow-stage.util.ts` | `WorkflowStage`, `WORKFLOW_STAGES`, `deriveWorkflowStage` |
| `src/modules/workflow/utils/workflow-stage.util.spec.ts` | Unit test bảng ưu tiên §12 |
| `src/modules/workflow/types/workflow-dto.types.ts` | `TroubleCaseDto`, `AppointmentSummaryDto`, `VisitWorkflowDto`, `StageSummaryDto` |
| `src/modules/workflow/services/workflow-stage.service.ts` | `annotateVisits`, `getVisitWorkflow`, `getStageSummary` |
| `src/modules/workflow/services/workflow-stage.service.spec.ts` | Unit test của service trên |
| `src/modules/workflow/controllers/workflow.controller.ts` | `GET containers/:visitId/workflow`, `GET workflow/stage-summary` |
| `test/contpark-workflow.e2e-spec.ts` | E2E chốt chặn, override, hold, enforced-since, RO in use, stage |

**Sửa**

| File | Thay đổi |
|---|---|
| `src/modules/work-instructions/services/work-instruction.service.ts` (+ spec) | `openSystemInstruction`, `closeOpenInstructions`, `cancelOpenInstructions` |
| `src/modules/work-instructions/work-instructions.module.ts` | import `WorkflowModule` |
| `src/modules/repair/services/repair-estimate.service.ts` (+ spec) | `createDraftInTx`; `create` dùng lại DRAFT; `submit` đóng SURVEY; `approve` mở REPAIR |
| `src/modules/repair/services/repair-work-order.service.ts` (+ spec) | `complete` đóng REPAIR |
| `src/modules/repair/repair.module.ts` | import `WorkInstructionsModule` |
| `src/modules/gate-in/gate-in.service.ts` (+ spec) | gọi `afterGateInTx` trong tx |
| `src/modules/gate-in/gate-in.module.ts` | import `RepairModule`, `WorkInstructionsModule`; provider `GateInAutomationService` |
| `src/modules/yard/services/yard-assignment.service.ts` (+ spec) | `assign` đóng MOVE |
| `src/modules/yard/yard.module.ts` | import `WorkInstructionsModule` |
| `src/modules/gate-pass/services/gate-pass.service.ts` (+ `gate-pass-qr.service.spec.ts`) | `issue` mở MOVE; `cancel` huỷ MOVE |
| `src/modules/gate-pass/gate-pass.module.ts` | import `WorkInstructionsModule` |
| `src/modules/gate-out/services/gate-out.service.ts` (+ spec) | đóng MOVE sau event GATE_OUT |
| `src/modules/gate-out/gate-out.module.ts` | import `WorkInstructionsModule` |
| `src/modules/truck-appointments/dtos/create-truck-appointment.dto.ts` | `direction?`, `releaseOrderId?` |
| `src/modules/truck-appointments/dtos/query-truck-appointments.dto.ts` | `direction?` |
| `src/modules/truck-appointments/constants/truck-appointment-error-codes.constants.ts` | 3 mã lỗi mới |
| `src/modules/truck-appointments/services/truck-appointment.service.ts` | validate, filter, `completeByTruckVisitInTx` |
| `src/modules/truck-visits/services/truck-visit-transition.service.ts` | gọi `completeByTruckVisitInTx` khi COMPLETED |
| `src/modules/truck-visits/truck-visits.module.ts` | import `TruckAppointmentsModule` |
| `src/modules/release-orders/services/release-order.service.ts` (+ spec) | guard `RELEASE_ORDER_IN_USE` |
| `src/modules/workflow/workflow.module.ts` | provider/export `WorkflowStageService`, controller `WorkflowController`, `forwardRef` nếu đã import `ContainersModule` |
| `src/modules/containers/containers.module.ts` | `forwardRef(() => WorkflowModule)` |
| `src/modules/containers/containers.controller.ts` | `findAll` gắn `workflowStage`, `hasOpenTroubleCase` |
| `src/modules/work-queue/work-queue.constants.ts` | `TROUBLE_CASE` type, SLA, responsibility |
| `src/modules/work-queue/work-queue.service.ts` (+ spec) | `buildTroubleCaseTasks` |
| `prisma/seed/seed.ts` | `seedWorkflowDemo` |
| `test/helpers/core-lifecycle-fixture.ts` | appointment IN, RO + appointment OUT, option `skipInboundAppointment`/`skipReleaseOrder`, trường `containerNumber`/`vehiclePlate` |
| `test/core-lifecycle.e2e-spec.ts` | luồng đầy đủ với container hỏng |

**Danh sách task**

1. WorkInstructionService – API hệ thống
2. Repair – draft estimate, dùng lại DRAFT, WI SURVEY/REPAIR
3. Gate-in – `GateInAutomationService`
4. Yard – gán bãi đóng MOVE
5. Gate pass – issue mở MOVE, cancel huỷ MOVE
6. Gate-out – đóng MOVE
7. Truck appointment – direction/RO, validate, filter, `completeByTruckVisitInTx`
8. Truck visit – hoàn tất appointment IN
9. Release Order – 409 `RELEASE_ORDER_IN_USE`
10. `deriveWorkflowStage`
11. `WorkflowStageService`, `WorkflowController`, trường trong `GET /containers`
12. Work queue – `TROUBLE_CASE`
13. Seed demo
14. Fixture e2e
15. Core-lifecycle e2e
16. `contpark-workflow.e2e-spec.ts`

---

### Task 1: WorkInstructionService – API hệ thống

**Files:**
- Modify: `src/modules/work-instructions/services/work-instruction.service.ts`
- Modify: `src/modules/work-instructions/services/work-instruction.service.spec.ts`
- Modify: `src/modules/work-instructions/work-instructions.module.ts`

- [ ] **Step 1: Chuẩn bị spec cho tham số constructor mới**

Trong `work-instruction.service.spec.ts`:

1. Thêm import nếu chưa có:

```ts
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
```

2. Ngay sau khai báo `const actor = ...` ở đầu file, thêm:

```ts
const settingsStub = { get: jest.fn() };

beforeEach(() => {
  settingsStub.get.mockReset();
  settingsStub.get.mockResolvedValue({ autoWorkInstructions: true });
});
```

3. Thay **mọi** chỗ `new WorkInstructionService(prisma as never)` thành `new WorkInstructionService(prisma as never, settingsStub as never)`. Kiểm tra bằng lệnh sau; kết quả phải rỗng:

```bash
grep -n "new WorkInstructionService(prisma as never)" apps/api/src/modules/work-instructions/services/work-instruction.service.spec.ts
```

- [ ] **Step 2: Viết test thất bại**

Thêm vào cuối `work-instruction.service.spec.ts`:

```ts
describe('WorkInstructionService – system instructions', () => {
  const makeSystemTx = () => ({
    workInstruction: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    containerEvent: { create: jest.fn() },
  });

  const input = {
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    wiType: WorkInstructionType.MOVE,
    notes: 'Di chuyển vào bãi sau gate-in',
    actorId: 'user-1',
  };

  it('creates a PENDING instruction and records WORK_INSTRUCTION_CREATED', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findFirst.mockResolvedValue(null);
    tx.workInstruction.create.mockResolvedValue(makeWI({ id: 'wi-new' }));
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const result = await service.openSystemInstruction(tx as never, input);

    expect(result?.id).toBe('wi-new');
    expect(settingsStub.get).toHaveBeenCalledWith(tx, 'site-1');
    expect(tx.workInstruction.create).toHaveBeenCalledWith({
      data: {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        wiType: WorkInstructionType.MOVE,
        priority: 0,
        notes: 'Di chuyển vào bãi sau gate-in',
        createdById: 'user-1',
      },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: {
        visitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CREATED,
        actorId: 'user-1',
        metadata: { workInstructionId: 'wi-new', wiType: WorkInstructionType.MOVE, source: 'SYSTEM' },
      },
    });
  });

  it('returns the existing open instruction instead of creating a duplicate', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findFirst.mockResolvedValue(makeWI({ id: 'wi-open' }));
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const result = await service.openSystemInstruction(tx as never, input);

    expect(result?.id).toBe('wi-open');
    expect(tx.workInstruction.findFirst).toHaveBeenCalledWith({
      where: {
        containerVisitId: 'visit-1',
        wiType: WorkInstructionType.MOVE,
        status: { in: [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS] },
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(tx.workInstruction.create).not.toHaveBeenCalled();
    expect(tx.containerEvent.create).not.toHaveBeenCalled();
  });

  it('does nothing when WORKFLOW_AUTO_WORK_INSTRUCTIONS is off', async () => {
    settingsStub.get.mockResolvedValue({ autoWorkInstructions: false });
    const tx = makeSystemTx();
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const result = await service.openSystemInstruction(tx as never, input);

    expect(result).toBeNull();
    expect(tx.workInstruction.findFirst).not.toHaveBeenCalled();
    expect(tx.workInstruction.create).not.toHaveBeenCalled();
  });

  it('closes every open instruction of the type as COMPLETED with one event each', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([
      { id: 'wi-1', siteId: 'site-1' },
      { id: 'wi-2', siteId: 'site-1' },
    ]);
    tx.workInstruction.updateMany.mockResolvedValue({ count: 2 });
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const closed = await service.closeOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );

    expect(closed).toBe(2);
    expect(tx.workInstruction.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['wi-1', 'wi-2'] } },
      data: { status: WorkInstructionStatus.COMPLETED, completedAt: expect.any(Date) },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledTimes(2);
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: {
        visitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_COMPLETED,
        actorId: 'user-1',
        metadata: { workInstructionId: 'wi-1', wiType: WorkInstructionType.MOVE, source: 'SYSTEM' },
      },
    });
  });

  it('cancels open instructions as CANCELLED', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([{ id: 'wi-1', siteId: 'site-1' }]);
    tx.workInstruction.updateMany.mockResolvedValue({ count: 1 });
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const cancelled = await service.cancelOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );

    expect(cancelled).toBe(1);
    expect(tx.workInstruction.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['wi-1'] } },
      data: { status: WorkInstructionStatus.CANCELLED },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CANCELLED,
      }),
    });
  });

  it('returns 0 without reading settings when nothing is open', async () => {
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([]);
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const closed = await service.closeOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.SURVEY,
      'user-1',
    );

    expect(closed).toBe(0);
    expect(settingsStub.get).not.toHaveBeenCalled();
    expect(tx.workInstruction.updateMany).not.toHaveBeenCalled();
  });

  it('leaves open instructions untouched when automation is off', async () => {
    settingsStub.get.mockResolvedValue({ autoWorkInstructions: false });
    const tx = makeSystemTx();
    tx.workInstruction.findMany.mockResolvedValue([{ id: 'wi-1', siteId: 'site-1' }]);
    const service = new WorkInstructionService({} as never, settingsStub as never);

    const closed = await service.closeOpenInstructions(
      tx as never,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );

    expect(closed).toBe(0);
    expect(tx.workInstruction.updateMany).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/work-instructions/services/work-instruction.service.spec.ts`
Expected: FAIL. ts-jest báo `TS2554: Expected 1 arguments, but got 2` ở constructor, và `Property 'openSystemInstruction' does not exist`.

- [ ] **Step 4: Cài đặt**

Trong `work-instruction.service.ts`:

1. Thêm import:

```ts
import type { Prisma } from '../../../generated/prisma/client';
import { WorkInstructionType } from '../../../generated/prisma/enums';
import { WorkflowSettingsService } from '../../workflow/services/workflow-settings.service';
```

Nếu file đã import `WorkInstructionStatus` từ `'../../../generated/prisma/enums'`, hãy gộp `WorkInstructionType` vào cùng câu import đó.

2. Ngay trên `@Injectable()`, thêm:

```ts
export type OpenSystemInstructionInput = {
  siteId: string;
  containerVisitId: string;
  wiType: WorkInstructionType;
  notes: string;
  actorId: string;
};

const OPEN_WI_STATUSES = [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS];
```

3. Đổi constructor:

```ts
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowSettingsService: WorkflowSettingsService,
  ) {}
```

4. Thêm các method sau vào cuối class, trước dấu `}` đóng class:

```ts
  /**
   * Mở WI do hệ thống sinh (spec §8.1). Idempotent: nếu visit đã có WI cùng loại
   * đang PENDING/IN_PROGRESS thì trả về WI đó. Tắt WORKFLOW_AUTO_WORK_INSTRUCTIONS → null.
   */
  async openSystemInstruction(tx: Prisma.TransactionClient, input: OpenSystemInstructionInput) {
    const settings = await this.workflowSettingsService.get(tx, input.siteId);
    if (!settings.autoWorkInstructions) {
      return null;
    }

    const existing = await tx.workInstruction.findFirst({
      where: {
        containerVisitId: input.containerVisitId,
        wiType: input.wiType,
        status: { in: OPEN_WI_STATUSES },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return existing;
    }

    const wi = await tx.workInstruction.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        wiType: input.wiType,
        priority: 0,
        notes: input.notes,
        createdById: input.actorId,
      },
    });

    await tx.containerEvent.create({
      data: {
        visitId: input.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CREATED,
        actorId: input.actorId,
        metadata: { workInstructionId: wi.id, wiType: input.wiType, source: 'SYSTEM' },
      },
    });

    return wi;
  }

  /** Đóng (COMPLETED) mọi WI cùng loại đang mở của visit. Trả về số WI đã đóng. */
  async closeOpenInstructions(
    tx: Prisma.TransactionClient,
    containerVisitId: string,
    wiType: WorkInstructionType,
    actorId: string,
  ): Promise<number> {
    return this.finishOpenInstructions(tx, containerVisitId, wiType, actorId, WorkInstructionStatus.COMPLETED);
  }

  /** Huỷ (CANCELLED) mọi WI cùng loại đang mở của visit. Trả về số WI đã huỷ. */
  async cancelOpenInstructions(
    tx: Prisma.TransactionClient,
    containerVisitId: string,
    wiType: WorkInstructionType,
    actorId: string,
  ): Promise<number> {
    return this.finishOpenInstructions(tx, containerVisitId, wiType, actorId, WorkInstructionStatus.CANCELLED);
  }

  private async finishOpenInstructions(
    tx: Prisma.TransactionClient,
    containerVisitId: string,
    wiType: WorkInstructionType,
    actorId: string,
    target: typeof WorkInstructionStatus.COMPLETED | typeof WorkInstructionStatus.CANCELLED,
  ): Promise<number> {
    const rows = await tx.workInstruction.findMany({
      where: { containerVisitId, wiType, status: { in: OPEN_WI_STATUSES } },
      select: { id: true, siteId: true },
    });
    if (rows.length === 0) {
      return 0;
    }

    const settings = await this.workflowSettingsService.get(tx, rows[0]!.siteId);
    if (!settings.autoWorkInstructions) {
      return 0;
    }

    const isCompletion = target === WorkInstructionStatus.COMPLETED;
    await tx.workInstruction.updateMany({
      where: { id: { in: rows.map((row) => row.id) } },
      data: isCompletion
        ? { status: WorkInstructionStatus.COMPLETED, completedAt: new Date() }
        : { status: WorkInstructionStatus.CANCELLED },
    });

    for (const row of rows) {
      await tx.containerEvent.create({
        data: {
          visitId: containerVisitId,
          eventType: isCompletion
            ? CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_COMPLETED
            : CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CANCELLED,
          actorId,
          metadata: { workInstructionId: row.id, wiType, source: 'SYSTEM' },
        },
      });
    }

    return rows.length;
  }
```

- [ ] **Step 5: Wiring module**

Trong `work-instructions.module.ts`:
- Thêm `import { WorkflowModule } from '../workflow/workflow.module';`.
- Đổi `imports: [PrismaModule]` thành `imports: [PrismaModule, WorkflowModule]`.
- Giữ nguyên `exports: [WorkInstructionService]`.

`WorkflowModule` (plan 01) phải export `WorkflowSettingsService`. Nếu chưa export, thêm vào mảng `exports` của `workflow.module.ts`.

- [ ] **Step 6: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/work-instructions/services/work-instruction.service.spec.ts`
Expected: PASS, gồm cả các test cũ và 7 test mới.

- [ ] **Step 7: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `work-instruction.service.ts`, `work-instruction.service.spec.ts`, `work-instructions.module.ts` (và có thể `workflow.module.ts`).

---

### Task 2: Repair – draft estimate, dùng lại DRAFT, WI SURVEY/REPAIR

**Files:**
- Modify: `src/modules/repair/services/repair-estimate.service.ts`
- Modify: `src/modules/repair/services/repair-estimate.service.spec.ts`
- Modify: `src/modules/repair/services/repair-work-order.service.ts`
- Modify: `src/modules/repair/services/repair-work-order.service.spec.ts`
- Modify: `src/modules/repair/repair.module.ts`

- [ ] **Step 1: Chuẩn bị hai spec cho tham số constructor mới**

Trong **cả hai** file `repair-estimate.service.spec.ts` và `repair-work-order.service.spec.ts`:

1. Thêm `WorkInstructionType` vào câu import enum từ `'../../../generated/prisma/client'`.

2. Ngay sau các import, thêm:

```ts
const workInstructions = {
  openSystemInstruction: jest.fn(),
  closeOpenInstructions: jest.fn(),
};

beforeEach(() => {
  workInstructions.openSystemInstruction.mockReset();
  workInstructions.closeOpenInstructions.mockReset();
  workInstructions.openSystemInstruction.mockResolvedValue(null);
  workInstructions.closeOpenInstructions.mockResolvedValue(0);
});
```

3. Thay các lời gọi constructor:

| File | Thay | Bằng |
|---|---|---|
| `repair-estimate.service.spec.ts` (11 chỗ) | `new RepairEstimateService(prisma as unknown as PrismaService)` | `new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never)` |
| `repair-work-order.service.spec.ts` (5 chỗ) | `new RepairWorkOrderService(prisma as unknown as PrismaService)` | `new RepairWorkOrderService(prisma as unknown as PrismaService, workInstructions as never)` |

Kiểm tra bằng lệnh sau; kết quả phải rỗng:

```bash
grep -n "as unknown as PrismaService)" apps/api/src/modules/repair/services/repair-estimate.service.spec.ts apps/api/src/modules/repair/services/repair-work-order.service.spec.ts
```

- [ ] **Step 2: Viết test thất bại cho estimate**

Thêm vào cuối `repair-estimate.service.spec.ts`:

```ts
describe('RepairEstimateService – workflow automation', () => {
  const wfActor = { id: 'user-1', icdId: 'site-1' } as never;

  it('createDraftInTx builds a DRAFT estimate from recorded damages and marks repair PENDING', async () => {
    const tx = {
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'est-draft', status: RepairEstimateStatus.DRAFT }),
      },
      containerDamage: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'dmg-1',
            face: DamageFace.ROOF,
            damageType: null,
            repairMethod: null,
            cedexComponent: null,
            cedexDamageCode: null,
            cedexRepairCode: null,
            notes: 'Thủng mái',
          },
        ]),
      },
      containerVisit: { update: jest.fn().mockResolvedValue({}) },
    };
    const service = new RepairEstimateService({} as unknown as PrismaService, workInstructions as never);

    const result = await service.createDraftInTx(tx as never, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      eirRecordId: 'eir-1',
      actorId: 'user-1',
    });

    expect(result.id).toBe('est-draft');
    expect(tx.containerDamage.findMany).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', eirRecordId: 'eir-1' },
    });
    expect(tx.repairEstimate.create).toHaveBeenCalledWith({
      data: {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        repairStandard: RepairStandard.IICL,
        currency: 'VND',
        totalCost: 0,
        createdById: 'user-1',
        items: {
          create: [
            {
              face: DamageFace.ROOF,
              damageType: null,
              repairMethod: null,
              cedexComponent: null,
              cedexDamageCode: null,
              cedexRepairCode: null,
              containerDamageId: 'dmg-1',
              quantity: 1,
              unitCost: 0,
              totalCost: 0,
              notes: 'Thủng mái',
            },
          ],
        },
      },
    });
    expect(tx.containerVisit.update).toHaveBeenCalledWith({
      where: { id: 'visit-1' },
      data: { repairStatus: ContainerRepairStatus.PENDING },
    });
  });

  it('createDraftInTx returns the existing DRAFT without creating another', async () => {
    const tx = {
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({ id: 'est-old', status: RepairEstimateStatus.DRAFT }),
        create: jest.fn(),
      },
      containerDamage: { findMany: jest.fn() },
      containerVisit: { update: jest.fn() },
    };
    const service = new RepairEstimateService({} as unknown as PrismaService, workInstructions as never);

    const result = await service.createDraftInTx(tx as never, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      actorId: 'user-1',
    });

    expect(result.id).toBe('est-old');
    expect(tx.repairEstimate.create).not.toHaveBeenCalled();
    expect(tx.containerVisit.update).not.toHaveBeenCalled();
  });

  it('create reuses the visit DRAFT estimate and replaces its items', async () => {
    const tx = {
      repairEstimateItem: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      repairEstimate: { update: jest.fn().mockResolvedValue({ id: 'est-draft' }) },
    };
    const prisma = {
      containerVisit: { findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', icdId: 'site-1' }) },
      containerDamage: { findMany: jest.fn().mockResolvedValue([]) },
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'est-draft',
          currency: 'VND',
          status: RepairEstimateStatus.DRAFT,
        }),
        create: jest.fn(),
      },
      $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    };
    const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

    await service.create(
      { containerVisitId: 'visit-1', items: [{ face: DamageFace.ROOF, unitCost: 500000 }] } as never,
      wfActor,
    );

    expect(prisma.repairEstimate.create).not.toHaveBeenCalled();
    expect(tx.repairEstimateItem.deleteMany).toHaveBeenCalledWith({ where: { estimateId: 'est-draft' } });
    expect(tx.repairEstimate.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'est-draft' },
        data: expect.objectContaining({ totalCost: 500000, currency: 'VND' }),
      }),
    );
  });

  it('submit closes the open SURVEY instruction of the visit', async () => {
    const tx = {
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'est-1',
          siteId: 'site-1',
          containerVisitId: 'visit-1',
          status: RepairEstimateStatus.DRAFT,
          items: [{ id: 'item-1' }],
        }),
        update: jest.fn().mockResolvedValue({ id: 'est-1', status: RepairEstimateStatus.SUBMITTED }),
      },
    };
    const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
    const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

    await service.submit('est-1', wfActor);

    expect(workInstructions.closeOpenInstructions).toHaveBeenCalledWith(
      tx,
      'visit-1',
      WorkInstructionType.SURVEY,
      'user-1',
    );
  });

  it('approve opens a REPAIR instruction for the visit', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      repairEstimate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'est-1',
          siteId: 'site-1',
          containerVisitId: 'visit-1',
          status: RepairEstimateStatus.SUBMITTED,
        }),
        update: jest.fn().mockResolvedValue({ id: 'est-1', status: RepairEstimateStatus.APPROVED }),
      },
      repairWorkOrder: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'wo-1' }),
      },
      containerVisit: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
    const service = new RepairEstimateService(prisma as unknown as PrismaService, workInstructions as never);

    await service.approve('est-1', wfActor);

    expect(workInstructions.openSystemInstruction).toHaveBeenCalledWith(tx, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      wiType: WorkInstructionType.REPAIR,
      notes: 'Sửa chữa theo báo giá est-1',
      actorId: 'user-1',
    });
  });
});
```

- [ ] **Step 3: Viết test thất bại cho work order**

Trong `repair-work-order.service.spec.ts`, ở test `transitions IN_PROGRESS → COMPLETED`, thêm sau lời gọi `await service.complete(...)` hiện có:

```ts
    expect(workInstructions.closeOpenInstructions).toHaveBeenCalledWith(
      expect.anything(),
      'visit-1',
      WorkInstructionType.REPAIR,
      actor.id,
    );
```

- [ ] **Step 4: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/repair/services`
Expected: FAIL. ts-jest báo `Expected 1 arguments, but got 2` và `Property 'createDraftInTx' does not exist`.

- [ ] **Step 5: Cài đặt `RepairEstimateService`**

Trong `repair-estimate.service.ts`:

1. Đổi câu import enum thành:

```ts
import {
  ContainerRepairStatus,
  Prisma,
  RepairEstimateStatus,
  RepairStandard,
  WorkInstructionType,
} from '../../../generated/prisma/client';
```

và thêm:

```ts
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
```

2. Ngay trên `@Injectable()`, thêm:

```ts
export type CreateDraftEstimateInput = {
  siteId: string;
  containerVisitId: string;
  eirRecordId?: string | null;
  actorId: string;
};
```

3. Đổi constructor:

```ts
  constructor(
    private readonly prisma: PrismaService,
    private readonly workInstructionService: WorkInstructionService,
  ) {}
```

4. Trong `create`, thay toàn bộ phần từ `return this.prisma.repairEstimate.create({` đến hết method bằng:

```ts
    const itemsData = dto.items?.map((item) => ({
      face: item.face,
      damageType: item.damageType,
      repairMethod: item.repairMethod,
      cedexComponent: item.cedexComponent,
      cedexDamageCode: item.cedexDamageCode,
      cedexRepairCode: item.cedexRepairCode,
      containerDamageId: item.containerDamageId,
      quantity: item.quantity ?? 1,
      unitCost: item.unitCost,
      totalCost: item.unitCost * (item.quantity ?? 1),
      notes: item.notes,
    }));

    // Spec §8.3: gate-in đã tạo sẵn DRAFT → hoàn thiện DRAFT đó thay vì tạo báo giá thứ hai.
    const existingDraft = await this.prisma.repairEstimate.findFirst({
      where: {
        siteId: actor.icdId,
        containerVisitId: dto.containerVisitId,
        status: RepairEstimateStatus.DRAFT,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingDraft) {
      return this.prisma.$transaction(async (tx) => {
        if (itemsData) {
          await tx.repairEstimateItem.deleteMany({ where: { estimateId: existingDraft.id } });
        }
        return tx.repairEstimate.update({
          where: { id: existingDraft.id },
          data: {
            ...(dto.repairStandard ? { repairStandard: dto.repairStandard } : {}),
            currency: dto.currency ?? existingDraft.currency,
            ...(itemsData ? { totalCost, items: { create: itemsData } } : {}),
          },
          include: ESTIMATE_DETAIL_INCLUDE,
        });
      });
    }

    return this.prisma.repairEstimate.create({
      data: {
        siteId: actor.icdId,
        containerVisitId: dto.containerVisitId,
        repairStandard: dto.repairStandard,
        currency: dto.currency ?? 'VND',
        totalCost,
        createdById: actor.id,
        items: itemsData ? { create: itemsData } : undefined,
      },
      include: ESTIMATE_DETAIL_INCLUDE,
    });
  }
```

5. Ngay sau method `create`, thêm:

```ts
  /**
   * Spec §8.3: tạo báo giá DRAFT trong transaction gate-in khi container hỏng nặng.
   * Idempotent theo DRAFT của visit. Đặt repairStatus=PENDING để chốt REPAIR_PENDING chặn xuất.
   */
  async createDraftInTx(tx: Prisma.TransactionClient, input: CreateDraftEstimateInput) {
    const existing = await tx.repairEstimate.findFirst({
      where: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        status: RepairEstimateStatus.DRAFT,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return existing;
    }

    const damages = await tx.containerDamage.findMany({
      where: {
        containerVisitId: input.containerVisitId,
        ...(input.eirRecordId ? { eirRecordId: input.eirRecordId } : {}),
      },
    });

    const estimate = await tx.repairEstimate.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        repairStandard: RepairStandard.IICL,
        currency: 'VND',
        totalCost: 0,
        createdById: input.actorId,
        items:
          damages.length > 0
            ? {
                create: damages.map((damage) => ({
                  face: damage.face,
                  damageType: damage.damageType,
                  repairMethod: damage.repairMethod,
                  cedexComponent: damage.cedexComponent,
                  cedexDamageCode: damage.cedexDamageCode,
                  cedexRepairCode: damage.cedexRepairCode,
                  containerDamageId: damage.id,
                  quantity: 1,
                  unitCost: 0,
                  totalCost: 0,
                  notes: damage.notes,
                })),
              }
            : undefined,
      },
    });

    await tx.containerVisit.update({
      where: { id: input.containerVisitId },
      data: { repairStatus: ContainerRepairStatus.PENDING },
    });

    return estimate;
  }
```

6. Trong `submit`, thay `return tx.repairEstimate.update({ ...giữ nguyên... });` ở cuối callback bằng:

```ts
      const submitted = await tx.repairEstimate.update({
        where: { id },
        data: {
          status: RepairEstimateStatus.SUBMITTED,
          submittedAt: new Date(),
        },
        include: ESTIMATE_DETAIL_INCLUDE,
      });

      await this.workInstructionService.closeOpenInstructions(
        tx,
        estimate.containerVisitId,
        WorkInstructionType.SURVEY,
        actor.id,
      );

      return submitted;
```

7. Trong `approve`, ngay trước `return updated;` (sau khối `// Update container visit repair status`), thêm:

```ts
      await this.workInstructionService.openSystemInstruction(tx, {
        siteId: actor.icdId,
        containerVisitId: estimate.containerVisitId,
        wiType: WorkInstructionType.REPAIR,
        notes: `Sửa chữa theo báo giá ${id}`,
        actorId: actor.id,
      });
```

- [ ] **Step 6: Cài đặt `RepairWorkOrderService.complete`**

Trong `repair-work-order.service.ts`:

1. Thêm `WorkInstructionType` vào câu import enum từ `'../../../generated/prisma/client'`, và thêm:

```ts
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
```

2. Đổi constructor:

```ts
  constructor(
    private readonly prisma: PrismaService,
    private readonly workInstructionService: WorkInstructionService,
  ) {}
```

3. Trong `complete`, ngay sau `tx.containerVisit.update({ where: { id: workOrder.estimate.containerVisitId }, data: { repairStatus: ContainerRepairStatus.COMPLETED } })` và trước `return updated;`, thêm:

```ts
      await this.workInstructionService.closeOpenInstructions(
        tx,
        workOrder.estimate.containerVisitId,
        WorkInstructionType.REPAIR,
        actor.id,
      );
```

- [ ] **Step 7: Wiring module**

Trong `repair.module.ts`:
- Thêm `import { WorkInstructionsModule } from '../work-instructions/work-instructions.module';`.
- Đổi `imports: [PrismaModule]` thành `imports: [PrismaModule, WorkInstructionsModule]`.

- [ ] **Step 8: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/repair/services`
Expected: PASS (các test cũ và 5 test mới trong estimate, 1 assertion mới trong work order).

- [ ] **Step 9: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `repair-estimate.service.ts`, `repair-estimate.service.spec.ts`, `repair-work-order.service.ts`, `repair-work-order.service.spec.ts`, `repair.module.ts`.

---

### Task 3: Gate-in – `GateInAutomationService`

**Files:**
- Create: `src/modules/gate-in/services/gate-in-automation.service.ts`
- Create: `src/modules/gate-in/services/gate-in-automation.service.spec.ts`
- Modify: `src/modules/gate-in/gate-in.service.ts`
- Modify: `src/modules/gate-in/gate-in.service.spec.ts`
- Modify: `src/modules/gate-in/gate-in.module.ts`

- [ ] **Step 1: Viết test thất bại**

Tạo `src/modules/gate-in/services/gate-in-automation.service.spec.ts`:

```ts
import { ContainerConditionCode, WorkInstructionType } from '../../../generated/prisma/client';
import { GateInAutomationService } from './gate-in-automation.service';

describe('GateInAutomationService', () => {
  const tx = { marker: 'tx' };
  let workInstructions: { openSystemInstruction: jest.Mock };
  let repairEstimates: { createDraftInTx: jest.Mock };
  let service: GateInAutomationService;

  const baseInput = {
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    eirRecordId: 'eir-1',
    conditionNotes: null,
    actorId: 'user-1',
  };

  beforeEach(() => {
    workInstructions = { openSystemInstruction: jest.fn().mockResolvedValue({ id: 'wi-1' }) };
    repairEstimates = { createDraftInTx: jest.fn().mockResolvedValue({ id: 'est-draft' }) };
    service = new GateInAutomationService(workInstructions as never, repairEstimates as never);
  });

  it('opens only a MOVE instruction for a sound container', async () => {
    const result = await service.afterGateInTx(tx as never, {
      ...baseInput,
      conditionCode: ContainerConditionCode.SOUND,
    });

    expect(result).toEqual({ draftEstimateId: null });
    expect(workInstructions.openSystemInstruction).toHaveBeenCalledTimes(1);
    expect(workInstructions.openSystemInstruction).toHaveBeenCalledWith(tx, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      wiType: WorkInstructionType.MOVE,
      notes: 'Di chuyển vào bãi sau gate-in',
      actorId: 'user-1',
    });
    expect(repairEstimates.createDraftInTx).not.toHaveBeenCalled();
  });

  it('does not create a draft estimate for MINOR_DAMAGE', async () => {
    await service.afterGateInTx(tx as never, {
      ...baseInput,
      conditionCode: ContainerConditionCode.MINOR_DAMAGE,
    });

    expect(repairEstimates.createDraftInTx).not.toHaveBeenCalled();
  });

  it.each([ContainerConditionCode.MAJOR_DAMAGE, ContainerConditionCode.NOT_SUITABLE_FOR_USE])(
    'creates a draft estimate and a SURVEY instruction for %s',
    async (conditionCode) => {
      const result = await service.afterGateInTx(tx as never, {
        ...baseInput,
        conditionCode,
        conditionNotes: 'Thủng mái 30cm',
      });

      expect(result).toEqual({ draftEstimateId: 'est-draft' });
      expect(repairEstimates.createDraftInTx).toHaveBeenCalledWith(tx, {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        eirRecordId: 'eir-1',
        actorId: 'user-1',
      });
      expect(workInstructions.openSystemInstruction).toHaveBeenCalledWith(tx, {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        wiType: WorkInstructionType.SURVEY,
        notes: 'Giám định hư hỏng: Thủng mái 30cm',
        actorId: 'user-1',
      });
    },
  );

  it('uses a default note when gate-in has no condition notes', async () => {
    await service.afterGateInTx(tx as never, {
      ...baseInput,
      conditionCode: ContainerConditionCode.MAJOR_DAMAGE,
    });

    expect(workInstructions.openSystemInstruction).toHaveBeenLastCalledWith(
      tx,
      expect.objectContaining({ notes: 'Giám định hư hỏng: không có ghi chú' }),
    );
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/gate-in/services/gate-in-automation.service.spec.ts`
Expected: FAIL với `Cannot find module './gate-in-automation.service'`.

- [ ] **Step 3: Cài đặt service**

Tạo `src/modules/gate-in/services/gate-in-automation.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import {
  ContainerConditionCode,
  Prisma,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import { RepairEstimateService } from '../../repair/services/repair-estimate.service';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';

const DAMAGED_CONDITIONS: ReadonlySet<ContainerConditionCode> = new Set<ContainerConditionCode>([
  ContainerConditionCode.MAJOR_DAMAGE,
  ContainerConditionCode.NOT_SUITABLE_FOR_USE,
]);

export type GateInAutomationInput = {
  siteId: string;
  containerVisitId: string;
  eirRecordId: string;
  conditionCode: ContainerConditionCode;
  conditionNotes: string | null;
  actorId: string;
};

/**
 * Tự động hoá sau gate-in (spec §8.2, §8.3), chạy trong cùng transaction gate-in:
 * - luôn mở WI MOVE để đưa container vào bãi;
 * - container hỏng nặng: tạo báo giá DRAFT và mở WI SURVEY.
 */
@Injectable()
export class GateInAutomationService {
  constructor(
    private readonly workInstructionService: WorkInstructionService,
    private readonly repairEstimateService: RepairEstimateService,
  ) {}

  async afterGateInTx(
    tx: Prisma.TransactionClient,
    input: GateInAutomationInput,
  ): Promise<{ draftEstimateId: string | null }> {
    await this.workInstructionService.openSystemInstruction(tx, {
      siteId: input.siteId,
      containerVisitId: input.containerVisitId,
      wiType: WorkInstructionType.MOVE,
      notes: 'Di chuyển vào bãi sau gate-in',
      actorId: input.actorId,
    });

    if (!DAMAGED_CONDITIONS.has(input.conditionCode)) {
      return { draftEstimateId: null };
    }

    const draft = await this.repairEstimateService.createDraftInTx(tx, {
      siteId: input.siteId,
      containerVisitId: input.containerVisitId,
      eirRecordId: input.eirRecordId,
      actorId: input.actorId,
    });

    await this.workInstructionService.openSystemInstruction(tx, {
      siteId: input.siteId,
      containerVisitId: input.containerVisitId,
      wiType: WorkInstructionType.SURVEY,
      notes: `Giám định hư hỏng: ${input.conditionNotes ?? 'không có ghi chú'}`,
      actorId: input.actorId,
    });

    return { draftEstimateId: draft.id };
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/gate-in/services/gate-in-automation.service.spec.ts`
Expected: PASS (5 test).

- [ ] **Step 5: Gọi từ `GateInService.gateIn`**

Trong `gate-in.service.ts`:

1. Thêm import:

```ts
import { GateInAutomationService } from './services/gate-in-automation.service';
```

2. Thêm tham số **cuối cùng** vào constructor, sau mọi tham số plan 01 đã thêm:

```ts
    private readonly gateInAutomationService: GateInAutomationService,
```

3. Trong callback `$transaction` của `gateIn`, tìm câu `await this.truckVisitTransitionService.completeIfAllContainersGateIn(tx, truckCtx.id, actor.id);` và câu `await this.ediOutboxService.enqueueCodecoGateIn(visitId, actor.icdId, tx);`. Chèn giữa hai câu này:

```ts
      // Spec §8.2/§8.3: WI MOVE vào bãi; hỏng nặng → báo giá DRAFT + WI SURVEY
      await this.gateInAutomationService.afterGateInTx(tx, {
        siteId: actor.icdId,
        containerVisitId: visitId,
        eirRecordId: eirRecord.id,
        conditionCode: dto.conditionCode ?? ContainerConditionCode.SOUND,
        conditionNotes: dto.conditionNotes ?? null,
        actorId: actor.id,
      });
```

`eirRecord` là biến giữ bản ghi EIR GATE_IN tạo trong cùng transaction. Nếu plan 01 đã đổi cách tạo EIR (qua `EirService.createInTx`), dùng biến kết quả của lời gọi đó; giá trị trả về `eirRecordId` của transaction là cùng id.

- [ ] **Step 6: Cập nhật `gate-in.service.spec.ts`**

1. Trong `buildMocks`, thêm vào object trả về:

```ts
    gateInAutomationService: {
      afterGateInTx: jest.fn().mockResolvedValue({ draftEstimateId: null }),
    },
```

2. Ở cả 5 chỗ `new GateInService(...)`, thêm `mocks.gateInAutomationService as never` làm đối số **cuối cùng**, sau các đối số plan 01 đã thêm. Nếu một test destructure kết quả `buildMocks` thay vì giữ biến `mocks`, thêm `gateInAutomationService` vào phần destructure và truyền biến đó.

3. Trong test gate-in thành công đầu tiên (gọi `buildMocks(0)` rồi `service.gateIn(...)` không ném lỗi), thêm sau lời gọi `await service.gateIn(...)`:

```ts
    expect(mocks.gateInAutomationService.afterGateInTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        conditionCode: ContainerConditionCode.SOUND,
        conditionNotes: null,
      }),
    );
```

`ContainerConditionCode` đã được spec import để dựng `dto`.

- [ ] **Step 7: Wiring module**

Trong `gate-in.module.ts`:
- Thêm import:

```ts
import { RepairModule } from '../repair/repair.module';
import { WorkInstructionsModule } from '../work-instructions/work-instructions.module';
import { GateInAutomationService } from './services/gate-in-automation.service';
```

- Thêm `RepairModule, WorkInstructionsModule` vào cuối mảng `imports`.
- Thêm `GateInAutomationService` vào mảng `providers`.

- [ ] **Step 8: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/gate-in`
Expected: PASS.

- [ ] **Step 9: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `gate-in/services/gate-in-automation.service.ts` (mới), `gate-in/services/gate-in-automation.service.spec.ts` (mới), `gate-in.service.ts`, `gate-in.service.spec.ts`, `gate-in.module.ts`.

---

### Task 4: Yard – gán bãi đóng MOVE

**Files:**
- Modify: `src/modules/yard/services/yard-assignment.service.ts`
- Modify: `src/modules/yard/services/yard-assignment.service.spec.ts`
- Modify: `src/modules/yard/yard.module.ts`

- [ ] **Step 1: Viết test thất bại**

Trong `yard-assignment.service.spec.ts`:

1. Thêm import:

```ts
import { WorkInstructionType } from '../../../generated/prisma/client';
import type { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
```

Có thể gộp `WorkInstructionType` vào câu import enum sẵn có (`ContainerVisitStatus, Prisma, YardLocationSource`).

2. Ngay sau `let service: YardAssignmentService;`, thêm:

```ts
  const mockWorkInstructions = { closeOpenInstructions: jest.fn() };
```

3. Trong `beforeEach`, ngay trước `service = new YardAssignmentService(`, thêm:

```ts
    mockWorkInstructions.closeOpenInstructions.mockReset().mockResolvedValue(1);
```

4. Thêm đối số cuối cho lời gọi `new YardAssignmentService(...)`, sau `mockRecommendationService as unknown as YardRecommendationService,`:

```ts
      mockWorkInstructions as unknown as WorkInstructionService,
```

5. Trong test `assigns slot with ML source, links recommendationId and triggers feedback recording`, thêm ngay sau khối `expect(mockEventService.record).toHaveBeenCalledWith(...)`:

```ts
    expect(mockWorkInstructions.closeOpenInstructions).toHaveBeenCalledWith(
      mockPrisma,
      'visit-1',
      WorkInstructionType.MOVE,
      sampleActor.id,
    );
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/yard/services/yard-assignment.service.spec.ts`
Expected: FAIL với `TS2554: Expected 5 arguments, but got 6`.

- [ ] **Step 3: Cài đặt**

Trong `yard-assignment.service.ts`:

1. Đổi câu import enum thành:

```ts
import { Prisma, WorkInstructionType, YardLocationSource } from '../../../generated/prisma/client';
```

và thêm:

```ts
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
```

2. Thêm tham số cuối vào constructor, sau `private readonly recommendationService: YardRecommendationService,`:

```ts
    private readonly workInstructionService: WorkInstructionService,
```

3. Trong `assign`, tìm khối `await this.containerEventService.record(tx, { containerVisitId: visitId, eventType: CONTAINER_EVENT_TYPES.YARD_ASSIGNED, ... });`. Ngay sau khối đó và trước `return location.id;`, thêm:

```ts
      // Spec §8.1: container đã vào slot → WI MOVE (vào bãi) hoàn tất
      await this.workInstructionService.closeOpenInstructions(
        tx,
        visitId,
        WorkInstructionType.MOVE,
        actor.id,
      );
```

- [ ] **Step 4: Wiring module**

Trong `yard.module.ts`:
- Thêm `import { WorkInstructionsModule } from '../work-instructions/work-instructions.module';`.
- Đổi `imports: [PrismaModule, ContainersModule, NotificationsModule]` thành `imports: [PrismaModule, ContainersModule, NotificationsModule, WorkInstructionsModule]`.

- [ ] **Step 5: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/yard/services/yard-assignment.service.spec.ts`
Expected: PASS.

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `yard-assignment.service.ts`, `yard-assignment.service.spec.ts`, `yard.module.ts`.

---

### Task 5: Gate pass – issue mở MOVE, cancel huỷ MOVE

**Files:**
- Modify: `src/modules/gate-pass/services/gate-pass.service.ts`
- Modify: `src/modules/gate-pass/services/gate-pass-qr.service.spec.ts`
- Create: `src/modules/gate-pass/services/gate-pass-work-instruction.spec.ts`
- Modify: `src/modules/gate-pass/gate-pass.module.ts`

- [ ] **Step 1: Viết test thất bại**

Tạo `src/modules/gate-pass/services/gate-pass-work-instruction.spec.ts`. Test này dựng service qua Nest testing module (`useMocker`), nên không phụ thuộc thứ tự tham số constructor mà plan 01 có thể đã đổi.

```ts
import { Test } from '@nestjs/testing';
import { GatePassStatus, WorkInstructionType } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../../containers/services/container-visit-transition.service';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { GatePassService } from './gate-pass.service';

describe('GatePassService – work instructions', () => {
  const actor = { id: 'user-1', icdId: 'site-1' } as never;

  const tx = {
    $queryRaw: jest.fn(),
    gatePass: { findFirst: jest.fn(), update: jest.fn() },
  };
  const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  const transition = { restoreInYardAfterGatePassClosed: jest.fn() };
  const events = { record: jest.fn() };
  const workInstructions = { cancelOpenInstructions: jest.fn(), openSystemInstruction: jest.fn() };

  let service: GatePassService;

  beforeEach(async () => {
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: 'gp-1' }]);
    tx.gatePass.findFirst.mockResolvedValue({
      id: 'gp-1',
      code: 'GP-0001',
      containerVisitId: 'visit-1',
      status: GatePassStatus.ACTIVE,
    });
    tx.gatePass.update.mockResolvedValue({ id: 'gp-1', status: GatePassStatus.CANCELLED });
    transition.restoreInYardAfterGatePassClosed.mockResolvedValue(undefined);
    events.record.mockResolvedValue(undefined);
    workInstructions.cancelOpenInstructions.mockResolvedValue(1);

    const moduleRef = await Test.createTestingModule({
      providers: [
        GatePassService,
        { provide: PrismaService, useValue: prisma },
        { provide: ContainerVisitTransitionService, useValue: transition },
        { provide: ContainerEventService, useValue: events },
        { provide: WorkInstructionService, useValue: workInstructions },
      ],
    })
      .useMocker(() => ({}))
      .compile();

    service = moduleRef.get(GatePassService);
    jest.spyOn(service, 'findById').mockResolvedValue({ id: 'gp-1' } as never);
  });

  it('cancels the outbound MOVE instruction inside the cancel transaction', async () => {
    await service.cancel('gp-1', { cancelReason: 'Khách đổi lịch lấy hàng' } as never, actor);

    expect(workInstructions.cancelOpenInstructions).toHaveBeenCalledWith(
      tx,
      'visit-1',
      WorkInstructionType.MOVE,
      'user-1',
    );
    expect(transition.restoreInYardAfterGatePassClosed).toHaveBeenCalled();
  });

  it('does not touch work instructions when the gate pass is not ACTIVE', async () => {
    tx.gatePass.findFirst.mockResolvedValue({
      id: 'gp-1',
      code: 'GP-0001',
      containerVisitId: 'visit-1',
      status: GatePassStatus.USED,
    });

    await expect(
      service.cancel('gp-1', { cancelReason: 'Khách đổi lịch lấy hàng' } as never, actor),
    ).rejects.toMatchObject({ response: { code: 'GATE_PASS_INVALID_STATE' } });
    expect(workInstructions.cancelOpenInstructions).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/gate-pass/services/gate-pass-work-instruction.spec.ts`
Expected: FAIL ở test đầu: `expect(workInstructions.cancelOpenInstructions).toHaveBeenCalledWith(...)` — `Number of calls: 0`. Service chưa inject `WorkInstructionService` nên provider này bị bỏ qua.

- [ ] **Step 3: Cài đặt**

Trong `gate-pass.service.ts`:

1. Đổi câu import enum thành:

```ts
import {
  ContainerVisitStatus,
  GatePassStatus,
  Prisma,
  WorkInstructionType,
} from '../../../generated/prisma/client';
```

và thêm:

```ts
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
```

2. Thêm tham số **cuối cùng** vào constructor, sau mọi tham số hiện có (kể cả tham số plan 01 đã thêm, nếu có):

```ts
    private readonly workInstructionService: WorkInstructionService,
```

3. Trong `issue`, tìm khối `// 6. Record event` (`await this.eventService.record(tx, { containerVisitId: visit.id, eventType: CONTAINER_EVENT_TYPES.GATE_PASS_ISSUED, ... });`). Ngay sau khối đó và trước `return { gatePassId: gatePass.id, ...`, thêm:

```ts
        // 7. Spec §8.1: WI MOVE đưa container ra cổng (idempotent nếu đã có MOVE đang mở)
        await this.workInstructionService.openSystemInstruction(tx, {
          siteId: actor.icdId,
          containerVisitId: visit.id,
          wiType: WorkInstructionType.MOVE,
          notes: `Di chuyển ra cổng theo Gate Pass ${gatePass.code}`,
          actorId: actor.id,
        });
```

4. Trong `cancel`, tìm khối `await this.eventService.record(tx, { containerVisitId: gatePass.containerVisitId, eventType: CONTAINER_EVENT_TYPES.GATE_PASS_CANCELLED, ... });`. Ngay sau khối đó, vẫn trong callback `$transaction`, thêm:

```ts
      // Spec §8.1: Gate Pass bị huỷ → WI MOVE ra cổng không còn ý nghĩa
      await this.workInstructionService.cancelOpenInstructions(
        tx,
        gatePass.containerVisitId,
        WorkInstructionType.MOVE,
        actor.id,
      );
```

- [ ] **Step 4: Sửa spec cũ dựng service theo vị trí**

Trong `gate-pass-qr.service.spec.ts`, ở lời gọi `new GatePassService(...)`, thêm `{} as never,` làm đối số cuối, sau `tokens as unknown as Dependencies[4],` (hoặc sau đối số cuối plan 01 đã thêm).

- [ ] **Step 5: Wiring module**

Trong `gate-pass.module.ts`:
- Thêm `import { WorkInstructionsModule } from '../work-instructions/work-instructions.module';`.
- Thêm `WorkInstructionsModule` vào cuối mảng `imports` (`[PrismaModule, ContainersModule, YardModule, OperationalHoldsModule, BillingModule, ...]`).

- [ ] **Step 6: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/gate-pass`
Expected: PASS (2 test mới và các spec gate-pass cũ).

- [ ] **Step 7: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `gate-pass.service.ts`, `gate-pass-qr.service.spec.ts`, `gate-pass-work-instruction.spec.ts` (mới), `gate-pass.module.ts`.

---

### Task 6: Gate-out – đóng MOVE

**Files:**
- Modify: `src/modules/gate-out/services/gate-out.service.ts`
- Modify: `src/modules/gate-out/services/gate-out.service.spec.ts`
- Modify: `src/modules/gate-out/gate-out.module.ts`

- [ ] **Step 1: Viết test thất bại**

Trong `gate-out.service.spec.ts`:

1. Đổi câu import enum thành:

```ts
import { ContainerVisitStatus, GatePassStatus, WorkInstructionType } from '../../../generated/prisma/client';
```

2. Trong test `queues the consignee email alongside the gate event inside the gate-out transaction`, ngay sau `const notifications = { triggerGateOutNotification: jest.fn() };`, thêm:

```ts
    const workInstructions = { closeOpenInstructions: jest.fn().mockResolvedValue(1) };
```

3. Trong test đó, thêm `workInstructions as never,` làm đối số cuối của `new GateOutService(...)`, sau `{ matchContainerToItem: jest.fn() } as never,` (hoặc sau đối số cuối plan 01 đã thêm).

4. Trong test đó, thêm sau khối `expect(notifications.triggerGateOutNotification).toHaveBeenCalledWith(...)`:

```ts
    expect(workInstructions.closeOpenInstructions).toHaveBeenCalledWith(
      expect.anything(),
      'visit',
      WorkInstructionType.MOVE,
      'staff',
    );
```

5. Trong test `rejects expired passes without attempting writes that would be rolled back`, thêm `{} as never,` làm đối số cuối của `new GateOutService(...)`.

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/gate-out/services/gate-out.service.spec.ts`
Expected: FAIL với `TS2554: Expected 10 arguments, but got 11` (hoặc số tương ứng nếu plan 01 đã thêm tham số).

- [ ] **Step 3: Cài đặt**

Trong `gate-out.service.ts`:

1. Thêm `WorkInstructionType` vào câu import `{ ContainerVisitStatus, GatePassStatus, ReleaseOrderItemStatus, ReleaseOrderStatus } from '../../../generated/prisma/client'`, và thêm:

```ts
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
```

2. Thêm tham số **cuối cùng** vào constructor, sau `private readonly releaseOrderService: ReleaseOrderService,` (hoặc sau tham số cuối plan 01 đã thêm):

```ts
    private readonly workInstructionService: WorkInstructionService,
```

3. Trong `confirmGateOut`, tìm khối `// 8. Record GATE_OUT event` (`await this.eventService.record(tx, { containerVisitId: visit.id, eventType: CONTAINER_EVENT_TYPES.GATE_OUT, ... });`). Ngay sau khối đó và trước `// 9. Enqueue CODECO Gate-out message in outbox`, thêm:

```ts
      // 8b. Spec §8.1: container đã ra cổng → WI MOVE (ra cổng) hoàn tất
      await this.workInstructionService.closeOpenInstructions(
        tx,
        visit.id,
        WorkInstructionType.MOVE,
        actor.id,
      );
```

- [ ] **Step 4: Wiring module**

Trong `gate-out.module.ts`:
- Thêm `import { WorkInstructionsModule } from '../work-instructions/work-instructions.module';`.
- Thêm `WorkInstructionsModule,` vào cuối mảng `imports`, sau `ReleaseOrdersModule,`.

- [ ] **Step 5: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/gate-out/services/gate-out.service.spec.ts`
Expected: PASS (2 test).

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `gate-out.service.ts`, `gate-out.service.spec.ts`, `gate-out.module.ts`.

---

### Task 7: Truck appointment – direction/RO, validate, filter, `completeByTruckVisitInTx`

**Files:**
- Modify: `src/modules/truck-appointments/dtos/create-truck-appointment.dto.ts`
- Modify: `src/modules/truck-appointments/dtos/query-truck-appointments.dto.ts`
- Modify: `src/modules/truck-appointments/constants/truck-appointment-error-codes.constants.ts`
- Modify: `src/modules/truck-appointments/services/truck-appointment.service.ts`
- Create: `src/modules/truck-appointments/services/truck-appointment-direction.spec.ts`

- [ ] **Step 1: Viết test thất bại**

Tạo `src/modules/truck-appointments/services/truck-appointment-direction.spec.ts`:

```ts
import { BadRequestException } from '@nestjs/common';
import {
  AppointmentDirection,
  AppointmentStatus,
  ReleaseOrderStatus,
} from '../../../generated/prisma/enums';
import { TRUCK_APPOINTMENT_ERROR_CODES } from '../constants/truck-appointment-error-codes.constants';
import { TruckAppointmentService } from './truck-appointment.service';

const actor = { id: 'user-1', icdId: 'site-1' } as never;
const slot = {
  slotStart: '2026-12-10T08:00:00.000Z',
  slotEnd: '2026-12-10T10:00:00.000Z',
};

function makeMocks() {
  const tx = {
    truckAppointment: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'appt-1', ...data }),
        ),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    releaseOrder: { findFirst: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    truckAppointment: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  return { tx, prisma, service: new TruckAppointmentService(prisma as never) };
}

async function captureError(promise: Promise<unknown>): Promise<BadRequestException> {
  try {
    await promise;
  } catch (error) {
    return error as BadRequestException;
  }
  throw new Error('Expected the promise to reject');
}

describe('TruckAppointmentService – direction & release order', () => {
  it('defaults to an IN appointment without a release order', async () => {
    const { tx, service } = makeMocks();

    await service.create({ ...slot, containerNumber: 'MSCU1234565' }, actor);

    expect(tx.truckAppointment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        direction: AppointmentDirection.IN,
        releaseOrderId: null,
        containerNumber: 'MSCU1234565',
      }),
    });
  });

  it('rejects a release order on an IN appointment before opening a transaction', async () => {
    const { prisma, service } = makeMocks();

    const error = await captureError(
      service.create(
        { ...slot, direction: AppointmentDirection.IN, releaseOrderId: '7f1c2a4e-0000-4000-8000-000000000001' },
        actor,
      ),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_ALLOWED_FOR_IN,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires a container number or a release order for an OUT appointment', async () => {
    const { service } = makeMocks();

    const error = await captureError(
      service.create({ ...slot, direction: AppointmentDirection.OUT }, actor),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: TRUCK_APPOINTMENT_ERROR_CODES.OUT_TARGET_REQUIRED,
    });
  });

  it('rejects an OUT appointment whose release order is not AUTHORIZED in the site', async () => {
    const { tx, service } = makeMocks();
    tx.releaseOrder.findFirst.mockResolvedValue(null);

    const error = await captureError(
      service.create({ ...slot, direction: AppointmentDirection.OUT, releaseOrderId: 'ro-1' }, actor),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_AUTHORIZED,
    });
    expect(tx.releaseOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'ro-1', siteId: 'site-1', status: ReleaseOrderStatus.AUTHORIZED },
      select: { id: true },
    });
    expect(tx.truckAppointment.create).not.toHaveBeenCalled();
  });

  it('creates an OUT appointment linked to an AUTHORIZED release order', async () => {
    const { tx, service } = makeMocks();
    tx.releaseOrder.findFirst.mockResolvedValue({ id: 'ro-1' });

    const created = await service.create(
      { ...slot, direction: AppointmentDirection.OUT, releaseOrderId: 'ro-1', plateNumber: '51C12345' },
      actor,
    );

    expect(created).toMatchObject({ direction: AppointmentDirection.OUT, releaseOrderId: 'ro-1' });
  });

  it('filters the list by direction', async () => {
    const { prisma, service } = makeMocks();

    await service.findAll(actor, { direction: AppointmentDirection.OUT });

    expect(prisma.truckAppointment.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ siteId: 'site-1', direction: AppointmentDirection.OUT }),
    });
  });

  it('completeByTruckVisitInTx completes the CHECKED_IN inbound appointment of a truck visit', async () => {
    const { tx, service } = makeMocks();

    const count = await service.completeByTruckVisitInTx(tx as never, 'tv-1');

    expect(count).toBe(1);
    expect(tx.truckAppointment.updateMany).toHaveBeenCalledWith({
      where: {
        truckVisitId: 'tv-1',
        direction: AppointmentDirection.IN,
        status: AppointmentStatus.CHECKED_IN,
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
  });
});
```

Nếu plan 01 đã thêm tham số constructor cho `TruckAppointmentService`, truyền thêm `{} as never` cho mỗi tham số đó trong `makeMocks`.

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/truck-appointments/services/truck-appointment-direction.spec.ts`
Expected: FAIL. ts-jest báo `Object literal may only specify known properties, and 'direction' does not exist in type 'CreateTruckAppointmentDto'` và `Property 'RELEASE_ORDER_NOT_ALLOWED_FOR_IN' does not exist`.

- [ ] **Step 3: Mã lỗi**

Trong `truck-appointment-error-codes.constants.ts`, thêm vào cuối object `TRUCK_APPOINTMENT_ERROR_CODES`, sau `NOT_CONFIRMED: 'TRUCK_APPOINTMENT_NOT_CONFIRMED',`:

```ts
  RELEASE_ORDER_NOT_ALLOWED_FOR_IN: 'TRUCK_APPOINTMENT_RELEASE_ORDER_NOT_ALLOWED_FOR_IN',
  OUT_TARGET_REQUIRED: 'TRUCK_APPOINTMENT_OUT_TARGET_REQUIRED',
  RELEASE_ORDER_NOT_AUTHORIZED: 'TRUCK_APPOINTMENT_RELEASE_ORDER_NOT_AUTHORIZED',
```

- [ ] **Step 4: DTO**

1. `create-truck-appointment.dto.ts`: đổi dòng import thành:

```ts
import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AppointmentDirection } from '../../../generated/prisma/enums';
```

và thêm vào cuối class, sau trường `notes`:

```ts

  @IsOptional()
  @IsEnum(AppointmentDirection)
  direction?: AppointmentDirection;

  @IsOptional()
  @IsUUID()
  releaseOrderId?: string;
```

2. `query-truck-appointments.dto.ts`: đổi import enum thành `import { AppointmentDirection, AppointmentStatus } from '../../../generated/prisma/enums';` và thêm vào cuối class:

```ts

  @IsOptional()
  @IsEnum(AppointmentDirection)
  direction?: AppointmentDirection;
```

- [ ] **Step 5: Service**

Trong `truck-appointment.service.ts`:

1. Đổi import enum thành:

```ts
import {
  AppointmentDirection,
  AppointmentStatus,
  ReleaseOrderStatus,
  TruckVisitStatus,
} from '../../../generated/prisma/enums';
```

Thêm `import type { Prisma } from '../../../generated/prisma/client';` nếu file chưa import `Prisma`.

2. Trong `interface QueryTruckAppointmentsParams`, thêm sau `status?: AppointmentStatus;`:

```ts
  direction?: AppointmentDirection;
```

3. Trong `findAll`, trong object `where`, thêm sau dòng `...(params.status ? { status: params.status } : {}),`:

```ts
      ...(params.direction ? { direction: params.direction } : {}),
```

4. Trong `create`, ngay sau `const slotEnd = new Date(dto.slotEnd);` và trước `return this.prisma.$transaction(`, thêm:

```ts
    const direction = dto.direction ?? AppointmentDirection.IN;

    // Spec §10: lịch IN không gắn Release Order; lịch OUT phải có container hoặc Release Order
    if (direction === AppointmentDirection.IN && dto.releaseOrderId) {
      throw new BadRequestException({
        code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_ALLOWED_FOR_IN,
        message: 'Lịch hẹn nhập (IN) không được gắn Lệnh xuất hàng.',
      });
    }
    if (direction === AppointmentDirection.OUT && !dto.containerNumber && !dto.releaseOrderId) {
      throw new BadRequestException({
        code: TRUCK_APPOINTMENT_ERROR_CODES.OUT_TARGET_REQUIRED,
        message: 'Lịch hẹn xuất (OUT) cần số container hoặc Lệnh xuất hàng.',
      });
    }
```

5. Trong callback `$transaction` của `create`, ngay trước `return tx.truckAppointment.create({`, thêm:

```ts
      if (dto.releaseOrderId) {
        const releaseOrder = await tx.releaseOrder.findFirst({
          where: { id: dto.releaseOrderId, siteId: actor.icdId, status: ReleaseOrderStatus.AUTHORIZED },
          select: { id: true },
        });
        if (!releaseOrder) {
          throw new BadRequestException({
            code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_AUTHORIZED,
            message: 'Lệnh xuất hàng không tồn tại hoặc chưa được duyệt.',
          });
        }
      }
```

6. Trong `data` của `tx.truckAppointment.create`, thêm sau `notes: dto.notes ?? null,`:

```ts
          direction,
          releaseOrderId: dto.releaseOrderId ?? null,
```

7. Thêm method vào cuối class:

```ts
  /**
   * Spec §10: truck visit COMPLETED → lịch hẹn IN đã CHECKED_IN của xe đó chuyển COMPLETED.
   * Gọi trong transaction hoàn tất truck visit. Trả về số lịch đã cập nhật.
   */
  async completeByTruckVisitInTx(tx: Prisma.TransactionClient, truckVisitId: string): Promise<number> {
    const result = await tx.truckAppointment.updateMany({
      where: {
        truckVisitId,
        direction: AppointmentDirection.IN,
        status: AppointmentStatus.CHECKED_IN,
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
    return result.count;
  }
```

- [ ] **Step 6: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/truck-appointments`
Expected: PASS (7 test mới và `truck-appointment.service.spec.ts` cũ).

- [ ] **Step 7: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: hai DTO, `truck-appointment-error-codes.constants.ts`, `truck-appointment.service.ts`, `truck-appointment-direction.spec.ts` (mới).

---

### Task 8: Truck visit – hoàn tất appointment IN

**Files:**
- Modify: `src/modules/truck-visits/services/truck-visit-transition.service.ts`
- Create: `src/modules/truck-visits/services/truck-visit-transition.service.spec.ts`
- Modify: `src/modules/truck-visits/truck-visits.module.ts`

- [ ] **Step 1: Viết test thất bại**

Tạo `src/modules/truck-visits/services/truck-visit-transition.service.spec.ts`:

```ts
import { ContainerVisitStatus, TruckVisitStatus } from '../../../generated/prisma/client';
import { TruckVisitTransitionService } from './truck-visit-transition.service';

describe('TruckVisitTransitionService – inbound appointment completion', () => {
  const appointments = { completeByTruckVisitInTx: jest.fn() };
  const statePolicy = { assertCanComplete: jest.fn() };

  const makeTx = (states: ContainerVisitStatus[]) => ({
    truckVisitContainer: {
      findMany: jest
        .fn()
        .mockResolvedValue(states.map((state) => ({ containerVisit: { state } }))),
    },
    truckVisit: {
      update: jest.fn().mockResolvedValue({ id: 'tv-1', status: TruckVisitStatus.COMPLETED }),
    },
  });

  let service: TruckVisitTransitionService;

  beforeEach(() => {
    appointments.completeByTruckVisitInTx.mockReset().mockResolvedValue(1);
    statePolicy.assertCanComplete.mockReset();
    service = new TruckVisitTransitionService(statePolicy as never, appointments as never);
  });

  it('completes the inbound appointment when every container is in yard', async () => {
    const tx = makeTx([ContainerVisitStatus.IN_YARD, ContainerVisitStatus.IN_YARD]);

    const result = await service.completeIfAllContainersGateIn(tx as never, 'tv-1', 'user-1');

    expect(result).toMatchObject({ id: 'tv-1', status: TruckVisitStatus.COMPLETED });
    expect(appointments.completeByTruckVisitInTx).toHaveBeenCalledWith(tx, 'tv-1');
  });

  it('keeps the appointment untouched while a container is still outside the yard', async () => {
    const tx = makeTx([ContainerVisitStatus.IN_YARD, ContainerVisitStatus.AUTHORIZED]);

    const result = await service.completeIfAllContainersGateIn(tx as never, 'tv-1', 'user-1');

    expect(result).toBeNull();
    expect(tx.truckVisit.update).not.toHaveBeenCalled();
    expect(appointments.completeByTruckVisitInTx).not.toHaveBeenCalled();
  });

  it('complete() also completes the inbound appointment', async () => {
    const tx = makeTx([]);
    jest.spyOn(service, 'lockTruckVisit').mockResolvedValue({ id: 'tv-1' } as never);

    await service.complete(tx as never, { truckVisitId: 'tv-1', icdId: 'site-1' });

    expect(statePolicy.assertCanComplete).toHaveBeenCalled();
    expect(appointments.completeByTruckVisitInTx).toHaveBeenCalledWith(tx, 'tv-1');
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/truck-visits/services/truck-visit-transition.service.spec.ts`
Expected: FAIL với `TS2554: Expected 1 arguments, but got 2`.

- [ ] **Step 3: Cài đặt**

Trong `truck-visit-transition.service.ts`:

1. Thêm import:

```ts
import { TruckAppointmentService } from '../../truck-appointments/services/truck-appointment.service';
```

2. Đổi constructor thành:

```ts
  constructor(
    private readonly statePolicy: TruckVisitStatePolicy,
    private readonly truckAppointmentService: TruckAppointmentService,
  ) {}
```

3. Trong `completeIfAllContainersGateIn`, thay khối `if (allInYard) { return tx.truckVisit.update({ ... }); }` bằng:

```ts
    if (allInYard) {
      const completed = await tx.truckVisit.update({
        where: { id: truckVisitId },
        data: {
          status: TruckVisitStatus.COMPLETED,
          completedAt: new Date(),
        },
      });
      await this.truckAppointmentService.completeByTruckVisitInTx(tx, truckVisitId);
      return completed;
    }
```

4. Trong `complete`, thay câu `return tx.truckVisit.update({ where: { id: params.truckVisitId }, data: { ... } });` ở cuối method bằng:

```ts
    const completed = await tx.truckVisit.update({
      where: { id: params.truckVisitId },
      data: {
        status: TruckVisitStatus.COMPLETED,
        completedAt: new Date(),
      },
    });
    await this.truckAppointmentService.completeByTruckVisitInTx(tx, params.truckVisitId);
    return completed;
```

- [ ] **Step 4: Wiring module**

Trong `truck-visits.module.ts`:
- Thêm `import { TruckAppointmentsModule } from '../truck-appointments/truck-appointments.module';`.
- Đổi `imports: [PrismaModule, ContainersModule, NotificationsModule]` thành `imports: [PrismaModule, ContainersModule, NotificationsModule, TruckAppointmentsModule]`.

`TruckAppointmentsModule` chỉ import `PrismaModule` và đã export `TruckAppointmentService`, nên không tạo vòng phụ thuộc. Kiểm tra bằng lệnh sau; kết quả phải rỗng:

```bash
grep -n "TruckVisitsModule" apps/api/src/modules/truck-appointments/truck-appointments.module.ts
```

- [ ] **Step 5: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/truck-visits`
Expected: PASS.

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi. Nếu một spec khác dựng `new TruckVisitTransitionService(...)` theo vị trí, typecheck sẽ chỉ ra; khi đó thêm `{ completeByTruckVisitInTx: jest.fn().mockResolvedValue(0) } as never` làm đối số thứ hai.
File đã đổi: `truck-visit-transition.service.ts`, `truck-visit-transition.service.spec.ts` (mới), `truck-visits.module.ts`.

---

### Task 9: Release Order – 409 `RELEASE_ORDER_IN_USE`

**Files:**
- Modify: `src/modules/release-orders/services/release-order.service.ts`
- Modify: `src/modules/release-orders/services/release-order.service.spec.ts`
- Modify: file chứa `RELEASE_ORDER_ERROR_CODES` (tìm bằng `grep -rn "RELEASE_ORDER_CANNOT_AUTHORIZE:" apps/api/src`)

- [ ] **Step 1: Viết test thất bại**

Trong `release-order.service.spec.ts`, thêm vào cuối `describe('cancel', ...)`, sau test `throws ConflictException when order already cancelled`:

```ts
    it('rejects cancelling an AUTHORIZED order whose container holds an active gate pass', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.AUTHORIZED };
      const txMock = {
        releaseOrder: { findFirst: jest.fn().mockResolvedValue(order), update: jest.fn() },
        releaseOrderItem: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ containerVisitId: 'visit-1', containerNumber: 'MSCU1234565' }]),
        },
        gatePass: { findFirst: jest.fn().mockResolvedValue({ id: 'gp-1', code: 'GP-0001' }) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      const error = await service.cancel(ORDER_ID, mockActor).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toEqual({
        code: 'RELEASE_ORDER_IN_USE',
        message: 'Lệnh xuất hàng đang gắn với Gate Pass còn hiệu lực.',
        details: { gatePassId: 'gp-1', gatePassCode: 'GP-0001' },
      });
      expect(txMock.releaseOrderItem.findMany).toHaveBeenCalledWith({
        where: { releaseOrderId: ORDER_ID, status: ReleaseOrderItemStatus.PENDING },
        select: { containerVisitId: true, containerNumber: true },
      });
      expect(txMock.gatePass.findFirst).toHaveBeenCalledWith({
        where: {
          status: GatePassStatus.ACTIVE,
          expiresAt: { gt: expect.any(Date) },
          containerVisit: {
            icdId: SITE_ID,
            OR: [
              { id: { in: ['visit-1'] } },
              { container: { containerNumber: { in: ['MSCU1234565'] } } },
            ],
          },
        },
        select: { id: true, code: true },
      });
      expect(txMock.releaseOrder.update).not.toHaveBeenCalled();
    });

    it('cancels an AUTHORIZED order when no active gate pass uses its containers', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.AUTHORIZED };
      const txMock = {
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.CANCELLED }),
        },
        releaseOrderItem: {
          findMany: jest.fn().mockResolvedValue([{ containerVisitId: null, containerNumber: 'MSCU1234565' }]),
        },
        gatePass: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      const result = await service.cancel(ORDER_ID, mockActor);

      expect(result).toMatchObject({ status: ReleaseOrderStatus.CANCELLED });
      expect(txMock.gatePass.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            containerVisit: {
              icdId: SITE_ID,
              OR: [{ container: { containerNumber: { in: ['MSCU1234565'] } } }],
            },
          }),
        }),
      );
    });

    it('skips the gate pass lookup when the AUTHORIZED order has no pending item', async () => {
      const order = { id: ORDER_ID, siteId: SITE_ID, status: ReleaseOrderStatus.AUTHORIZED };
      const txMock = {
        releaseOrder: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({ ...order, status: ReleaseOrderStatus.CANCELLED }),
        },
        releaseOrderItem: { findMany: jest.fn().mockResolvedValue([]) },
        gatePass: { findFirst: jest.fn() },
      };
      prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(txMock));

      await service.cancel(ORDER_ID, mockActor);

      expect(txMock.gatePass.findFirst).not.toHaveBeenCalled();
    });
```

Đổi câu import enum ở đầu spec thành:

```ts
import {
  GatePassStatus,
  Prisma,
  ReleaseOrderStatus,
  ReleaseOrderItemStatus,
} from '../../../generated/prisma/client';
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/release-orders/services/release-order.service.spec.ts`
Expected: FAIL ở test đầu: `expect(error).toBeInstanceOf(ConflictException)` nhận về object đã huỷ (vì `update` là mock trả `undefined`, `error` = `undefined`).

- [ ] **Step 3: Mã lỗi**

Trong object `RELEASE_ORDER_ERROR_CODES`, thêm sau `RELEASE_ORDER_CANNOT_AUTHORIZE: 'RELEASE_ORDER_CANNOT_AUTHORIZE',`:

```ts
  RELEASE_ORDER_IN_USE: 'RELEASE_ORDER_IN_USE',
```

- [ ] **Step 4: Cài đặt**

Trong `release-order.service.ts`:

1. Đổi câu import enum thành:

```ts
import {
  GatePassStatus,
  Prisma,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
} from '../../../generated/prisma/client';
```

2. Trong `cancel`, ngay sau khối `if (order.status === ReleaseOrderStatus.FULFILLED) { throw new BadRequestException({...}); }` và trước `const updated = await tx.releaseOrder.update({`, thêm:

```ts
      // Spec §9: không huỷ được RO đang gắn với Gate Pass còn hiệu lực
      if (order.status === ReleaseOrderStatus.AUTHORIZED) {
        await this.assertNotInUseByActiveGatePass(tx, id, actor.icdId);
      }
```

3. Thêm private method vào cuối class:

```ts
  private async assertNotInUseByActiveGatePass(
    tx: Prisma.TransactionClient,
    releaseOrderId: string,
    icdId: string,
  ): Promise<void> {
    const items = await tx.releaseOrderItem.findMany({
      where: { releaseOrderId, status: ReleaseOrderItemStatus.PENDING },
      select: { containerVisitId: true, containerNumber: true },
    });

    const visitIds = items
      .map((item) => item.containerVisitId)
      .filter((value): value is string => Boolean(value));
    const containerNumbers = items
      .map((item) => item.containerNumber)
      .filter((value): value is string => Boolean(value));

    const containerMatchers: Prisma.ContainerVisitWhereInput[] = [];
    if (visitIds.length > 0) {
      containerMatchers.push({ id: { in: visitIds } });
    }
    if (containerNumbers.length > 0) {
      containerMatchers.push({ container: { containerNumber: { in: containerNumbers } } });
    }
    if (containerMatchers.length === 0) {
      return;
    }

    const activePass = await tx.gatePass.findFirst({
      where: {
        status: GatePassStatus.ACTIVE,
        expiresAt: { gt: new Date() },
        containerVisit: { icdId, OR: containerMatchers },
      },
      select: { id: true, code: true },
    });

    if (activePass) {
      throw new ConflictException({
        code: RELEASE_ORDER_ERROR_CODES.RELEASE_ORDER_IN_USE,
        message: 'Lệnh xuất hàng đang gắn với Gate Pass còn hiệu lực.',
        details: { gatePassId: activePass.id, gatePassCode: activePass.code },
      });
    }
  }
```

- [ ] **Step 5: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/release-orders`
Expected: PASS (các test cũ và 3 test mới).

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `release-order.service.ts`, `release-order.service.spec.ts`, file hằng `RELEASE_ORDER_ERROR_CODES`.

---

### Task 10: `deriveWorkflowStage`

**Files:**
- Create: `src/modules/workflow/utils/workflow-stage.util.ts`
- Test: `src/modules/workflow/utils/workflow-stage.util.spec.ts`

Hàm thuần, cài đúng bảng ưu tiên spec §12 (điều kiện đầu tiên khớp thì thắng). Hàm không tự đánh giá chốt GATE_PASS. Bên gọi tính sẵn `gatePassCheckpointsPassed`.

- [ ] **Step 1: Viết test thất bại**

Tạo `src/modules/workflow/utils/workflow-stage.util.spec.ts`:

```ts
import { ContainerRepairStatus, ContainerVisitStatus } from '../../../generated/prisma/client';
import {
  WORKFLOW_STAGES,
  createEmptyStageCounts,
  deriveWorkflowStage,
  type WorkflowStage,
} from './workflow-stage.util';

describe('deriveWorkflowStage', () => {
  it.each<[string, ContainerVisitStatus, ContainerRepairStatus | null, boolean, WorkflowStage | null]>([
    ['EXITED wins over everything', ContainerVisitStatus.EXITED, ContainerRepairStatus.PENDING, false, 'EXITED'],
    ['CANCELLED has no stage', ContainerVisitStatus.CANCELLED, null, true, null],
    ['GATE_PASS_ISSUED is RELEASED', ContainerVisitStatus.GATE_PASS_ISSUED, ContainerRepairStatus.IN_PROGRESS, false, 'RELEASED'],
    ['PENDING awaits appointment', ContainerVisitStatus.PENDING, null, false, 'AWAITING_APPOINTMENT'],
    ['AUTHORIZED awaits appointment', ContainerVisitStatus.AUTHORIZED, null, true, 'AWAITING_APPOINTMENT'],
    ['IN_YARD with repair IN_PROGRESS', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.IN_PROGRESS, true, 'UNDER_REPAIR'],
    ['IN_YARD with repair PENDING', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.PENDING, true, 'DAMAGED'],
    ['IN_YARD, repair COMPLETED, checkpoints passed', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.COMPLETED, true, 'READY'],
    ['IN_YARD, no repair, checkpoints passed', ContainerVisitStatus.IN_YARD, null, true, 'READY'],
    ['IN_YARD, checkpoints not passed', ContainerVisitStatus.IN_YARD, null, false, 'IN_YARD'],
    ['IN_YARD, repair CANCELLED, checkpoints not passed', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.CANCELLED, false, 'IN_YARD'],
  ])('%s', (_label, state, repairStatus, gatePassCheckpointsPassed, expected) => {
    expect(deriveWorkflowStage({ state, repairStatus, gatePassCheckpointsPassed })).toBe(expected);
  });

  it('createEmptyStageCounts returns every stage at 0', () => {
    const counts = createEmptyStageCounts();

    expect(Object.keys(counts).sort()).toEqual([...WORKFLOW_STAGES].sort());
    expect(Object.values(counts).every((value) => value === 0)).toBe(true);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/utils/workflow-stage.util.spec.ts`
Expected: FAIL với `Cannot find module './workflow-stage.util'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/modules/workflow/utils/workflow-stage.util.ts`:

```ts
import { ContainerRepairStatus, ContainerVisitStatus } from '../../../generated/prisma/client';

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

export type WorkflowStageInput = {
  state: ContainerVisitStatus;
  repairStatus: ContainerRepairStatus | null;
  /** true when every GATE_PASS checkpoint is PASS, OVERRIDDEN or SKIPPED. */
  gatePassCheckpointsPassed: boolean;
};

/** Spec §12 precedence: the first matching row wins. */
export function deriveWorkflowStage(input: WorkflowStageInput): WorkflowStage | null {
  switch (input.state) {
    case ContainerVisitStatus.EXITED:
      return 'EXITED';
    case ContainerVisitStatus.CANCELLED:
      return null;
    case ContainerVisitStatus.GATE_PASS_ISSUED:
      return 'RELEASED';
    case ContainerVisitStatus.PENDING:
    case ContainerVisitStatus.AUTHORIZED:
      return 'AWAITING_APPOINTMENT';
    case ContainerVisitStatus.IN_YARD:
      if (input.repairStatus === ContainerRepairStatus.IN_PROGRESS) {
        return 'UNDER_REPAIR';
      }
      if (input.repairStatus === ContainerRepairStatus.PENDING) {
        return 'DAMAGED';
      }
      return input.gatePassCheckpointsPassed ? 'READY' : 'IN_YARD';
    default:
      return null;
  }
}

export function createEmptyStageCounts(): Record<WorkflowStage, number> {
  return Object.fromEntries(WORKFLOW_STAGES.map((stage) => [stage, 0])) as Record<WorkflowStage, number>;
}
```

- [ ] **Step 4: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/utils/workflow-stage.util.spec.ts`
Expected: PASS, 12 tests.

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.
File đã đổi: `workflow-stage.util.ts`, `workflow-stage.util.spec.ts`.

---

### Task 11: `WorkflowStageService`, `WorkflowController`, trường trong `GET /containers`

**Files:**
- Create: `src/modules/workflow/types/workflow-dto.types.ts`
- Create: `src/modules/workflow/services/workflow-stage.service.ts`
- Test: `src/modules/workflow/services/workflow-stage.service.spec.ts`
- Create: `src/modules/workflow/controllers/workflow.controller.ts`
- Modify: `src/modules/workflow/workflow.module.ts`
- Modify: `src/modules/containers/containers.module.ts`
- Modify: `src/modules/containers/containers.controller.ts`

**Thiết kế:**
- `annotateVisits` dùng tối đa **3 truy vấn** cho cả trang, cộng 1 lần đọc settings:
  1. trouble case OPEN/OVERRIDDEN của các lượt;
  2. dòng RO PENDING thuộc RO AUTHORIZED còn hạn;
  3. lịch OUT còn hiệu lực.
- Truy vấn 2 và 3 chỉ chạy khi có lượt IN_YARD không được miễn (`createdAt < enforcedSince` là được miễn).
- `annotateVisits` **không** gọi `CheckpointService.evaluate` từng lượt. Nó tính lại hai chốt RO và lịch OUT của GATE_PASS theo cùng luật với plan 01. Chốt sửa chữa không cần tính vì bảng §12 đã xử lý `repairStatus` PENDING/IN_PROGRESS trước dòng READY.
- `getVisitWorkflow`:
  - **Stage hiện tại** gọi `evaluate` thật.
  - **Stage đã qua** dùng kết quả dựng lại từ trouble case:
    - có case đã duyệt (`overriddenAt` khác null) thì `OVERRIDDEN`;
    - lượt được miễn hoặc setting tắt thì `SKIPPED`;
    - còn lại `PASS`.
  - **Stage tương lai** là `[]`. Lượt CANCELLED có cả ba là `[]`.
- `TroubleCaseDto` được map ngay trong service này, tên người lấy từ `user.name`, nên không phụ thuộc tên relation hay kiểu đầu vào của `TroubleCaseService.toDto` (plan 01).

- [ ] **Step 1: Tạo file type**

Tạo `src/modules/workflow/types/workflow-dto.types.ts`:

```ts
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
```

- [ ] **Step 2: Viết test thất bại**

Tạo `src/modules/workflow/services/workflow-stage.service.spec.ts`:

```ts
import { NotFoundException } from '@nestjs/common';

import {
  AppointmentDirection,
  AppointmentStatus,
  CheckpointStage,
  ContainerCategory,
  ContainerRepairStatus,
  ContainerVisitStatus,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { WorkflowVisitLike } from '../types/workflow-dto.types';
import { WorkflowStageService } from './workflow-stage.service';

const ICD_ID = 'icd-1';

const baseSettings = {
  requireAppointmentIn: true,
  requireAppointmentOut: true,
  requireRepair: true,
  requireReleaseOrder: true,
  autoWorkInstructions: true,
  appointmentGraceMinutes: 30,
  enforcedSince: null as Date | null,
};

function buildVisit(overrides: Partial<WorkflowVisitLike> = {}): WorkflowVisitLike {
  return {
    id: 'visit-1',
    state: ContainerVisitStatus.IN_YARD,
    repairStatus: null,
    category: ContainerCategory.IMPORT,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    container: { containerNumber: 'VSCU1049281' },
    ...overrides,
  };
}

function createPrismaMock() {
  return {
    troubleCase: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    releaseOrderItem: { findMany: jest.fn().mockResolvedValue([]) },
    truckAppointment: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
    containerVisit: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    workInstruction: { findMany: jest.fn().mockResolvedValue([]) },
    gatePass: { findFirst: jest.fn().mockResolvedValue(null) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  };
}

describe('WorkflowStageService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let settingsService: { get: jest.Mock };
  let checkpointService: { evaluate: jest.Mock };
  let service: WorkflowStageService;

  beforeEach(() => {
    prisma = createPrismaMock();
    settingsService = { get: jest.fn().mockResolvedValue({ ...baseSettings }) };
    checkpointService = { evaluate: jest.fn() };
    service = new WorkflowStageService(prisma as never, settingsService as never, checkpointService as never);
  });

  describe('annotateVisits', () => {
    it('returns an empty list without querying', async () => {
      await expect(service.annotateVisits(ICD_ID, [])).resolves.toEqual([]);
      expect(settingsService.get).not.toHaveBeenCalled();
      expect(prisma.troubleCase.findMany).not.toHaveBeenCalled();
    });

    it('marks READY when RO and OUT appointment exist and flags open trouble cases', async () => {
      prisma.troubleCase.findMany.mockResolvedValue([
        { containerVisitId: 'visit-2', status: TroubleCaseStatus.OPEN, stage: CheckpointStage.GATE_IN, checkpointCode: 'OPERATIONAL_HOLD' },
      ]);
      prisma.releaseOrderItem.findMany.mockResolvedValue([
        { releaseOrderId: 'ro-1', containerVisitId: 'visit-1', containerNumber: 'VSCU1049281' },
      ]);
      prisma.truckAppointment.findMany.mockResolvedValue([{ containerNumber: null, releaseOrderId: 'ro-1' }]);

      const result = await service.annotateVisits(ICD_ID, [
        buildVisit(),
        buildVisit({ id: 'visit-2', container: { containerNumber: 'TGHU0000002' } }),
      ]);

      expect(result.map((row) => [row.id, row.workflowStage, row.hasOpenTroubleCase])).toEqual([
        ['visit-1', 'READY', false],
        ['visit-2', 'IN_YARD', true],
      ]);
      expect(prisma.troubleCase.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.releaseOrderItem.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.truckAppointment.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.truckAppointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ siteId: ICD_ID, direction: AppointmentDirection.OUT }),
        }),
      );
    });

    it('treats an overridden OUTBOUND_APPOINTMENT_MISSING case as passed', async () => {
      prisma.troubleCase.findMany.mockResolvedValue([
        { containerVisitId: 'visit-1', status: TroubleCaseStatus.OVERRIDDEN, stage: CheckpointStage.GATE_PASS, checkpointCode: 'OUTBOUND_APPOINTMENT_MISSING' },
      ]);
      prisma.releaseOrderItem.findMany.mockResolvedValue([
        { releaseOrderId: 'ro-1', containerVisitId: 'visit-1', containerNumber: 'VSCU1049281' },
      ]);

      const [row] = await service.annotateVisits(ICD_ID, [buildVisit()]);

      expect(row?.workflowStage).toBe('READY');
      expect(row?.hasOpenTroubleCase).toBe(false);
    });

    it('does not require a release order for EXPORT visits', async () => {
      prisma.truckAppointment.findMany.mockResolvedValue([{ containerNumber: 'VSCU1049281', releaseOrderId: null }]);

      const [row] = await service.annotateVisits(ICD_ID, [buildVisit({ category: ContainerCategory.EXPORT })]);

      expect(row?.workflowStage).toBe('READY');
    });

    it('exempts visits created before enforcedSince without querying RO or appointments', async () => {
      settingsService.get.mockResolvedValue({ ...baseSettings, enforcedSince: new Date('2026-12-05T00:00:00.000Z') });

      const [row] = await service.annotateVisits(ICD_ID, [buildVisit()]);

      expect(row?.workflowStage).toBe('READY');
      expect(prisma.releaseOrderItem.findMany).not.toHaveBeenCalled();
      expect(prisma.truckAppointment.findMany).not.toHaveBeenCalled();
    });

    it('returns DAMAGED for a pending repair even when checkpoints pass', async () => {
      settingsService.get.mockResolvedValue({ ...baseSettings, requireReleaseOrder: false, requireAppointmentOut: false });

      const [row] = await service.annotateVisits(ICD_ID, [buildVisit({ repairStatus: ContainerRepairStatus.PENDING })]);

      expect(row?.workflowStage).toBe('DAMAGED');
    });
  });

  describe('getVisitWorkflow', () => {
    it('throws CONTAINER_VISIT_NOT_FOUND when the visit is missing', async () => {
      await expect(service.getVisitWorkflow(ICD_ID, 'missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('builds the full workflow DTO for an IN_YARD visit', async () => {
      prisma.containerVisit.findFirst.mockResolvedValue({ ...buildVisit(), truckVisitLinks: [{ truckVisitId: 'tv-1' }] });
      const fullCase = {
        id: 'tc-1',
        siteId: ICD_ID,
        containerVisitId: 'visit-1',
        truckVisitId: 'tv-1',
        stage: CheckpointStage.GATE_IN,
        checkpointCode: 'APPOINTMENT_MISSING',
        overridable: true,
        detailJson: null,
        status: TroubleCaseStatus.RESOLVED,
        openedAt: new Date('2026-12-09T01:00:00.000Z'),
        openedById: 'user-op',
        overriddenAt: new Date('2026-12-09T01:10:00.000Z'),
        overriddenById: 'user-mgr',
        overrideReason: 'Xe đến sớm, đã xác minh',
        resolvedAt: new Date('2026-12-09T01:15:00.000Z'),
        resolvedById: 'user-op',
      };
      prisma.troubleCase.findMany.mockImplementation((args: { select?: unknown }) =>
        Promise.resolve(args.select ? [] : [fullCase]),
      );
      prisma.user.findMany.mockResolvedValue([
        { id: 'user-op', name: 'Nguyễn Văn A' },
        { id: 'user-mgr', name: 'Trần Thị B' },
      ]);
      prisma.releaseOrderItem.findMany.mockImplementation((args: { select: { releaseOrder?: unknown } }) =>
        Promise.resolve(
          args.select.releaseOrder
            ? [
                {
                  status: ReleaseOrderItemStatus.PENDING,
                  releaseOrder: {
                    id: 'ro-1',
                    referenceNumber: 'RO-1',
                    status: ReleaseOrderStatus.AUTHORIZED,
                    validUntil: new Date('2026-12-16T00:00:00.000Z'),
                  },
                },
              ]
            : [{ releaseOrderId: 'ro-1', containerVisitId: 'visit-1', containerNumber: 'VSCU1049281' }],
        ),
      );
      prisma.truckAppointment.findMany.mockResolvedValue([{ containerNumber: 'VSCU1049281', releaseOrderId: 'ro-1' }]);
      const appointment = (id: string, direction: AppointmentDirection) => ({
        id,
        direction,
        status: AppointmentStatus.BOOKED,
        slotStart: new Date('2026-12-09T02:00:00.000Z'),
        slotEnd: new Date('2026-12-09T04:00:00.000Z'),
        plateNumber: '51C12345',
        containerNumber: 'VSCU1049281',
        releaseOrderId: direction === AppointmentDirection.OUT ? 'ro-1' : null,
      });
      prisma.truckAppointment.findFirst.mockImplementation((args: { where: { direction: AppointmentDirection } }) =>
        Promise.resolve(
          args.where.direction === AppointmentDirection.IN
            ? appointment('appt-in', AppointmentDirection.IN)
            : appointment('appt-out', AppointmentDirection.OUT),
        ),
      );
      const gatePassResults = ['REPAIR_PENDING', 'RELEASE_ORDER_MISSING', 'OUTBOUND_APPOINTMENT_MISSING'].map((code) => ({
        stage: CheckpointStage.GATE_PASS,
        code,
        status: 'PASS',
        message: 'Đạt',
        overridable: true,
      }));
      checkpointService.evaluate.mockResolvedValue({
        stage: CheckpointStage.GATE_PASS,
        results: gatePassResults,
        matchedAppointmentId: 'appt-out',
      });
      prisma.workInstruction.findMany.mockResolvedValue([
        { id: 'wi-1', wiType: 'MOVE', status: 'PENDING', createdAt: new Date('2026-12-09T02:00:00.000Z') },
      ]);

      const dto = await service.getVisitWorkflow(ICD_ID, 'visit-1');

      expect(dto.stage).toBe('READY');
      expect(dto.hasOpenTroubleCase).toBe(false);
      expect(dto.checkpoints.GATE_IN).toEqual([
        expect.objectContaining({ code: 'APPOINTMENT_MISSING', status: 'OVERRIDDEN', troubleCaseId: 'tc-1' }),
      ]);
      expect(dto.checkpoints.GATE_PASS).toEqual(gatePassResults);
      expect(dto.checkpoints.GATE_OUT).toEqual([]);
      expect(checkpointService.evaluate).toHaveBeenCalledWith(
        prisma,
        CheckpointStage.GATE_PASS,
        expect.objectContaining({ icdId: ICD_ID, containerVisitId: 'visit-1', truckVisitId: 'tv-1' }),
      );
      expect(dto.troubleCases).toEqual([
        expect.objectContaining({
          id: 'tc-1',
          status: TroubleCaseStatus.RESOLVED,
          openedAt: '2026-12-09T01:00:00.000Z',
          openedBy: { id: 'user-op', fullName: 'Nguyễn Văn A' },
          overriddenBy: { id: 'user-mgr', fullName: 'Trần Thị B' },
          resolvedAt: '2026-12-09T01:15:00.000Z',
        }),
      ]);
      expect(dto.openWorkInstructions).toEqual([
        { id: 'wi-1', wiType: 'MOVE', status: 'PENDING', createdAt: '2026-12-09T02:00:00.000Z' },
      ]);
      expect(dto.appointments.in?.id).toBe('appt-in');
      expect(dto.appointments.out).toEqual(
        expect.objectContaining({ id: 'appt-out', direction: AppointmentDirection.OUT, releaseOrderId: 'ro-1', slotStart: '2026-12-09T02:00:00.000Z' }),
      );
      expect(dto.releaseOrder).toEqual({
        id: 'ro-1',
        referenceNumber: 'RO-1',
        status: ReleaseOrderStatus.AUTHORIZED,
        validUntil: '2026-12-16T00:00:00.000Z',
      });
    });

    it('returns empty checkpoints and a null stage for a CANCELLED visit', async () => {
      prisma.containerVisit.findFirst.mockResolvedValue({
        ...buildVisit({ state: ContainerVisitStatus.CANCELLED }),
        truckVisitLinks: [],
      });

      const dto = await service.getVisitWorkflow(ICD_ID, 'visit-1');

      expect(dto.stage).toBeNull();
      expect(dto.checkpoints).toEqual({ GATE_IN: [], GATE_PASS: [], GATE_OUT: [] });
      expect(checkpointService.evaluate).not.toHaveBeenCalled();
    });
  });

  describe('getStageSummary', () => {
    it('combines grouped states with annotated IN_YARD visits', async () => {
      prisma.containerVisit.groupBy.mockResolvedValue([
        { state: ContainerVisitStatus.PENDING, _count: { _all: 2 } },
        { state: ContainerVisitStatus.GATE_PASS_ISSUED, _count: { _all: 1 } },
        { state: ContainerVisitStatus.EXITED, _count: { _all: 5 } },
      ]);
      prisma.containerVisit.findMany.mockResolvedValueOnce([
        buildVisit({ id: 'visit-a', repairStatus: ContainerRepairStatus.PENDING }),
        buildVisit({ id: 'visit-b', container: { containerNumber: 'TGHU0000002' } }),
      ]);
      prisma.troubleCase.count.mockResolvedValue(3);

      const summary = await service.getStageSummary(ICD_ID);

      expect(summary).toEqual({
        counts: {
          AWAITING_APPOINTMENT: 2,
          IN_YARD: 1,
          DAMAGED: 1,
          UNDER_REPAIR: 0,
          READY: 0,
          RELEASED: 1,
          EXITED: 5,
        },
        openTroubleCases: 3,
      });
      expect(prisma.containerVisit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { icdId: ICD_ID, state: ContainerVisitStatus.IN_YARD }, take: 500 }),
      );
      expect(prisma.troubleCase.count).toHaveBeenCalledWith({ where: { siteId: ICD_ID, status: TroubleCaseStatus.OPEN } });
    });
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/workflow-stage.service.spec.ts`
Expected: FAIL với `Cannot find module './workflow-stage.service'`.

- [ ] **Step 4: Cài đặt service**

Tạo `src/modules/workflow/services/workflow-stage.service.ts`:

```ts
import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../../database/prisma.service';
import {
  AppointmentDirection,
  AppointmentStatus,
  CheckpointStage,
  ContainerCategory,
  ContainerVisitStatus,
  GatePassStatus,
  Prisma,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
  TroubleCaseStatus,
  WorkInstructionStatus,
} from '../../../generated/prisma/client';
import { CONTAINER_ERROR_CODES } from '../../containers/constants/container-error-codes.constants';
import { CHECKPOINT_CODES, type CheckpointCode } from '../constants/checkpoint-codes.constants';
import type { CheckpointResult, WorkflowSettings } from '../types/checkpoint.types';
import type {
  AppointmentSummaryDto,
  StageSummaryDto,
  TroubleCaseDto,
  UserRefDto,
  VisitCheckpointsDto,
  VisitWorkflowDto,
  WorkflowAnnotation,
  WorkflowVisitLike,
} from '../types/workflow-dto.types';
import { createEmptyStageCounts, deriveWorkflowStage } from '../utils/workflow-stage.util';
import { CheckpointService } from './checkpoint.service';
import { WorkflowSettingsService } from './workflow-settings.service';

const SUMMARY_BATCH_SIZE = 500;

const OPEN_WI_STATUSES = [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS];

const ACTIVE_OUT_APPOINTMENT_STATUSES = [
  AppointmentStatus.BOOKED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
];

/** Categories that must have an AUTHORIZED release order before a gate pass. */
const RELEASE_ORDER_CATEGORIES: ReadonlySet<ContainerCategory> = new Set([
  ContainerCategory.IMPORT,
  ContainerCategory.STORAGE,
]);

const STAGE_CODES: Record<CheckpointStage, CheckpointCode[]> = {
  [CheckpointStage.GATE_IN]: [CHECKPOINT_CODES.APPOINTMENT_MISSING],
  [CheckpointStage.GATE_PASS]: [
    CHECKPOINT_CODES.REPAIR_PENDING,
    CHECKPOINT_CODES.RELEASE_ORDER_MISSING,
    CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING,
  ],
  [CheckpointStage.GATE_OUT]: [CHECKPOINT_CODES.APPOINTMENT_MISSING],
};

/** Which checkpoint stages are already behind a visit and which one is in front of it. */
const STAGE_PLAN: Partial<Record<ContainerVisitStatus, { past: CheckpointStage[]; current: CheckpointStage | null }>> = {
  [ContainerVisitStatus.PENDING]: { past: [], current: CheckpointStage.GATE_IN },
  [ContainerVisitStatus.AUTHORIZED]: { past: [], current: CheckpointStage.GATE_IN },
  [ContainerVisitStatus.IN_YARD]: { past: [CheckpointStage.GATE_IN], current: CheckpointStage.GATE_PASS },
  [ContainerVisitStatus.GATE_PASS_ISSUED]: {
    past: [CheckpointStage.GATE_IN, CheckpointStage.GATE_PASS],
    current: CheckpointStage.GATE_OUT,
  },
  [ContainerVisitStatus.EXITED]: {
    past: [CheckpointStage.GATE_IN, CheckpointStage.GATE_PASS, CheckpointStage.GATE_OUT],
    current: null,
  },
};

const VISIT_LIKE_SELECT = {
  id: true,
  state: true,
  repairStatus: true,
  category: true,
  createdAt: true,
  container: { select: { containerNumber: true } },
} satisfies Prisma.ContainerVisitSelect;

type TroubleCaseRow = {
  id: string;
  containerVisitId: string;
  truckVisitId: string | null;
  stage: CheckpointStage;
  checkpointCode: string;
  overridable: boolean;
  detailJson: unknown;
  status: TroubleCaseStatus;
  openedAt: Date;
  openedById: string;
  overriddenAt: Date | null;
  overriddenById: string | null;
  overrideReason: string | null;
  resolvedAt: Date | null;
};

type AppointmentRow = {
  id: string;
  direction: AppointmentDirection;
  status: AppointmentStatus;
  slotStart: Date;
  slotEnd: Date;
  plateNumber: string | null;
  containerNumber: string | null;
  releaseOrderId: string | null;
};

type ReleaseOrderMatch = { releaseOrderId: string; containerVisitId: string | null; containerNumber: string | null };

function isExempt(settings: WorkflowSettings, createdAt: Date): boolean {
  return settings.enforcedSince !== null && createdAt < settings.enforcedSince;
}

function isRuleEnabled(settings: WorkflowSettings, stage: CheckpointStage, code: CheckpointCode): boolean {
  switch (code) {
    case CHECKPOINT_CODES.REPAIR_PENDING:
      return settings.requireRepair;
    case CHECKPOINT_CODES.RELEASE_ORDER_MISSING:
      return settings.requireReleaseOrder;
    case CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING:
      return settings.requireAppointmentOut;
    default:
      return stage === CheckpointStage.GATE_IN ? settings.requireAppointmentIn : settings.requireAppointmentOut;
  }
}

function matchesVisit(item: ReleaseOrderMatch, visit: WorkflowVisitLike): boolean {
  if (item.containerVisitId) {
    return item.containerVisitId === visit.id;
  }
  return item.containerNumber === visit.container.containerNumber;
}

function buildPastResults(
  stage: CheckpointStage,
  troubleRows: TroubleCaseRow[],
  settings: WorkflowSettings,
  visitCreatedAt: Date,
): CheckpointResult[] {
  return STAGE_CODES[stage].map((code): CheckpointResult => {
    const overriddenCase = troubleRows.find(
      (row) =>
        row.stage === stage &&
        row.overriddenAt !== null &&
        (row.checkpointCode === code ||
          (code === CHECKPOINT_CODES.APPOINTMENT_MISSING &&
            row.checkpointCode === CHECKPOINT_CODES.APPOINTMENT_OUT_OF_WINDOW)),
    );

    if (overriddenCase) {
      return {
        stage,
        code: overriddenCase.checkpointCode as CheckpointCode,
        status: 'OVERRIDDEN',
        message: 'Quản lý đã duyệt vượt chốt.',
        overridable: true,
        troubleCaseId: overriddenCase.id,
      };
    }

    if (isExempt(settings, visitCreatedAt) || !isRuleEnabled(settings, stage, code)) {
      return { stage, code, status: 'SKIPPED', message: 'Chốt không áp dụng cho lượt container này.', overridable: true };
    }

    return { stage, code, status: 'PASS', message: 'Đã qua chốt.', overridable: true };
  });
}

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toUserRef(userId: string | null, names: Map<string, string>): UserRefDto | null {
  if (!userId) {
    return null;
  }
  return { id: userId, fullName: names.get(userId) ?? '' };
}

function toTroubleCaseDto(row: TroubleCaseRow, names: Map<string, string>): TroubleCaseDto {
  return {
    id: row.id,
    containerVisitId: row.containerVisitId,
    truckVisitId: row.truckVisitId,
    stage: row.stage,
    checkpointCode: row.checkpointCode,
    overridable: row.overridable,
    status: row.status,
    detailJson: row.detailJson ?? null,
    openedAt: row.openedAt.toISOString(),
    openedBy: toUserRef(row.openedById, names),
    overriddenAt: toIso(row.overriddenAt),
    overriddenBy: toUserRef(row.overriddenById, names),
    overrideReason: row.overrideReason,
    resolvedAt: toIso(row.resolvedAt),
  };
}

function toAppointmentSummary(appointment: AppointmentRow | null): AppointmentSummaryDto | null {
  if (!appointment) {
    return null;
  }
  return {
    id: appointment.id,
    direction: appointment.direction,
    status: appointment.status,
    slotStart: appointment.slotStart.toISOString(),
    slotEnd: appointment.slotEnd.toISOString(),
    plateNumber: appointment.plateNumber,
    containerNumber: appointment.containerNumber,
    releaseOrderId: appointment.releaseOrderId,
  };
}

@Injectable()
export class WorkflowStageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowSettingsService: WorkflowSettingsService,
    private readonly checkpointService: CheckpointService,
  ) {}

  async annotateVisits<T extends WorkflowVisitLike>(icdId: string, visits: T[]): Promise<Array<T & WorkflowAnnotation>> {
    if (visits.length === 0) {
      return [];
    }
    const settings = await this.workflowSettingsService.get(this.prisma, icdId);
    return this.annotate(icdId, visits, settings, new Date());
  }

  async getVisitWorkflow(icdId: string, visitId: string): Promise<VisitWorkflowDto> {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: visitId, icdId },
      select: { ...VISIT_LIKE_SELECT, truckVisitLinks: { select: { truckVisitId: true } } },
    });

    if (!visit) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy lượt container.',
      });
    }

    const settings = await this.workflowSettingsService.get(this.prisma, icdId);
    const [annotated] = await this.annotate(icdId, [visit], settings, new Date());
    const containerNumber = visit.container.containerNumber;

    const troubleRows: TroubleCaseRow[] = await this.prisma.troubleCase.findMany({
      where: { siteId: icdId, containerVisitId: visit.id },
      orderBy: { openedAt: 'desc' },
    });
    const userNames = await this.loadUserNames(troubleRows);
    const checkpoints = await this.buildCheckpoints(icdId, visit, troubleRows, settings);

    const openWorkInstructions = await this.prisma.workInstruction.findMany({
      where: { containerVisitId: visit.id, status: { in: OPEN_WI_STATUSES } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, wiType: true, status: true, createdAt: true },
    });

    const releaseOrder = await this.findReleaseOrder(icdId, visit.id, containerNumber);

    const truckVisitIds = visit.truckVisitLinks.map((link) => link.truckVisitId);
    const inMatchers: Prisma.TruckAppointmentWhereInput[] = [{ containerNumber }];
    if (truckVisitIds.length > 0) {
      inMatchers.unshift({ truckVisitId: { in: truckVisitIds } });
    }
    const inAppointment = await this.prisma.truckAppointment.findFirst({
      where: {
        siteId: icdId,
        direction: AppointmentDirection.IN,
        status: { not: AppointmentStatus.CANCELLED },
        OR: inMatchers,
      },
      orderBy: { slotStart: 'desc' },
    });

    const outMatchers: Prisma.TruckAppointmentWhereInput[] = [{ containerNumber }];
    if (releaseOrder) {
      outMatchers.push({ releaseOrderId: releaseOrder.id });
    }
    const outAppointment = await this.prisma.truckAppointment.findFirst({
      where: {
        siteId: icdId,
        direction: AppointmentDirection.OUT,
        status: { not: AppointmentStatus.CANCELLED },
        OR: outMatchers,
      },
      orderBy: { slotStart: 'desc' },
    });

    return {
      visitId: visit.id,
      stage: annotated?.workflowStage ?? null,
      hasOpenTroubleCase: annotated?.hasOpenTroubleCase ?? false,
      checkpoints,
      troubleCases: troubleRows.map((row) => toTroubleCaseDto(row, userNames)),
      openWorkInstructions: openWorkInstructions.map((instruction) => ({
        id: instruction.id,
        wiType: instruction.wiType,
        status: instruction.status,
        createdAt: instruction.createdAt.toISOString(),
      })),
      appointments: {
        in: toAppointmentSummary(inAppointment),
        out: toAppointmentSummary(outAppointment),
      },
      releaseOrder: releaseOrder
        ? {
            id: releaseOrder.id,
            referenceNumber: releaseOrder.referenceNumber,
            status: releaseOrder.status,
            validUntil: toIso(releaseOrder.validUntil),
          }
        : null,
    };
  }

  async getStageSummary(icdId: string): Promise<StageSummaryDto> {
    const counts = createEmptyStageCounts();

    const grouped = await this.prisma.containerVisit.groupBy({
      by: ['state'],
      where: { icdId, state: { notIn: [ContainerVisitStatus.IN_YARD, ContainerVisitStatus.CANCELLED] } },
      _count: { _all: true },
    });
    for (const row of grouped) {
      const stage = deriveWorkflowStage({ state: row.state, repairStatus: null, gatePassCheckpointsPassed: false });
      if (stage) {
        counts[stage] += row._count._all;
      }
    }

    const settings = await this.workflowSettingsService.get(this.prisma, icdId);
    const now = new Date();
    let cursor: string | undefined;

    for (;;) {
      const batch = await this.prisma.containerVisit.findMany({
        where: { icdId, state: ContainerVisitStatus.IN_YARD },
        select: VISIT_LIKE_SELECT,
        orderBy: { id: 'asc' },
        take: SUMMARY_BATCH_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) {
        break;
      }

      const annotated = await this.annotate(icdId, batch, settings, now);
      for (const visit of annotated) {
        if (visit.workflowStage) {
          counts[visit.workflowStage] += 1;
        }
      }

      if (batch.length < SUMMARY_BATCH_SIZE) {
        break;
      }
      cursor = batch[batch.length - 1]?.id;
    }

    const openTroubleCases = await this.prisma.troubleCase.count({
      where: { siteId: icdId, status: TroubleCaseStatus.OPEN },
    });

    return { counts, openTroubleCases };
  }

  private async annotate<T extends WorkflowVisitLike>(
    icdId: string,
    visits: T[],
    settings: WorkflowSettings,
    now: Date,
  ): Promise<Array<T & WorkflowAnnotation>> {
    const cases = await this.prisma.troubleCase.findMany({
      where: {
        siteId: icdId,
        containerVisitId: { in: visits.map((visit) => visit.id) },
        status: { in: [TroubleCaseStatus.OPEN, TroubleCaseStatus.OVERRIDDEN] },
      },
      select: { containerVisitId: true, status: true, stage: true, checkpointCode: true },
    });

    const openVisitIds = new Set(
      cases.filter((row) => row.status === TroubleCaseStatus.OPEN).map((row) => row.containerVisitId),
    );
    const overriddenKeys = new Set(
      cases
        .filter((row) => row.status === TroubleCaseStatus.OVERRIDDEN && row.stage === CheckpointStage.GATE_PASS)
        .map((row) => `${row.containerVisitId}:${row.checkpointCode}`),
    );

    const readyVisitIds = await this.findGatePassReadyVisitIds(
      icdId,
      visits.filter((visit) => visit.state === ContainerVisitStatus.IN_YARD),
      settings,
      overriddenKeys,
      now,
    );

    return visits.map((visit) => ({
      ...visit,
      workflowStage: deriveWorkflowStage({
        state: visit.state,
        repairStatus: visit.repairStatus,
        gatePassCheckpointsPassed: readyVisitIds.has(visit.id),
      }),
      hasOpenTroubleCase: openVisitIds.has(visit.id),
    }));
  }

  /**
   * Mirrors the RELEASE_ORDER_MISSING and OUTBOUND_APPOINTMENT_MISSING rules of CheckpointService
   * with two batched queries. REPAIR_PENDING is handled by deriveWorkflowStage precedence.
   */
  private async findGatePassReadyVisitIds(
    icdId: string,
    visits: WorkflowVisitLike[],
    settings: WorkflowSettings,
    overriddenKeys: Set<string>,
    now: Date,
  ): Promise<Set<string>> {
    const ready = new Set<string>();
    const candidates: WorkflowVisitLike[] = [];
    for (const visit of visits) {
      if (isExempt(settings, visit.createdAt)) {
        ready.add(visit.id);
      } else {
        candidates.push(visit);
      }
    }
    if (candidates.length === 0) {
      return ready;
    }

    const needsReleaseOrder = (visit: WorkflowVisitLike) =>
      settings.requireReleaseOrder &&
      RELEASE_ORDER_CATEGORIES.has(visit.category) &&
      !overriddenKeys.has(`${visit.id}:${CHECKPOINT_CODES.RELEASE_ORDER_MISSING}`);
    const needsAppointment = (visit: WorkflowVisitLike) =>
      settings.requireAppointmentOut &&
      !overriddenKeys.has(`${visit.id}:${CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING}`);

    if (!candidates.some((visit) => needsReleaseOrder(visit) || needsAppointment(visit))) {
      candidates.forEach((visit) => ready.add(visit.id));
      return ready;
    }

    const visitIds = candidates.map((visit) => visit.id);
    const containerNumbers = [...new Set(candidates.map((visit) => visit.container.containerNumber))];

    const releaseOrderItems: ReleaseOrderMatch[] = await this.prisma.releaseOrderItem.findMany({
      where: {
        status: ReleaseOrderItemStatus.PENDING,
        releaseOrder: {
          siteId: icdId,
          status: ReleaseOrderStatus.AUTHORIZED,
          OR: [{ validUntil: null }, { validUntil: { gte: now } }],
        },
        OR: [{ containerVisitId: { in: visitIds } }, { containerNumber: { in: containerNumbers } }],
      },
      select: { releaseOrderId: true, containerVisitId: true, containerNumber: true },
    });

    const releaseOrderIds = [...new Set(releaseOrderItems.map((item) => item.releaseOrderId))];
    const appointmentMatchers: Prisma.TruckAppointmentWhereInput[] = [{ containerNumber: { in: containerNumbers } }];
    if (releaseOrderIds.length > 0) {
      appointmentMatchers.push({ releaseOrderId: { in: releaseOrderIds } });
    }
    const graceStart = new Date(now.getTime() - settings.appointmentGraceMinutes * 60_000);
    const appointments = settings.requireAppointmentOut
      ? await this.prisma.truckAppointment.findMany({
          where: {
            siteId: icdId,
            direction: AppointmentDirection.OUT,
            status: { in: ACTIVE_OUT_APPOINTMENT_STATUSES },
            slotEnd: { gte: graceStart },
            OR: appointmentMatchers,
          },
          select: { containerNumber: true, releaseOrderId: true },
        })
      : [];

    for (const visit of candidates) {
      const visitReleaseOrderIds = releaseOrderItems
        .filter((item) => matchesVisit(item, visit))
        .map((item) => item.releaseOrderId);
      const releaseOrderOk = !needsReleaseOrder(visit) || visitReleaseOrderIds.length > 0;
      const appointmentOk =
        !needsAppointment(visit) ||
        appointments.some(
          (appointment) =>
            appointment.containerNumber === visit.container.containerNumber ||
            (appointment.releaseOrderId !== null && visitReleaseOrderIds.includes(appointment.releaseOrderId)),
        );
      if (releaseOrderOk && appointmentOk) {
        ready.add(visit.id);
      }
    }

    return ready;
  }

  private async buildCheckpoints(
    icdId: string,
    visit: { id: string; state: ContainerVisitStatus; createdAt: Date; truckVisitLinks: { truckVisitId: string }[] },
    troubleRows: TroubleCaseRow[],
    settings: WorkflowSettings,
  ): Promise<VisitCheckpointsDto> {
    const checkpoints: VisitCheckpointsDto = {
      [CheckpointStage.GATE_IN]: [],
      [CheckpointStage.GATE_PASS]: [],
      [CheckpointStage.GATE_OUT]: [],
    };
    const plan = STAGE_PLAN[visit.state];
    if (!plan) {
      return checkpoints;
    }

    for (const stage of plan.past) {
      checkpoints[stage] = buildPastResults(stage, troubleRows, settings, visit.createdAt);
    }

    if (plan.current) {
      const truckVisitId = visit.truckVisitLinks[visit.truckVisitLinks.length - 1]?.truckVisitId;
      const gatePass =
        plan.current === CheckpointStage.GATE_OUT
          ? await this.prisma.gatePass.findFirst({
              where: { containerVisit: { id: visit.id }, status: GatePassStatus.ACTIVE },
              orderBy: { issuedAt: 'desc' },
              select: { id: true },
            })
          : null;
      const evaluation = await this.checkpointService.evaluate(this.prisma, plan.current, {
        icdId,
        containerVisitId: visit.id,
        now: new Date(),
        ...(truckVisitId ? { truckVisitId } : {}),
        ...(gatePass ? { gatePassId: gatePass.id } : {}),
      });
      checkpoints[plan.current] = evaluation.results;
    }

    return checkpoints;
  }

  private async loadUserNames(rows: TroubleCaseRow[]): Promise<Map<string, string>> {
    const ids = [
      ...new Set(
        rows.flatMap((row) => [row.openedById, row.overriddenById]).filter((id): id is string => Boolean(id)),
      ),
    ];
    if (ids.length === 0) {
      return new Map();
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(users.map((user) => [user.id, user.name]));
  }

  private async findReleaseOrder(icdId: string, visitId: string, containerNumber: string) {
    const items = await this.prisma.releaseOrderItem.findMany({
      where: {
        status: { not: ReleaseOrderItemStatus.CANCELLED },
        releaseOrder: { siteId: icdId, status: { not: ReleaseOrderStatus.CANCELLED } },
        OR: [{ containerVisitId: visitId }, { containerVisitId: null, containerNumber }],
      },
      select: {
        status: true,
        releaseOrder: { select: { id: true, referenceNumber: true, status: true, validUntil: true } },
      },
      orderBy: { releaseOrder: { createdAt: 'desc' } },
    });

    const preferred =
      items.find(
        (item) =>
          item.status === ReleaseOrderItemStatus.PENDING && item.releaseOrder.status === ReleaseOrderStatus.AUTHORIZED,
      ) ?? items[0];
    return preferred?.releaseOrder ?? null;
  }
}
```

Lưu ý:
- Nếu `typecheck` báo `CheckpointService.evaluate` trả kiểu khác `Promise<CheckpointEvaluation>`, đừng đổi service này. Hãy sửa chữ ký của plan 01 cho khớp index §3.3.
- Nếu `user.name` không tồn tại, thay bằng trường tên hiển thị của model `User` và sửa mock `user.findMany` trong spec cho khớp.

- [ ] **Step 5: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/workflow-stage.service.spec.ts`
Expected: PASS, 10 tests.

- [ ] **Step 6: Tạo controller**

Tạo `src/modules/workflow/controllers/workflow.controller.ts`:

```ts
import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';

import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { WorkflowStageService } from '../services/workflow-stage.service';

@Controller()
export class WorkflowController {
  constructor(private readonly workflowStageService: WorkflowStageService) {}

  @Get('containers/:visitId/workflow')
  @Permissions(PERMISSION_CODES.CONTAINER_READ)
  getVisitWorkflow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('visitId', ParseUUIDPipe) visitId: string,
  ) {
    return this.workflowStageService.getVisitWorkflow(user.icdId, visitId);
  }

  @Get('workflow/stage-summary')
  @Permissions(PERMISSION_CODES.CONTAINER_READ)
  getStageSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.workflowStageService.getStageSummary(user.icdId);
  }
}
```

`ResponseInterceptor` tự bọc kết quả thành `{ data }`.

- [ ] **Step 7: Nối module**

1. `src/modules/workflow/workflow.module.ts`:
   - thêm `import { WorkflowController } from './controllers/workflow.controller';` và `import { WorkflowStageService } from './services/workflow-stage.service';`;
   - thêm `WorkflowStageService` vào mảng `providers` và mảng `exports`;
   - thêm `WorkflowController` vào mảng `controllers`. Nếu module chưa có `controllers`, tạo `controllers: [WorkflowController]`;
   - nếu mảng `imports` đang có `ContainersModule`, đổi phần tử đó thành `forwardRef(() => ContainersModule)` và thêm `forwardRef` vào import từ `@nestjs/common`.
2. `src/modules/containers/containers.module.ts`:
   - đổi `import { Module } from '@nestjs/common';` thành `import { Module, forwardRef } from '@nestjs/common';`;
   - thêm `import { WorkflowModule } from '../workflow/workflow.module';`;
   - đổi `imports: [PrismaModule],` thành `imports: [PrismaModule, forwardRef(() => WorkflowModule)],`.
3. `src/modules/containers/containers.controller.ts`:
   - trong khối import `@nestjs/common`, thêm `Inject` và `forwardRef`;
   - thêm `import { WorkflowStageService } from '../workflow/services/workflow-stage.service';`;
   - thay constructor:

```ts
  constructor(
    private readonly containersService: ContainersService,
    @Inject(forwardRef(() => WorkflowStageService))
    private readonly workflowStageService: WorkflowStageService,
  ) {}
```

   - trong method `findAll` (gắn `@Get()` và `@Permissions(PERMISSION_CODES.CONTAINER_READ)`), thay `return this.containersService.findAll(user.icdId, query);` bằng:

```ts
    const result = await this.containersService.findAll(user.icdId, query);
    return {
      ...result,
      data: await this.workflowStageService.annotateVisits(user.icdId, result.data),
    };
```

Nếu typecheck báo phần tử `result.data` thiếu trường của `WorkflowVisitLike`, kiểm tra truy vấn `findMany` trong `ContainersService.findAll`. Nếu truy vấn dùng `select`, thêm `repairStatus: true`, `category: true`, `createdAt: true`, `state: true` và `container: { select: { containerNumber: true } }` vào đó (nếu `container` đã có thì giữ nguyên `container`). Nếu dùng `include`, mọi trường scalar đã có sẵn.

- [ ] **Step 8: Chạy test và typecheck**

Run: `pnpm --filter @icd/api test -- src/modules/workflow src/modules/containers`
Expected: PASS.

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi. Nếu Nest báo lỗi phụ thuộc vòng khi chạy e2e (Task 15–16), kiểm tra lại cả hai phía `forwardRef` ở Step 7.

- [ ] **Step 9: Checkpoint**

File đã đổi: `workflow-dto.types.ts`, `workflow-stage.service.ts`, `workflow-stage.service.spec.ts`, `workflow.controller.ts`, `workflow.module.ts`, `containers.module.ts`, `containers.controller.ts`.

---

### Task 12: Work queue – `TROUBLE_CASE`

**Files:**
- Modify: `src/modules/work-queue/work-queue.constants.ts`
- Modify: `src/modules/work-queue/work-queue.service.ts`
- Test: `src/modules/work-queue/work-queue.service.spec.ts`

Mỗi trouble case OPEN và `overridable = true` của ICD thành một task cho MANAGER/ADMIN. Case không duyệt vượt được (`OPERATIONAL_HOLD`) không đưa vào queue, vì quản lý không xử lý được ở đây. SLA cố định 30 phút tính từ `openedAt`, không đọc `icdSetting`.

- [ ] **Step 1: Viết test thất bại**

Thêm vào cuối `src/modules/work-queue/work-queue.service.spec.ts`:

```ts
describe('WorkQueueService trouble case projections', () => {
  const now = new Date();

  function setup(permissionCodes: string[]) {
    const troubleCase = {
      id: 'case-1',
      siteId: 'icd-1',
      containerVisitId: 'visit-1',
      truckVisitId: 'truck-1',
      stage: 'GATE_IN',
      checkpointCode: 'APPOINTMENT_MISSING',
      overridable: true,
      status: 'OPEN',
      openedAt: new Date(now.getTime() - 40 * 60_000),
      containerVisit: { id: 'visit-1', container: { containerNumber: 'VSCU1049281' } },
    };
    const prisma = {
      icdSetting: { findUnique: jest.fn().mockResolvedValue(null) },
      troubleCase: { findMany: jest.fn().mockResolvedValue([troubleCase]) },
    };
    const service = new WorkQueueService(
      prisma as unknown as PrismaService,
      new WorkQueueUrgencyService(),
    );
    const actor = {
      icdId: 'icd-1',
      roleCodes: ['MANAGER'],
      permissionCodes,
    } as AuthenticatedUser;
    return { prisma, service, actor };
  }

  it('lists open overridable trouble cases for managers', async () => {
    const { prisma, service, actor } = setup(['trouble_gate.override']);

    const queue = await service.getWorkQueue(actor, {
      type: 'TROUBLE_CASE',
      page: 1,
      pageSize: 20,
      sortOrder: 'desc',
    });

    expect(queue.data).toEqual([
      expect.objectContaining({
        id: 'trouble_case_case-1',
        type: 'TROUBLE_CASE',
        title: 'Duyệt sự cố APPOINTMENT_MISSING: VSCU1049281',
        entityType: 'TROUBLE_CASE',
        entityId: 'case-1',
        containerNo: 'VSCU1049281',
        urgency: 'OVERDUE',
        assignedRoles: ['MANAGER', 'ADMIN'],
        metadata: expect.objectContaining({
          containerVisitId: 'visit-1',
          stage: 'GATE_IN',
          checkpointCode: 'APPOINTMENT_MISSING',
        }),
      }),
    ]);
    expect(prisma.troubleCase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { siteId: 'icd-1', status: 'OPEN', overridable: true },
        include: { containerVisit: { include: { container: true } } },
      }),
    );
  });

  it('hides trouble cases from actors without the override permission', async () => {
    const { prisma, service, actor } = setup(['gate_in.create']);

    const queue = await service.getWorkQueue(actor, {
      type: 'TROUBLE_CASE',
      page: 1,
      pageSize: 20,
      sortOrder: 'desc',
    });

    expect(queue.data).toEqual([]);
    expect(prisma.troubleCase.findMany).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận thất bại**

Run: `pnpm --filter @icd/api test -- src/modules/work-queue/work-queue.service.spec.ts`
Expected: FAIL. Test đầu nhận `queue.data` rỗng (hoặc ts-jest báo `'TROUBLE_CASE'` không thuộc `WorkQueueTaskType`).

- [ ] **Step 3: Sửa hằng số**

Trong `src/modules/work-queue/work-queue.constants.ts`:

1. Trong `WORK_QUEUE_TASK_TYPES`, thêm sau `GATE_OUT: 'GATE_OUT',`:

```ts
  TROUBLE_CASE: 'TROUBLE_CASE',
```

2. Trong `WORK_QUEUE_SLA_DEFAULTS`, thêm sau `GATE_OUT_DUE_SOON_MINUTES: 120,`:

```ts
  TROUBLE_CASE_SLA_MINUTES: 30,
```

3. Trong `WORK_QUEUE_RESPONSIBILITIES`, thêm sau `GATE_OUT: ['GATE_STAFF'],`:

```ts
  TROUBLE_CASE: ['MANAGER', 'ADMIN'],
```

`QueryWorkQueueDto` dùng `@IsEnum(WORK_QUEUE_TASK_TYPES)` nên tự nhận giá trị mới.

- [ ] **Step 4: Thêm nguồn task**

Trong `src/modules/work-queue/work-queue.service.ts`:

1. Ngay sau khối `// 5. GATE_OUT tasks` (khối `if` kết thúc bằng `sources.push(this.buildGateOutTasks(actor.icdId, now));` và `}`), thêm:

```ts
    // 6. TROUBLE_CASE tasks
    if (
      (!query.type || query.type === WORK_QUEUE_TASK_TYPES.TROUBLE_CASE) &&
      permissions.has(PERMISSION_CODES.TROUBLE_GATE_OVERRIDE)
    ) {
      sources.push(this.buildTroubleCaseTasks(actor.icdId, now));
    }
```

2. Thêm method mới ngay sau method `buildGateOutTasks`:

```ts
  private async *buildTroubleCaseTasks(icdId: string, now: Date): AsyncGenerator<WorkQueueItem> {
    const openCases = scanById((page) =>
      this.prisma.troubleCase.findMany({
        ...page,
        where: { siteId: icdId, status: 'OPEN', overridable: true },
        include: { containerVisit: { include: { container: true } } },
      }),
    );

    for await (const troubleCase of openCases) {
      const urgencyResult = this.urgencyService.calculateUrgency(
        troubleCase.openedAt,
        WORK_QUEUE_SLA_DEFAULTS.TROUBLE_CASE_SLA_MINUTES,
        WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
        now,
      );
      const containerNo = troubleCase.containerVisit.container.containerNumber;

      yield {
        id: `trouble_case_${troubleCase.id}`,
        type: WORK_QUEUE_TASK_TYPES.TROUBLE_CASE,
        title: `Duyệt sự cố ${troubleCase.checkpointCode}: ${containerNo}`,
        description: `Container ${containerNo} bị chặn tại chốt ${troubleCase.stage}, cần quản lý duyệt vượt hoặc xử lý nguyên nhân.`,
        entityType: 'TROUBLE_CASE',
        entityId: troubleCase.id,
        containerNo,
        urgency: urgencyResult.urgency,
        dueAt: urgencyResult.dueAt,
        minutesRemaining: urgencyResult.minutesRemaining,
        metadata: {
          containerVisitId: troubleCase.containerVisitId,
          truckVisitId: troubleCase.truckVisitId,
          stage: troubleCase.stage,
          checkpointCode: troubleCase.checkpointCode,
        },
        createdAt: troubleCase.openedAt,
      };
    }
  }
```

Relation `TroubleCase.containerVisit` do plan 01 khai báo. Nếu plan 01 đặt tên khác, sửa `include` ở đây và trong test cho khớp.

- [ ] **Step 5: Chạy test, xác nhận đạt**

Run: `pnpm --filter @icd/api test -- src/modules/work-queue`
Expected: PASS (test cũ và 2 test mới).

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi. Nếu web (`apps/web`) có `Record<WorkQueueTaskType, …>` riêng thì plan 04 xử lý. Plan này không sửa web.
File đã đổi: `work-queue.constants.ts`, `work-queue.service.ts`, `work-queue.service.spec.ts`.

---

### Task 13: Seed demo

**Files:**
- Modify: `prisma/seed/seed.ts`

Seed một ca "sẵn sàng xuất" cho container `VSCU1049281` (lượt IN_YARD có sẵn trong `seedVietnameseContainers`). Gồm: RO AUTHORIZED có một dòng PENDING, lịch IN đã COMPLETED, lịch OUT BOOKED trong 72 giờ tới. Hàm chạy lại được: tìm theo `referenceNumber` và theo marker trong `notes`, rồi cập nhật thời gian.

- [ ] **Step 1: Thêm enum vào import**

Trong khối `import { … } from '../../src/generated/prisma/client';` có `TariffStatus`, thêm bốn tên sau vào danh sách:

```ts
  AppointmentDirection,
  AppointmentStatus,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
```

- [ ] **Step 2: Thêm hàm seed**

Thêm ngay trước `async function main(): Promise<void> {`:

```ts
async function seedWorkflowDemo(icdId: string, adminId: string): Promise<void> {
  const containerNumber = 'VSCU1049281';
  const plateNumber = '51C12345';
  const hour = 60 * 60 * 1000;
  const now = Date.now();

  const visit = await prisma.containerVisit.findFirst({
    where: { icdId, state: ContainerVisitStatus.IN_YARD, container: { containerNumber } },
    select: { id: true, consigneeId: true },
    orderBy: { createdAt: 'desc' },
  });
  if (!visit) {
    console.warn(`Workflow demo skipped: no IN_YARD visit for ${containerNumber}.`);
    return;
  }

  let consigneeId = visit.consigneeId;
  if (!consigneeId) {
    const consignee = await prisma.consignee.findFirst({
      where: { taxCode: '0101234567' },
      select: { id: true },
    });
    if (!consignee) {
      console.warn('Workflow demo skipped: consignee 0101234567 not found.');
      return;
    }
    consigneeId = consignee.id;
    await prisma.containerVisit.update({ where: { id: visit.id }, data: { consigneeId } });
  }

  const referenceNumber = `RO-DEMO-${containerNumber}`;
  const validUntil = new Date(now + 7 * 24 * hour);
  const existingReleaseOrder = await prisma.releaseOrder.findFirst({
    where: { siteId: icdId, referenceNumber },
    select: { id: true },
  });
  const releaseOrder = existingReleaseOrder
    ? await prisma.releaseOrder.update({
        where: { id: existingReleaseOrder.id },
        data: { status: ReleaseOrderStatus.AUTHORIZED, validUntil },
        select: { id: true },
      })
    : await prisma.releaseOrder.create({
        data: {
          siteId: icdId,
          consigneeId,
          status: ReleaseOrderStatus.AUTHORIZED,
          referenceNumber,
          validUntil,
          notes: 'Seed demo luồng ContPark',
          authorizedAt: new Date(now),
          authorizedById: adminId,
          items: {
            create: [{ containerNumber, containerVisitId: visit.id, status: ReleaseOrderItemStatus.PENDING }],
          },
        },
        select: { id: true },
      });

  const inMarker = 'SEED-WORKFLOW-IN';
  const existingIn = await prisma.truckAppointment.findFirst({
    where: { siteId: icdId, notes: inMarker },
    select: { id: true },
  });
  if (!existingIn) {
    await prisma.truckAppointment.create({
      data: {
        siteId: icdId,
        direction: AppointmentDirection.IN,
        status: AppointmentStatus.COMPLETED,
        slotStart: new Date(now - 48 * hour),
        slotEnd: new Date(now - 46 * hour),
        plateNumber,
        containerNumber,
        notes: inMarker,
        createdById: adminId,
      },
    });
  }

  const outMarker = 'SEED-WORKFLOW-OUT';
  const outWindow = {
    status: AppointmentStatus.BOOKED,
    slotStart: new Date(now),
    slotEnd: new Date(now + 72 * hour),
    releaseOrderId: releaseOrder.id,
  };
  const existingOut = await prisma.truckAppointment.findFirst({
    where: { siteId: icdId, notes: outMarker },
    select: { id: true },
  });
  if (existingOut) {
    await prisma.truckAppointment.update({ where: { id: existingOut.id }, data: outWindow });
  } else {
    await prisma.truckAppointment.create({
      data: {
        siteId: icdId,
        direction: AppointmentDirection.OUT,
        plateNumber,
        containerNumber,
        notes: outMarker,
        createdById: adminId,
        ...outWindow,
      },
    });
  }
}
```

- [ ] **Step 3: Gọi trong `main`**

Ngay sau hai dòng:

```ts
  await seedVietnameseContainers(site.id, admin.id);
  console.log('Seeded Vietnamese Container inventory & visits.');
```

thêm:

```ts
  await seedWorkflowDemo(site.id, admin.id);
  console.log('Seeded ContPark workflow demo (RO + IN/OUT appointments).');
```

- [ ] **Step 4: Kiểm tra**

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi. Nếu typecheck không phủ `prisma/seed`, chạy thêm `pnpm --filter @icd/api exec tsc --noEmit -p tsconfig.json` và xác nhận không có lỗi ở `prisma/seed/seed.ts`.

Chạy seed trên DB dev (không reset, chỉ upsert): `pnpm --filter @icd/api prisma:seed`
Expected: log có dòng `Seeded ContPark workflow demo (RO + IN/OUT appointments).`. Chạy lại lần hai vẫn thành công và không tạo thêm RO hay lịch hẹn trùng.

- [ ] **Step 5: Checkpoint**

File đã đổi: `prisma/seed/seed.ts`.

---

### Task 14: Fixture e2e – lịch hẹn IN, Release Order, lịch hẹn OUT

Sau plan 01, gate-in cần lịch hẹn IN khớp, còn gate pass của IMPORT/STORAGE cần RO `AUTHORIZED` và lịch hẹn OUT. `test/helpers/core-lifecycle-fixture.ts` đang được 5 spec dùng: `core-lifecycle-failures`, `edi`, `notifications`, `partner-handover` và `reports`. Fixture chưa tạo các bản ghi này nên các spec đó sẽ gãy ở bước gate-in. Task này bổ sung chúng vào fixture, đồng thời thêm option để spec ở Task 16 dựng được các đường lỗi.

**Files:**
- Modify: `test/helpers/core-lifecycle-fixture.ts`

- [ ] **Step 1: Xác nhận test đang đỏ**

Run: `pnpm --filter @icd/api test:e2e -- core-lifecycle-failures`
Expected: FAIL. Lỗi xuất hiện ở bước `Gate-in container failed: HTTP 409` với `"code": "CHECKPOINT_FAILED"` và failure `APPOINTMENT_MISSING`, vì plan 01 đã bật chốt. Nếu spec này không đi tới gate-in thì chạy `pnpm --filter @icd/api test:e2e -- partner-handover` để thấy lỗi tương tự.

- [ ] **Step 2: Mở rộng kiểu `CoreScenario` và thêm `CoreScenarioOptions`**

Trong `export type CoreScenario = { ... }`, thêm ngay sau dòng `qrToken?: string;`:

```ts
  containerNumber: string;
  vehiclePlate: string;
  inboundAppointmentId?: string;
  releaseOrderId?: string;
  outboundAppointmentId?: string;
```

Ngay sau dấu `};` đóng type `CoreScenario`, thêm:

```ts

export type CoreScenarioOptions = {
  /** Không tạo lịch hẹn IN, để kiểm tra chốt GATE_IN `APPOINTMENT_MISSING`. */
  skipInboundAppointment?: boolean;
  /** Không tạo Release Order. Lịch hẹn OUT khi đó chỉ khớp theo số container (dùng cho EXPORT). */
  skipReleaseOrder?: boolean;
};
```

- [ ] **Step 3: Thêm tham số `options` và hằng `vehiclePlate`**

Đổi chữ ký hàm:

```ts
export async function createCoreScenario(
  app: INestApplication,
  accessToken: string,
  targetStage: CoreStage,
  options: CoreScenarioOptions = {},
): Promise<CoreScenario> {
```

Ngay sau dòng `const containerNumber = \`${prefix10}${Iso6346Validator.calculateCheckDigit(prefix10)}\`;`, thêm:

```ts
  const vehiclePlate = `29E2E${shortSuffix}`;
```

Giá trị này trùng với chuỗi `29E2E${shortSuffix}` mà bước 8 (truck visit) và bước 24 (gate pass) đang dùng. Giữ nguyên hai chỗ đó.

Trong object `const scenario: CoreScenario = { ... }`, thêm sau dòng `shippingLineId: shippingLine.id,`:

```ts
    containerNumber,
    vehiclePlate,
```

- [ ] **Step 4: Bước 7b – lịch hẹn IN**

Tìm khối mở đầu bước 8:

```ts
  //
  // 8. TRUCK VISIT + ARRIVE
  //
```

Chèn ngay trước khối đó, tức là sau `if (targetStage === 'AUTHORIZED') { return scenario; }`:

```ts
  //
  // 7b. INBOUND TRUCK APPOINTMENT (ContPark: gate-in requires a matching IN appointment)
  //
  if (!options.skipInboundAppointment) {
    const inboundResponse = await auth(
      request(app.getHttpServer()).post('/api/truck-appointments'),
    ).send({
      direction: 'IN',
      slotStart: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      slotEnd: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      transporterId: transporter.id,
      plateNumber: vehiclePlate,
      containerNumber,
      notes: `E2E inbound ${suffix}`,
    });
    expectSuccess(inboundResponse, 'Create inbound truck appointment');
    scenario.inboundAppointmentId = unwrap<EntityWithId>(inboundResponse.body).id;
  }

```

- [ ] **Step 5: Bước 10b – Release Order và lịch hẹn OUT**

Tìm đoạn:

```ts
  if (targetStage === 'GATE_IN') {
    return scenario;
  }
```

Chèn ngay sau đoạn đó, trước khối `// 11. YARD BLOCK & SLOT ASSIGNMENT`:

```ts

  //
  // 10b. RELEASE ORDER + OUTBOUND TRUCK APPOINTMENT (ContPark: gate pass requires both)
  //
  if (!options.skipReleaseOrder) {
    const releaseOrderResponse = await auth(
      request(app.getHttpServer()).post('/api/release-orders'),
    ).send({
      consigneeId: consignee.id,
      referenceNumber: `RO-E2E-${suffix}`,
      validUntil: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      items: [{ containerNumber, containerVisitId: containerVisit.id }],
    });
    expectSuccess(releaseOrderResponse, 'Create release order');
    const releaseOrder = unwrap<EntityWithId>(releaseOrderResponse.body);

    const authorizeReleaseResponse = await auth(
      request(app.getHttpServer()).put(`/api/release-orders/${releaseOrder.id}/authorize`),
    ).send({});
    expectSuccess(authorizeReleaseResponse, 'Authorize release order');
    scenario.releaseOrderId = releaseOrder.id;
  }

  // No transporterId: the existing per-transporter slot-conflict check would reject an
  // OUT slot overlapping the IN slot of the same transporter (TRUCK_APPOINTMENT_SLOT_CONFLICT).
  const outboundResponse = await auth(
    request(app.getHttpServer()).post('/api/truck-appointments'),
  ).send({
    direction: 'OUT',
    slotStart: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    slotEnd: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
    plateNumber: vehiclePlate,
    containerNumber,
    ...(scenario.releaseOrderId ? { releaseOrderId: scenario.releaseOrderId } : {}),
    notes: `E2E outbound ${suffix}`,
  });
  expectSuccess(outboundResponse, 'Create outbound truck appointment');
  scenario.outboundAppointmentId = unwrap<EntityWithId>(outboundResponse.body).id;
```

Các tên `consignee`, `containerVisit`, `transporter`, `suffix`, `containerNumber`, `unwrap`, `expectSuccess`, `auth` và `EntityWithId` đều đã có trong fixture. Route và DTO đã đối chiếu với mã hiện tại:
- `POST /release-orders` nhận `CreateReleaseOrderDto { consigneeId, referenceNumber?, validUntil?, notes?, items?: { containerNumber?, containerVisitId? }[] }`.
- `PUT /release-orders/:id/authorize` không nhận body.
- `POST /truck-appointments` nhận `slotStart`, `slotEnd`, `transporterId?`, `plateNumber?`, `containerNumber?`, `notes?`, cùng `direction` và `releaseOrderId?` mà Task 7 thêm vào.

- [ ] **Step 6: Chạy lại toàn bộ spec đang dùng fixture**

Run: `pnpm --filter @icd/api test:e2e -- core-lifecycle-failures edi notifications partner-handover reports`
Expected: PASS cả 5 file. Nếu `reports.e2e-spec.ts` có assertion đếm số lịch hẹn hoặc số RO theo site, hãy đổi assertion đó thành so sánh trước và sau (đọc số đếm trước khi gọi `createCoreScenario`), không so với hằng số. Fixture mới tạo thêm 2 lịch hẹn và 1 RO cho mỗi scenario đi qua bước `GATE_IN`.

- [ ] **Step 7: Checkpoint**

File đã đổi: `test/helpers/core-lifecycle-fixture.ts`.

---

### Task 15: E2E `core-lifecycle` – chạy hết luồng ContPark

Spec §15.3 yêu cầu luồng sau: hẹn IN → gate-in hỏng → báo giá → WO → RO → hẹn OUT → gate pass → gate-out. Sau đó kiểm tra EIR, WI, RO `FULFILLED` và appointment `COMPLETED`. Spec này tự dựng luồng inline, không dùng fixture, nên phải sửa trực tiếp.

**Files:**
- Modify: `test/core-lifecycle.e2e-spec.ts`

- [ ] **Step 1: Xác nhận test đang đỏ**

Run: `pnpm --filter @icd/api test:e2e -- core-lifecycle.e2e-spec`
Expected: FAIL ở `Gate-in container failed: HTTP 409` (`CHECKPOINT_FAILED`, `APPOINTMENT_MISSING`).

- [ ] **Step 2: Bước 7b – lịch hẹn IN**

Tìm khối:

```ts
      //
      // 8. TRUCK VISIT
      //
```

Chèn ngay trước khối đó:

```ts
      //
      // 7b. INBOUND TRUCK APPOINTMENT
      //
      const inboundAppointmentResponse = await auth(
        request(app.getHttpServer()).post('/api/truck-appointments'),
      ).send({
        direction: 'IN',
        slotStart: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        slotEnd: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        transporterId: transporter.id,
        plateNumber: `29E2E${shortSuffix}`,
        containerNumber,
        notes: `E2E core inbound ${suffix}`,
      });
      expectSuccess(inboundAppointmentResponse, 'Create inbound truck appointment');
      const inboundAppointment = unwrap<EntityWithId>(inboundAppointmentResponse.body);

```

- [ ] **Step 3: Gate-in hỏng nặng và kiểm tra tự động hoá**

Thay đoạn:

```ts
        conditionCode: 'GOOD',
        conditionNotes: 'E2E gate-in condition',
      });
      expectSuccess(gateInResponse, 'Gate-in container');
```

bằng:

```ts
        conditionCode: 'MAJOR_DAMAGE',
        conditionNotes: 'E2E hư hỏng nặng: thủng mái',
      });
      expectSuccess(gateInResponse, 'Gate-in container');

      //
      // 10a. GATE-IN AUTOMATION: DRAFT ESTIMATE, WI MOVE + SURVEY, IN APPOINTMENT COMPLETED
      //
      const draftEstimate = await prisma.repairEstimate.findFirst({
        where: { containerVisitId: containerVisit.id, status: 'DRAFT' },
      });
      expect(draftEstimate).not.toBeNull();

      const openAfterGateIn = await prisma.workInstruction.findMany({
        where: {
          containerVisitId: containerVisit.id,
          status: { in: ['PENDING', 'IN_PROGRESS'] },
        },
        select: { wiType: true },
      });
      expect(openAfterGateIn.map((wi) => wi.wiType).sort()).toEqual(['MOVE', 'SURVEY']);

      const inboundAfterGateIn = await prisma.truckAppointment.findUnique({
        where: { id: inboundAppointment.id },
      });
      expect(inboundAfterGateIn?.status).toBe('COMPLETED');
```

Lịch hẹn IN chuyển `COMPLETED` theo chuỗi sau:
1. Gate-in (plan 01) đặt lịch về `CHECKED_IN`.
2. `completeIfAllContainersGateIn` hoàn tất truck visit, vì xe chỉ chở một container.
3. Task 8 chuyển lịch sang `COMPLETED`.

- [ ] **Step 4: Gán bãi đóng WI MOVE vào**

Ngay sau dòng `expectSuccess(assignResponse, 'Assign yard slot');`, thêm:

```ts

      const moveInAfterAssign = await prisma.workInstruction.findFirst({
        where: { containerVisitId: containerVisit.id, wiType: 'MOVE' },
        orderBy: { createdAt: 'desc' },
      });
      expect(moveInAfterAssign?.status).toBe('COMPLETED');
```

- [ ] **Step 5: Bước 16b/16c – sửa chữa, Release Order, lịch hẹn OUT, workflow READY**

Tìm khối:

```ts
      //
      // 17. BILLING PREVIEW
      //
```

Chèn ngay trước khối đó:

```ts
      //
      // 16b. REPAIR: ESTIMATE (reuses the DRAFT) → SUBMIT → APPROVE → WORK ORDER START/COMPLETE
      //
      const estimateResponse = await auth(
        request(app.getHttpServer()).post('/api/repair-estimates'),
      ).send({
        containerVisitId: containerVisit.id,
        currency: 'VND',
        items: [
          {
            face: 'ROOF',
            quantity: 1,
            unitCost: 1500000,
            notes: 'Vá thủng mái',
          },
        ],
      });
      expectSuccess(estimateResponse, 'Create repair estimate');
      const estimate = unwrap<EntityWithId>(estimateResponse.body);
      expect(estimate.id).toBe(draftEstimate?.id);

      const submitEstimateResponse = await auth(
        request(app.getHttpServer()).put(`/api/repair-estimates/${estimate.id}/submit`),
      ).send({});
      expectSuccess(submitEstimateResponse, 'Submit repair estimate');

      const surveyAfterSubmit = await prisma.workInstruction.findFirst({
        where: { containerVisitId: containerVisit.id, wiType: 'SURVEY' },
      });
      expect(surveyAfterSubmit?.status).toBe('COMPLETED');

      const approveEstimateResponse = await auth(
        request(app.getHttpServer()).put(`/api/repair-estimates/${estimate.id}/approve`),
      ).send({});
      expectSuccess(approveEstimateResponse, 'Approve repair estimate');

      const repairWiAfterApprove = await prisma.workInstruction.findFirst({
        where: { containerVisitId: containerVisit.id, wiType: 'REPAIR' },
      });
      expect(repairWiAfterApprove?.status).toBe('PENDING');

      const workOrder = await prisma.repairWorkOrder.findFirst({
        where: { estimateId: estimate.id },
      });
      if (!workOrder) {
        throw new Error('Approving the estimate did not create a repair work order.');
      }

      const startWorkOrderResponse = await auth(
        request(app.getHttpServer()).put(`/api/repair-work-orders/${workOrder.id}/start`),
      ).send({});
      expectSuccess(startWorkOrderResponse, 'Start repair work order');

      const completeWorkOrderResponse = await auth(
        request(app.getHttpServer()).put(`/api/repair-work-orders/${workOrder.id}/complete`),
      ).send({ technicianNotes: 'E2E đã vá mái' });
      expectSuccess(completeWorkOrderResponse, 'Complete repair work order');

      const repairWiAfterComplete = await prisma.workInstruction.findFirst({
        where: { containerVisitId: containerVisit.id, wiType: 'REPAIR' },
      });
      expect(repairWiAfterComplete?.status).toBe('COMPLETED');

      const visitAfterRepair = await prisma.containerVisit.findUnique({
        where: { id: containerVisit.id },
        select: { repairStatus: true },
      });
      expect(visitAfterRepair?.repairStatus).toBe('COMPLETED');

      //
      // 16c. RELEASE ORDER + OUTBOUND TRUCK APPOINTMENT
      //
      const releaseOrderResponse = await auth(
        request(app.getHttpServer()).post('/api/release-orders'),
      ).send({
        consigneeId: consignee.id,
        referenceNumber: `RO-E2E-${suffix}`,
        validUntil: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        items: [{ containerNumber, containerVisitId: containerVisit.id }],
      });
      expectSuccess(releaseOrderResponse, 'Create release order');
      const releaseOrder = unwrap<EntityWithId>(releaseOrderResponse.body);

      const authorizeReleaseResponse = await auth(
        request(app.getHttpServer()).put(`/api/release-orders/${releaseOrder.id}/authorize`),
      ).send({});
      expectSuccess(authorizeReleaseResponse, 'Authorize release order');

      // No transporterId: avoids the per-transporter slot conflict with the IN appointment.
      const outboundAppointmentResponse = await auth(
        request(app.getHttpServer()).post('/api/truck-appointments'),
      ).send({
        direction: 'OUT',
        slotStart: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        slotEnd: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        plateNumber: `29E2E${shortSuffix}`,
        containerNumber,
        releaseOrderId: releaseOrder.id,
        notes: `E2E core outbound ${suffix}`,
      });
      expectSuccess(outboundAppointmentResponse, 'Create outbound truck appointment');
      const outboundAppointment = unwrap<EntityWithId>(outboundAppointmentResponse.body);

      const workflowResponse = await auth(
        request(app.getHttpServer()).get(`/api/containers/${containerVisit.id}/workflow`),
      );
      expectSuccess(workflowResponse, 'Get visit workflow');
      const workflow = unwrap<{
        stage: string | null;
        checkpoints: Record<'GATE_IN' | 'GATE_PASS' | 'GATE_OUT', { code: string; status: string }[]>;
        releaseOrder: { id: string } | null;
        appointments: {
          in: { id: string; status: string } | null;
          out: { id: string; status: string } | null;
        };
      }>(workflowResponse.body);
      expect(workflow.stage).toBe('READY');
      expect(workflow.checkpoints.GATE_PASS.some((result) => result.status === 'FAIL')).toBe(false);
      expect(workflow.releaseOrder?.id).toBe(releaseOrder.id);
      expect(workflow.appointments.in?.id).toBe(inboundAppointment.id);
      expect(workflow.appointments.in?.status).toBe('COMPLETED');
      expect(workflow.appointments.out?.id).toBe(outboundAppointment.id);

```

Các giá trị `face: 'ROOF'` (enum `DamageFace`), `unitCost`, `quantity`, `notes` khớp `CreateRepairEstimateItemDto`. `technicianNotes` khớp `CompleteWorkOrderDto`.

- [ ] **Step 6: Gate pass mở WI MOVE ra**

Ngay sau dòng `expect(gatePass.qrToken.length).toBeGreaterThanOrEqual(20);`, thêm:

```ts

      const moveOutAfterGatePass = await prisma.workInstruction.findFirst({
        where: {
          containerVisitId: containerVisit.id,
          wiType: 'MOVE',
          status: { in: ['PENDING', 'IN_PROGRESS'] },
        },
      });
      expect(moveOutAfterGatePass).not.toBeNull();
```

- [ ] **Step 7: Bất biến cuối luồng**

Ngay sau dòng `expect(exitedEvent).not.toBeNull();` (dòng cuối của bước 28), thêm:

```ts

      //
      // 29. CONTPARK WORKFLOW INVARIANTS
      //
      const openInstructionCount = await prisma.workInstruction.count({
        where: {
          containerVisitId: containerVisit.id,
          status: { in: ['PENDING', 'IN_PROGRESS'] },
        },
      });
      expect(openInstructionCount).toBe(0);

      const persistedReleaseOrder = await prisma.releaseOrder.findUnique({
        where: { id: releaseOrder.id },
      });
      expect(persistedReleaseOrder?.status).toBe('FULFILLED');

      const persistedAppointments = await prisma.truckAppointment.findMany({
        where: { id: { in: [inboundAppointment.id, outboundAppointment.id] } },
        select: { status: true },
      });
      expect(persistedAppointments.map((appointment) => appointment.status)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);

      const gateOutEir = await prisma.eirRecord.findFirst({
        where: { containerVisitId: containerVisit.id, eirType: 'GATE_OUT' },
      });
      expect(gateOutEir).not.toBeNull();

      const openTroubleCaseCount = await prisma.troubleCase.count({
        where: { containerVisitId: containerVisit.id, status: 'OPEN' },
      });
      expect(openTroubleCaseCount).toBe(0);
```

Sau đó đổi timeout của test ở cuối file, từ:

```ts
    120_000,
  );
});
```

thành:

```ts
    180_000,
  );
});
```

- [ ] **Step 8: Chạy lại**

Run: `pnpm --filter @icd/api test:e2e -- core-lifecycle.e2e-spec`
Expected: PASS (1 test).

Nếu bước `Issue gate pass` trả 409 `CHECKPOINT_FAILED`, đọc `details.failures`:
- `REPAIR_PENDING`: WO chưa đặt `repairStatus=COMPLETED`. Kiểm tra lại Task 2.
- `RELEASE_ORDER_MISSING`: item RO chưa ở trạng thái `PENDING`, hoặc RO chưa `AUTHORIZED`.
- `OUTBOUND_APPOINTMENT_MISSING`: `slotEnd + grace` < now.

Nếu `Confirm gate-out` trả 409, so biển số chuẩn hoá của lịch OUT với `GatePass.vehiclePlate`. Hai giá trị phải trùng nhau, cùng là `29E2E${shortSuffix}`.

- [ ] **Step 9: Checkpoint**

File đã đổi: `test/core-lifecycle.e2e-spec.ts`.

---

### Task 16: E2E `contpark-workflow` – các đường lỗi

Spec §15.3 liệt kê các đường lỗi cần phủ:
- Thiếu hẹn → 409 → case OPEN.
- OPERATOR override → 403. MANAGER override → thử lại thành công → `RESOLVED`.
- Hold không overridable.
- EXPORT không cần RO.
- Visit được miễn theo `WORKFLOW_ENFORCED_SINCE`.

Spec này phủ thêm các phần của plan 02: endpoint workflow, stage-summary, trường mới trong list, `RELEASE_ORDER_IN_USE` và validate lịch hẹn.

Có hai quyết định thiết kế cho test:
- **Hold:** `OperationalHoldService` chỉ cho đặt hold khi visit đang `IN_YARD` hoặc `GATE_PASS_ISSUED`. Vì vậy test tạo hold ACTIVE trực tiếp bằng Prisma trên visit `ARRIVED`. Đây chính là tình huống khối A-8 của gate-in xử lý.
- **Visit được miễn:** test lùi `createdAt` của visit về năm 2020 thay vì sửa setting `WORKFLOW_ENFORCED_SINCE` dùng chung. Cách này không ảnh hưởng spec e2e khác chạy song song, và không phụ thuộc cache setting của plan 01.

**Files:**
- Create: `test/contpark-workflow.e2e-spec.ts`

- [ ] **Step 1: Viết spec**

Tạo `test/contpark-workflow.e2e-spec.ts`:

```ts
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { config } from 'dotenv';
import request, { Response } from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { assertE2EDatabase } from './helpers/assert-e2e-database';
import { CoreScenario, createCoreScenario } from './helpers/core-lifecycle-fixture';
import { disableE2ENotificationTriggers } from './helpers/disable-e2e-notification-triggers';
import { stopE2ECronJobs } from './helpers/stop-e2e-cron-jobs';

config({ path: path.resolve(__dirname, '../../../.env') });

type AuthResult = {
  accessToken: string;
};

type CheckpointFailure = {
  code: string;
  message: string;
  overridable: boolean;
  troubleCaseId: string | null;
};

type ErrorBody = {
  error: {
    code: string;
    message: string;
    details?: {
      stage?: 'GATE_IN' | 'GATE_PASS' | 'GATE_OUT';
      failures?: CheckpointFailure[];
      gatePassId?: string;
    };
  };
};

type CheckpointResultBody = { code: string; status: string };

type VisitWorkflowBody = {
  visitId: string;
  stage: string | null;
  hasOpenTroubleCase: boolean;
  checkpoints: Record<'GATE_IN' | 'GATE_PASS' | 'GATE_OUT', CheckpointResultBody[]>;
  troubleCases: { id: string; status: string }[];
  openWorkInstructions: { id: string; wiType: string }[];
  appointments: { in: { id: string } | null; out: { id: string } | null };
  releaseOrder: { id: string } | null;
};

// Index §3 `WorkflowStage` (7 values); keep in sync with WORKFLOW_STAGES in utils/workflow-stage.util.ts.
const WORKFLOW_STAGE_KEYS = [
  'AWAITING_APPOINTMENT',
  'IN_YARD',
  'DAMAGED',
  'UNDER_REPAIR',
  'READY',
  'RELEASED',
  'EXITED',
];

const OVERRIDE_REASON = 'Tài xế quên đặt lịch, đã xác minh với hãng tàu';

function unwrap<T>(body: unknown): T {
  if (typeof body === 'object' && body !== null && 'data' in body) {
    return (body as { data: T }).data;
  }

  return body as T;
}

function expectSuccess(response: Response, step: string): void {
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `${step} failed: HTTP ${response.status}\n${JSON.stringify(response.body, null, 2)}`,
    );
  }
}

describe('ContPark workflow E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let managerToken: string;
  let operatorToken: string;

  const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL ?? 'admin@icd.local';
  const adminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? 'Admin@ICD2026!StrongPass';
  const suffix = `${Date.now()}`.slice(-10);
  const userPassword = `E2e-Workflow-${suffix}!Aa1`;

  const withToken = (req: request.Test, token: string): request.Test =>
    req.set('Authorization', `Bearer ${token}`);

  async function login(email: string, password: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);

    const { accessToken } = unwrap<AuthResult>(response.body);
    expect(accessToken).toEqual(expect.any(String));
    return accessToken;
  }

  async function createUserAndLogin(roleCode: 'MANAGER' | 'OPERATOR'): Promise<string> {
    const email = `e2e-workflow-${roleCode.toLowerCase()}-${suffix}@example.test`;
    const response = await withToken(
      request(app.getHttpServer()).post('/api/admin/users'),
      adminToken,
    ).send({
      name: `E2E Workflow ${roleCode} ${suffix}`,
      email,
      password: userPassword,
      roleCodes: [roleCode],
    });
    expectSuccess(response, `Create ${roleCode} user`);

    return login(email, userPassword);
  }

  function gateIn(scenario: CoreScenario): request.Test {
    return withToken(
      request(app.getHttpServer()).post(`/api/containers/${scenario.containerVisitId}/gate-in`),
      adminToken,
    ).send({
      truckVisitId: scenario.truckVisitId,
      // The fixture seals the visit with `SEAL${shortSuffix}`; shortSuffix = containerNumber[4..10).
      actualSeal: `SEAL${scenario.containerNumber.slice(4, 10)}`,
      actualWeight: 12000,
      conditionCode: 'SOUND',
      conditionNotes: 'E2E workflow gate-in',
    });
  }

  function overrideCase(troubleCaseId: string, token: string): request.Test {
    return withToken(
      request(app.getHttpServer()).post(`/api/trouble-cases/${troubleCaseId}/override`),
      token,
    ).send({ reason: OVERRIDE_REASON });
  }

  function getWorkflow(visitId: string): request.Test {
    return withToken(
      request(app.getHttpServer()).get(`/api/containers/${visitId}/workflow`),
      adminToken,
    );
  }

  beforeAll(async () => {
    if (!adminEmail || !adminPassword) {
      throw new Error('Missing E2E bootstrap admin credentials.');
    }

    const moduleFixture: TestingModule = await disableE2ENotificationTriggers(
      Test.createTestingModule({
        imports: [AppModule],
      }),
    ).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    stopE2ECronJobs(app);

    prisma = app.get(PrismaService);
    await assertE2EDatabase(prisma);

    adminToken = await login(adminEmail, adminPassword);
    managerToken = await createUserAndLogin('MANAGER');
    operatorToken = await createUserAndLogin('OPERATOR');
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  it(
    'blocks gate-in without an IN appointment, rejects an OPERATOR override and accepts a MANAGER override once',
    async () => {
      const scenario = await createCoreScenario(app, adminToken, 'ARRIVED', {
        skipInboundAppointment: true,
      });

      const blocked = await gateIn(scenario);
      expect(blocked.status).toBe(409);
      const blockedError = (blocked.body as ErrorBody).error;
      expect(blockedError.code).toBe('CHECKPOINT_FAILED');
      expect(blockedError.details?.stage).toBe('GATE_IN');

      const failure = blockedError.details?.failures?.find(
        (item) => item.code === 'APPOINTMENT_MISSING',
      );
      expect(failure).toMatchObject({ overridable: true, troubleCaseId: expect.any(String) });
      const troubleCaseId = failure?.troubleCaseId;
      if (!troubleCaseId) {
        throw new Error('CHECKPOINT_FAILED response did not carry a troubleCaseId.');
      }

      const openCase = await prisma.troubleCase.findUnique({ where: { id: troubleCaseId } });
      expect(openCase).toMatchObject({
        containerVisitId: scenario.containerVisitId,
        stage: 'GATE_IN',
        checkpointCode: 'APPOINTMENT_MISSING',
        status: 'OPEN',
        overridable: true,
      });

      const workflowWhileBlocked = unwrap<VisitWorkflowBody>(
        (await getWorkflow(scenario.containerVisitId).expect(200)).body,
      );
      expect(workflowWhileBlocked.hasOpenTroubleCase).toBe(true);
      expect(workflowWhileBlocked.troubleCases).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: troubleCaseId, status: 'OPEN' })]),
      );

      const operatorOverride = await overrideCase(troubleCaseId, operatorToken);
      expect(operatorOverride.status).toBe(403);

      const managerOverride = await overrideCase(troubleCaseId, managerToken);
      expectSuccess(managerOverride, 'Manager override');
      expect(unwrap<{ status: string; overrideReason: string | null }>(managerOverride.body)).toMatchObject({
        status: 'OVERRIDDEN',
        overrideReason: OVERRIDE_REASON,
      });

      const retried = await gateIn(scenario);
      expectSuccess(retried, 'Gate-in after override');

      const resolvedCase = await prisma.troubleCase.findUnique({ where: { id: troubleCaseId } });
      expect(resolvedCase?.status).toBe('RESOLVED');
    },
    120_000,
  );

  it(
    'lets gate-in proceed with an active hold and opens a non-overridable OPERATIONAL_HOLD case',
    async () => {
      const scenario = await createCoreScenario(app, adminToken, 'ARRIVED');

      // OperationalHoldService only places holds on IN_YARD / GATE_PASS_ISSUED visits,
      // so the pre-arrival hold (e.g. pushed by customs EDI) is written directly.
      await prisma.operationalHold.create({
        data: {
          containerVisitId: scenario.containerVisitId,
          holdType: 'CUSTOMS',
          reason: 'E2E hải quan giữ hàng kiểm tra',
        },
      });

      const gateInResponse = await gateIn(scenario);
      expectSuccess(gateInResponse, 'Gate-in with an active hold');

      const holdCase = await prisma.troubleCase.findFirst({
        where: {
          containerVisitId: scenario.containerVisitId,
          checkpointCode: 'OPERATIONAL_HOLD',
        },
      });
      expect(holdCase).toMatchObject({ stage: 'GATE_IN', status: 'OPEN', overridable: false });
      if (!holdCase) {
        throw new Error('Gate-in did not open an OPERATIONAL_HOLD trouble case.');
      }

      const overrideResponse = await overrideCase(holdCase.id, managerToken);
      expect(overrideResponse.status).toBe(422);
      expect((overrideResponse.body as ErrorBody).error.code).toBe('CHECKPOINT_NOT_OVERRIDABLE');
    },
    120_000,
  );

  it(
    'reports READY with three passing GATE_PASS checkpoints for a yard container, in the list and in the summary',
    async () => {
      const scenario = await createCoreScenario(app, adminToken, 'YARD');

      const workflow = unwrap<VisitWorkflowBody>(
        (await getWorkflow(scenario.containerVisitId).expect(200)).body,
      );
      expect(workflow.visitId).toBe(scenario.containerVisitId);
      expect(workflow.stage).toBe('READY');
      expect(workflow.hasOpenTroubleCase).toBe(false);
      expect(workflow.checkpoints.GATE_PASS).toHaveLength(3);
      expect(workflow.checkpoints.GATE_PASS.some((result) => result.status === 'FAIL')).toBe(false);
      expect(workflow.checkpoints.GATE_OUT).toEqual([]);
      expect(workflow.releaseOrder?.id).toBe(scenario.releaseOrderId);
      expect(workflow.appointments.in?.id).toBe(scenario.inboundAppointmentId);
      expect(workflow.appointments.out?.id).toBe(scenario.outboundAppointmentId);
      expect(workflow.openWorkInstructions).toEqual([]);

      const listResponse = await withToken(
        request(app.getHttpServer())
          .get('/api/containers')
          .query({ containerNumber: scenario.containerNumber }),
        adminToken,
      );
      expectSuccess(listResponse, 'List containers');
      const items = unwrap<{ id: string; workflowStage: string | null; hasOpenTroubleCase: boolean }[]>(
        listResponse.body,
      );
      expect(items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: scenario.containerVisitId,
            workflowStage: 'READY',
            hasOpenTroubleCase: false,
          }),
        ]),
      );

      const summaryResponse = await withToken(
        request(app.getHttpServer()).get('/api/workflow/stage-summary'),
        adminToken,
      );
      expectSuccess(summaryResponse, 'Stage summary');
      const summary = unwrap<{ counts: Record<string, number>; openTroubleCases: number }>(
        summaryResponse.body,
      );
      expect(Object.keys(summary.counts).sort()).toEqual([...WORKFLOW_STAGE_KEYS].sort());
      expect(summary.counts.READY).toBeGreaterThanOrEqual(1);
      expect(summary.openTroubleCases).toEqual(expect.any(Number));
    },
    120_000,
  );

  it(
    'issues a gate pass for an EXPORT container without any release order',
    async () => {
      const scenario = await createCoreScenario(app, adminToken, 'PAID', {
        skipReleaseOrder: true,
      });
      expect(scenario.releaseOrderId).toBeUndefined();

      await prisma.containerVisit.update({
        where: { id: scenario.containerVisitId },
        data: { category: 'EXPORT' },
      });

      const gatePassResponse = await withToken(
        request(app.getHttpServer()).post(`/api/containers/${scenario.containerVisitId}/gate-pass`),
        adminToken,
      ).send({
        ttlHours: 24,
        vehiclePlate: scenario.vehiclePlate,
        receiverName: 'E2E Export Receiver',
        receiverIdNumber: `ID${scenario.containerNumber.slice(4, 10)}`,
        note: 'ContPark workflow EXPORT E2E',
      });
      expectSuccess(gatePassResponse, 'Issue EXPORT gate pass without release order');

      const openReleaseOrderCase = await prisma.troubleCase.count({
        where: {
          containerVisitId: scenario.containerVisitId,
          checkpointCode: 'RELEASE_ORDER_MISSING',
        },
      });
      expect(openReleaseOrderCase).toBe(0);
    },
    120_000,
  );

  it(
    'exempts a visit created before WORKFLOW_ENFORCED_SINCE from every checkpoint',
    async () => {
      const scenario = await createCoreScenario(app, adminToken, 'ARRIVED', {
        skipInboundAppointment: true,
      });

      await prisma.containerVisit.update({
        where: { id: scenario.containerVisitId },
        data: { createdAt: new Date('2020-01-01T00:00:00.000Z') },
      });

      const gateInResponse = await gateIn(scenario);
      expectSuccess(gateInResponse, 'Gate-in of an exempt visit without appointment');

      const caseCount = await prisma.troubleCase.count({
        where: { containerVisitId: scenario.containerVisitId },
      });
      expect(caseCount).toBe(0);
    },
    120_000,
  );

  it(
    'refuses to cancel a release order that backs an active gate pass',
    async () => {
      const scenario = await createCoreScenario(app, adminToken, 'GATE_PASS');
      if (!scenario.releaseOrderId) {
        throw new Error('Fixture did not create a release order.');
      }

      const cancelResponse = await withToken(
        request(app.getHttpServer()).put(`/api/release-orders/${scenario.releaseOrderId}/cancel`),
        adminToken,
      ).send({});
      expect(cancelResponse.status).toBe(409);
      const cancelError = (cancelResponse.body as ErrorBody).error;
      expect(cancelError.code).toBe('RELEASE_ORDER_IN_USE');
      expect(cancelError.details?.gatePassId).toBe(scenario.gatePassId);

      const persisted = await prisma.releaseOrder.findUnique({
        where: { id: scenario.releaseOrderId },
      });
      expect(persisted?.status).toBe('AUTHORIZED');
    },
    120_000,
  );

  it('validates direction and release-order rules when booking appointments', async () => {
    const slot = {
      slotStart: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      slotEnd: new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString(),
    };

    const inWithReleaseOrder = await withToken(
      request(app.getHttpServer()).post('/api/truck-appointments'),
      adminToken,
    ).send({
      ...slot,
      direction: 'IN',
      releaseOrderId: '7f1c2a4e-0000-4000-8000-000000000001',
    });
    expect(inWithReleaseOrder.status).toBe(400);
    expect((inWithReleaseOrder.body as ErrorBody).error.code).toBe(
      'TRUCK_APPOINTMENT_RELEASE_ORDER_NOT_ALLOWED_FOR_IN',
    );

    const outWithoutTarget = await withToken(
      request(app.getHttpServer()).post('/api/truck-appointments'),
      adminToken,
    ).send({ ...slot, direction: 'OUT' });
    expect(outWithoutTarget.status).toBe(400);
    expect((outWithoutTarget.body as ErrorBody).error.code).toBe(
      'TRUCK_APPOINTMENT_OUT_TARGET_REQUIRED',
    );

    const outWithUnknownReleaseOrder = await withToken(
      request(app.getHttpServer()).post('/api/truck-appointments'),
      adminToken,
    ).send({
      ...slot,
      direction: 'OUT',
      releaseOrderId: '7f1c2a4e-0000-4000-8000-000000000002',
    });
    expect(outWithUnknownReleaseOrder.status).toBe(400);
    expect((outWithUnknownReleaseOrder.body as ErrorBody).error.code).toBe(
      'TRUCK_APPOINTMENT_RELEASE_ORDER_NOT_AUTHORIZED',
    );
  });
});
```

Ghi chú đối chiếu:
- `WORKFLOW_STAGE_KEYS` là đúng 7 giá trị của `WorkflowStage` trong index §3, trùng `WORKFLOW_STAGES` ở Task 10.
- `checkpoints.GATE_OUT` bằng `[]` vì stage hiện tại của visit `IN_YARD` là GATE_PASS. Theo Task 11, stage tương lai trả mảng rỗng.
- `openWorkInstructions` bằng `[]` vì gán bãi đã đóng MOVE vào (Task 4). Fixture gate-in với `GOOD`, được map thành `SOUND`, nên không có SURVEY.

- [ ] **Step 2: Chạy spec**

Run: `pnpm --filter @icd/api test:e2e -- contpark-workflow`
Expected: PASS (7 test).

Nếu test hold trả `CHECKPOINT_FAILED` thay vì gate-in thành công, khối A-8 của plan 01 đang chặn nhầm. Spec §7.4 yêu cầu hold **không** chặn gate-in, nên sửa ở plan 01, không sửa test.

- [ ] **Step 3: Chạy toàn bộ e2e và unit**

Run: `pnpm --filter @icd/api test:e2e`
Expected: PASS mọi file.

Run: `pnpm --filter @icd/api test`
Expected: PASS mọi file.

Run: `pnpm --filter @icd/api typecheck`
Expected: không lỗi.

- [ ] **Step 4: Checkpoint**

File mới: `test/contpark-workflow.e2e-spec.ts`.

---

## Lệch hợp đồng

Các điểm dưới đây khác spec hoặc index §3, hoặc là giả định chưa kiểm chứng được vì plan 01 chưa chạy. Plan 03/04 và người thực thi cần biết trước.

**Khác spec**

1. **Ghi chú hư hỏng nằm ở WI SURVEY.** `RepairEstimate` không có trường notes, nên `conditionNotes` lúc gate-in được ghi vào `notes` của WI SURVEY chứ không vào báo giá DRAFT (Task 2, 3).
2. **`create()` dùng lại DRAFT.** `RepairEstimateService.create` dùng lại báo giá DRAFT sẵn có của visit và thay danh sách item, thay vì tạo báo giá thứ hai (Task 2).
3. **`createDraftInTx` đặt `repairStatus=PENDING`** ngay lúc gate-in hỏng. Nhờ vậy visit có stage `DAMAGED` và chốt `REPAIR_PENDING` có hiệu lực trước cả khi duyệt báo giá (Task 2).
4. **Thêm service ngoài index.** `GateInAutomationService` (`modules/gate-in/services/`) gom phần tự động hoá sau gate-in, để constructor của `GateInService` chỉ thêm một tham số (Task 3).
5. **Guard `RELEASE_ORDER_IN_USE` có phạm vi hẹp.** Chỉ áp cho RO `AUTHORIZED` có item PENDING khớp một visit đang có Gate Pass `ACTIVE` chưa hết hạn. RO `PENDING` vẫn huỷ tự do (Task 9).
6. **SLA của `TROUBLE_CASE` cố định.** `TROUBLE_CASE_SLA_MINUTES = 30` là hằng trong `work-queue.constants.ts`, chưa phải `icdSetting` (Task 12).
7. **Thêm 3 mã lỗi lịch hẹn**, cùng trả 400:
   - `TRUCK_APPOINTMENT_RELEASE_ORDER_NOT_ALLOWED_FOR_IN`
   - `TRUCK_APPOINTMENT_OUT_TARGET_REQUIRED`
   - `TRUCK_APPOINTMENT_RELEASE_ORDER_NOT_AUTHORIZED`

   (Task 7.)
8. **`checkpoints` trong `VisitWorkflowDto` chỉ đánh giá thật cho stage hiện tại.** Stage đã qua trả kết quả dựng lại: OVERRIDDEN nếu có case đã duyệt vượt, SKIPPED nếu visit được miễn hoặc rule tắt, còn lại PASS. Stage tương lai trả `[]` (Task 11).
9. **`TroubleCaseDto` được khai báo trong `types/workflow-dto.types.ts`.** `WorkflowStageService` tự map, lấy `fullName` từ `user.name`, thay vì gọi `TroubleCaseService.toDto`. Lý do là để tránh phụ thuộc vòng. Dạng JSON vẫn đúng index §3.5 (Task 11).
10. **`annotateVisits` không gọi `evaluate` cho từng visit.** Nó tái hiện quy tắc GATE_PASS (RO PENDING còn hạn; lịch OUT còn hiệu lực theo container hoặc RO) bằng 2 truy vấn gộp. Lịch OUT ở trạng thái `CHECKED_IN` cũng được tính là còn hiệu lực. Spec §5.1 chỉ nêu BOOKED/CONFIRMED (Task 11).
11. **Fixture e2e đổi chữ ký.** Có thêm tham số `options` và các trường `containerNumber`, `vehiclePlate`, `inboundAppointmentId`, `releaseOrderId`, `outboundAppointmentId`. RO được tạo sau gate-in, không phải trước (Task 14).
12. **WI MOVE ra lúc `GatePassService.issue` chỉ có e2e kiểm**, chưa có unit test riêng (Task 5, 15).

**Giả định về plan 01, cần xác nhận khi thực thi**

- Tên quan hệ `TroubleCase.containerVisit` (dùng trong Task 12) và các trường `stage`, `checkpointCode`, `overridable`, `status`, `openedAt`, `overriddenAt`.
- Gate-in gọi `markCheckedInInTx` cho lịch IN **trước** `completeIfAllContainersGateIn`, để Task 8 tìm thấy lịch `CHECKED_IN`.
- Gate-out chuyển lịch OUT sang `COMPLETED`; plan 02 không làm việc này.
- Retry thành công sau override chuyển case sang `RESOLVED` (Task 16 test 1).
- Lỗi 409 có `details.failures[].troubleCaseId`.
- Vị trí tham số constructor mà plan 01 thêm vào các service. Các task luôn thêm tham số mới vào **cuối**.

## Rủi ro

- **WI MOVE vào và MOVE ra dùng chung `wiType=MOVE`.** Một gate pass huỷ rồi cấp lại sẽ huỷ rồi mở lại MOVE. Nếu Gate Pass hết hạn mà không huỷ, MOVE ra vẫn mở cho tới khi gate-out.
- **Tắt setting WI không dọn các WI đang mở.** Chúng được đóng ở mốc kế tiếp như bình thường.
- **Huỷ RO có thể chạy đua với cấp Gate Pass.** Guard đọc trong tx huỷ, nhưng không khoá item.
- **Vòng phụ thuộc `ContainersModule` ↔ `WorkflowModule` qua `forwardRef`.** Nếu Nest báo `undefined` khi resolve, kiểm tra cả hai phía đều dùng `forwardRef` (Task 11 Step 7).
- **`annotateVisits` và `CheckpointService.evaluate` có thể lệch nhau** nếu plan 01 đổi quy tắc GATE_PASS. Nếu đổi, phải sửa cả hai chỗ.
- **Số `EXITED` trong stage-summary đếm từ trước tới nay**, không giới hạn theo ngày.
- **Va chạm dữ liệu trong DB e2e.** Container number của fixture lặp lại sau khoảng 100 giây. Một lịch hẹn cũ còn `BOOKED` từ lần chạy trước có thể làm test "thiếu hẹn" ra `APPOINTMENT_OUT_OF_WINDOW` thay vì `APPOINTMENT_MISSING`.
- **Test EXPORT đổi `category` sau khi đã thanh toán.** Nếu readiness của EXPORT có điều kiện riêng (booking…), test có thể đỏ vì lý do ngoài chốt RO.
- **Lịch OUT trong seed kéo dài 72 giờ**, nên demo hết hiệu lực sau 3 ngày nếu không seed lại.
- **Lịch hẹn khớp container chưa giới hạn theo visit.** Khớp lịch IN theo `containerNumber` có thể bắt nhầm lịch của một lượt cũ cùng số container nếu lịch đó vẫn `BOOKED`.

## Self-review

**Độ phủ spec (§16 bước 4, 5, 9; §8, §10, §11, §12, §13, §15)**

| Yêu cầu | Task |
|---|---|
| §8.1 `WorkInstructionService` API hệ thống (mở, đóng, huỷ, chống trùng, setting bật/tắt) | 1 |
| §8.2 MOVE vào: mở lúc gate-in, đóng lúc gán bãi | 3, 4 |
| §8.3 SURVEY lúc gate-in hỏng, đóng lúc submit; REPAIR mở lúc approve, đóng lúc WO complete | 2, 3 |
| §8.4 MOVE ra: mở lúc cấp Gate Pass, huỷ lúc huỷ Gate Pass, đóng lúc gate-out | 5, 6 |
| §8.5 Draft estimate khi `MAJOR_DAMAGE`/`NOT_SUITABLE_FOR_USE` | 2, 3 |
| §10 Lịch hẹn `direction`, `releaseOrderId`, validate, filter | 7 |
| §10 Lịch IN `COMPLETED` khi truck visit hoàn tất | 8 |
| §11 409 `RELEASE_ORDER_IN_USE` | 9 |
| §12 `deriveWorkflowStage` | 10 |
| §13 `GET /containers/:visitId/workflow`, `GET /workflow/stage-summary`, `workflowStage`/`hasOpenTroubleCase` trong list | 11 |
| §13 Work queue `TROUBLE_CASE` cho MANAGER/ADMIN | 12 |
| §15.4 Seed RO + lịch IN/OUT mẫu | 13 |
| §15.3 E2E `core-lifecycle` toàn luồng (EIR GATE_OUT, WI, RO `FULFILLED`, appointment `COMPLETED`) | 14, 15 |
| §15.3 E2E `contpark-workflow`: thiếu hẹn, 403/override/RESOLVED, hold, EXPORT không RO, enforced-since | 16 |

Phần §15.4 "permission `trouble_gate.override` cho MANAGER/ADMIN" thuộc plan 01. Index §3 ghi plan 01 làm việc này, nên plan 02 không làm lại.

**Quét placeholder**

Đã quét `TODO`, `TBD`, `FIXME`, `// ...` và các đoạn kiểu "tương tự như trên": không còn. Mọi bước sửa đều có mã đầy đủ, anchor ngữ nghĩa, lệnh chạy và kết quả mong đợi.

**Nhất quán tên và kiểu**

- **API của WI:** `openSystemInstruction`, `closeOpenInstructions`, `cancelOpenInstructions`. Cùng tên ở Task 1 và ở các nơi gọi trong Task 2–6.
- **Các hàm dùng tx:**
  - `createDraftInTx` (Task 2, gọi ở Task 3)
  - `afterGateInTx` (Task 3)
  - `completeByTruckVisitInTx` (Task 7, gọi ở Task 8)
- **Workflow stage:** `WorkflowStage`, `WORKFLOW_STAGES`, `deriveWorkflowStage` và `createEmptyStageCounts` (Task 10) khớp index §3. Có 7 giá trị và `WORKFLOW_STAGE_KEYS` ở Task 16 dùng lại đúng 7 giá trị này.
- **`WorkflowStageService`:** `annotateVisits`, `getVisitWorkflow`, `getStageSummary` khớp index §3.
- **DTO:** `TroubleCaseDto`, `AppointmentSummaryDto`, `VisitWorkflowDto`, `StageSummaryDto` có cùng tên ở Task 11 và trong kiểu body của Task 15/16.
- **Mã lỗi:**
  - `CHECKPOINT_FAILED`, `CHECKPOINT_NOT_OVERRIDABLE` (plan 01)
  - `RELEASE_ORDER_IN_USE` (Task 9)
  - Ba mã `TRUCK_APPOINTMENT_*` (Task 7)

  Các mã này được dùng đúng chuỗi trong e2e.
- **Permission:** `PERMISSION_CODES.TROUBLE_GATE_OVERRIDE` (Task 12) khớp index §3.
- **Hằng work queue:** `WORK_QUEUE_TASK_TYPES.TROUBLE_CASE` khớp index §3.4.
