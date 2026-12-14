# Luồng ContPark — Plan 01: API lõi (chốt kiểm soát + Trouble Case)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biến lịch hẹn xe (vào/ra), sửa chữa M&R, Release Order và giữ hàng thành chốt kiểm soát bắt buộc ở ba điểm Gate-in, phát hành Gate Pass và Gate-out. Khi một chốt không đạt, hệ thống mở **Trouble Case**, đưa container vào Trouble Gate và trả 409 `CHECKPOINT_FAILED`. Quản lý có thể duyệt vượt (override) hoặc kiểm tra lại (recheck). Gate-out sinh thêm EIR `GATE_OUT`.

**Architecture:**
- Module mới `apps/api/src/modules/workflow/` chứa toàn bộ logic chốt:
  - `WorkflowSettingsService` đọc 7 setting có kiểu.
  - `appointment-matcher.ts` gồm hàm thuần `matchInbound` / `matchOutbound`.
  - `CheckpointService` gồm:
    - `evaluate`: chỉ đọc.
    - `assertPassable`: transaction riêng; mở case rồi ném 409 sau khi commit.
    - `verifyInTx`: chạy trong transaction nghiệp vụ; tiêu thụ case OVERRIDDEN.
  - `TroubleCaseService` (mở, đóng, duyệt vượt, kiểm tra lại, đồng bộ `troubleGateAt`) và controller `trouble-cases`.
- Các service hiện có (gate-in, gate-pass, readiness, gate-out, operational-hold, trouble-gate) chỉ được **móc thêm** lời gọi. Không đổi chữ ký public của chúng, trừ constructor (DI) và tham số tuỳ chọn mới.

**Tech Stack:**
- NestJS 12, Prisma 7.10 (adapter mariadb, MySQL), TypeScript 5.9.3 (`strict`, `noUncheckedIndexedAccess`).
- Jest 30 + ts-jest, diagnostics bật: lỗi type trong spec làm test FAIL.

**Spec:** `docs/superpowers/specs/2026-12-09-contpark-workflow-design.md`. **Hợp đồng tên:** `2026-12-09-contpark-workflow-00-index.md` §3.

---

## 0. Môi trường và lệnh

**Nơi chạy**
- Mọi lệnh chạy ở **main checkout** `D:\Project\Đồ Án 4 +Mobile\icd-management` (index §2).
- Đường dẫn file trong plan tính từ `apps/api/`, trừ khi ghi rõ khác.

**Addendum X-1**
- Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore`. Không tạo worktree. Không `pnpm install`.
- Không `prisma migrate reset` hay force-reset. Không in nội dung `.env`.
- Bước **Checkpoint** thay cho bước Commit: chạy test + typecheck liên quan, rồi ghi danh sách file đã đổi.

**Lệnh dùng xuyên suốt** (cwd = main checkout):

| Mục đích | Lệnh | Kết quả mong đợi khi đạt |
|---|---|---|
| Chạy một spec | `pnpm --filter @icd/api test -- <đường-dẫn-spec>` | `Tests: N passed, N total` |
| Typecheck API | `pnpm --filter @icd/api typecheck` | exit 0, không có dòng `error TS` |
| Build API | `pnpm --filter @icd/api build` | exit 0 |
| Validate schema | `pnpm --filter @icd/api prisma:validate` | `The schema at prisma/schema.prisma is valid` |
| Generate client | `pnpm --filter @icd/api prisma:generate` | `Generated Prisma Client` |
| Trạng thái migration | `pnpm --filter @icd/api exec prisma migrate status` | `Database schema is up to date!` |

**Ghi chú**
- `<đường-dẫn-spec>` viết dạng `src/modules/...spec.ts`; jest dùng nó làm regex khớp đường dẫn.
- Typecheck API loại trừ `*.spec.ts`. Lỗi type trong spec chỉ lộ ra khi chạy jest.

---

## File Structure

**Tạo mới** (`apps/api/`)

| File | Trách nhiệm |
|---|---|
| `prisma/migrations/<timestamp>_contpark_workflow_checkpoints/migration.sql` | DDL do Prisma sinh + SQL dữ liệu (quyền, setting mặc định) |
| `src/modules/settings/operational-settings.spec.ts` | Test helper setting có kiểu |
| `src/modules/workflow/workflow.module.ts` | `WorkflowModule` |
| `src/modules/workflow/constants/checkpoint-codes.constants.ts` | `CHECKPOINT_CODES`, `NON_OVERRIDABLE_CODES`, `WORKFLOW_ERROR_CODES`, `STAGE_CHECKPOINT_CODES` |
| `src/modules/workflow/types/checkpoint.types.ts` | `WorkflowDb`, `CheckpointContext`, `CheckpointStatus`, `CheckpointResult`, `CheckpointEvaluation`, `WorkflowSettings`, `AppointmentMatch`, `CheckpointFailure`, `TroubleCaseDto` |
| `src/modules/workflow/utils/plate.util.ts` | `normalizePlate` |
| `src/modules/workflow/services/workflow-settings.service.ts` | `WorkflowSettingsService.get(db, icdId)` |
| `src/modules/workflow/services/appointment-matcher.ts` | `matchInbound`, `matchOutbound` |
| `src/modules/workflow/services/checkpoint.service.ts` | `CheckpointService.evaluate / assertPassable / verifyInTx` |
| `src/modules/workflow/services/trouble-case.service.ts` | `TroubleCaseService.openInTx / resolveInTx / override / recheck / syncTroubleGate / findOpenByVisitIds / toDto` |
| `src/modules/workflow/controllers/trouble-case.controller.ts` | `POST trouble-cases/:id/override`, `POST trouble-cases/:id/recheck` |
| `src/modules/workflow/dto/override-trouble-case.dto.ts` | `OverrideTroubleCaseDto { reason }` |
| `src/modules/workflow/**/*.spec.ts` | Test cho từng file trên + `workflow.module.spec.ts` (DI) |
| `src/modules/operational-holds/services/operational-hold.service.spec.ts` | Test móc release |
| `src/modules/trouble-gate/services/trouble-gate.service.spec.ts` | Test `openCases` và chặn clear |
| `src/modules/gate-pass/services/gate-pass-issue.service.spec.ts` | Test móc GATE_PASS trong `GatePassService.issue` |
| `src/modules/gate-out/dto/confirm-gate-out.dto.spec.ts` | Test validate các trường EIR GATE_OUT |

**Sửa** (`apps/api/`)

| File | Thay đổi |
|---|---|
| `prisma/schema.prisma` | 3 enum, `TroubleCase`, `TruckAppointment.direction/releaseOrderId`, quan hệ ngược |
| `src/modules/settings/operational-settings.ts`, `setting.service.ts`, `setting.service.spec.ts` | Setting có `type`, 7 key mới, `settingBoolean`, `settingDate` |
| `src/common/constants/permission-codes.constants.ts` | `TROUBLE_GATE_OVERRIDE` |
| `src/modules/containers/constants/container-event-types.constants.ts` | 3 event `TROUBLE_CASE_*` |
| `src/modules/audit/audit.constants.ts` | `TROUBLE_CASE_OVERRIDE`, `TROUBLE_CASE` |
| `prisma/seed/data/permissions.data.ts`, `prisma/seed/data/role-permissions.data.ts` | Seed quyền mới cho MANAGER (ADMIN tự có) |
| `src/app.module.ts` | Import `WorkflowModule` |
| `src/modules/truck-appointments/services/truck-appointment.service.ts` (+ spec) | `markCheckedInInTx`, `completeInTx` |
| `src/modules/eir/services/eir.service.ts` (+ spec) | `createInTx` |
| `src/modules/gate-in/gate-in.service.ts`, `gate-in.module.ts`, `gate-in.service.spec.ts` | Móc GATE_IN + khối giữ hàng mở case |
| `src/modules/gate-pass/services/gate-pass-readiness.service.ts` (+ spec), `constants/gate-pass-blocker-codes.constants.ts`, `services/gate-pass.service.ts`, `gate-pass.module.ts`, `services/gate-pass-qr.service.spec.ts` | Móc GATE_PASS |
| `src/modules/gate-out/services/gate-out.service.ts` (+ spec), `dto/confirm-gate-out.dto.ts`, `gate-out.module.ts` | Móc GATE_OUT + EIR GATE_OUT + hoàn tất lịch hẹn |
| `src/modules/operational-holds/services/operational-hold.service.ts`, `operational-holds.module.ts` | Release hold cuối → đóng case `OPERATIONAL_HOLD` |
| `src/modules/trouble-gate/services/trouble-gate.service.ts`, `trouble-gate.module.ts` | `openCases` + 409 `TROUBLE_CASE_OPEN` khi clear |

---

## Danh sách task

| # | Task |
|---|---|
| 1 | Prisma schema + migration `contpark_workflow_checkpoints` |
| 2 | Setting vận hành có kiểu + `SettingService` |
| 3 | Hằng số quyền, event, audit + seed |
| 4 | Hằng số, type workflow và `normalizePlate` |
| 5 | `WorkflowSettingsService` |
| 6 | `appointment-matcher` (`matchInbound`, `matchOutbound`) |
| 7 | `TroubleCaseService` lõi (`toDto`, `openInTx`, `resolveInTx`, `syncTroubleGate`, `findOpenByVisitIds`) |
| 8 | `CheckpointService.evaluate` |
| 9 | `CheckpointService.assertPassable` + `verifyInTx` |
| 10 | `override` / `recheck` + DTO + controller + `WorkflowModule` + `app.module` + test DI |
| 11 | `TruckAppointmentService.markCheckedInInTx` / `completeInTx` |
| 12 | `EirService.createInTx` |
| 13 | Móc Gate-in (kể cả khối giữ hàng) |
| 14 | Readiness + phát hành Gate Pass |
| 15 | Gate-out + EIR GATE_OUT + hoàn tất lịch hẹn OUT |
| 16 | Release operational hold → đóng case `OPERATIONAL_HOLD` |
| 17 | Trouble Gate: `openCases` + chặn clear khi còn case mở |
| 18 | Kiểm tra tổng (toàn bộ unit, typecheck, build, boot DI) |

---

## Task 1: Prisma schema + migration `contpark_workflow_checkpoints`

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_contpark_workflow_checkpoints/migration.sql` (Prisma sinh, rồi nối thêm SQL dữ liệu)
- Test: `src/modules/workflow/workflow-prisma-contract.spec.ts`

- [ ] **Step 1: Viết test hợp đồng Prisma (đang fail)**

```ts
// src/modules/workflow/workflow-prisma-contract.spec.ts
import type { Prisma } from '../../generated/prisma/client';
import { AppointmentDirection, CheckpointStage, TroubleCaseStatus } from '../../generated/prisma/enums';

describe('Prisma contract for the ContPark workflow', () => {
  it('exposes the workflow enums', () => {
    expect(Object.values(AppointmentDirection)).toEqual(['IN', 'OUT']);
    expect(Object.values(CheckpointStage)).toEqual(['GATE_IN', 'GATE_PASS', 'GATE_OUT']);
    expect(Object.values(TroubleCaseStatus)).toEqual(['OPEN', 'OVERRIDDEN', 'RESOLVED']);
  });

  it('types TroubleCase and the new TruckAppointment fields', () => {
    const troubleCase: Prisma.TroubleCaseUncheckedCreateInput = {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      stage: CheckpointStage.GATE_IN,
      checkpointCode: 'APPOINTMENT_MISSING',
      overridable: true,
      openedById: 'user-1',
    };
    const appointment: Pick<Prisma.TruckAppointmentUncheckedCreateInput, 'direction' | 'releaseOrderId'> = {
      direction: AppointmentDirection.OUT,
      releaseOrderId: null,
    };
    expect(troubleCase.status).toBeUndefined();
    expect(appointment.direction).toBe('OUT');
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/workflow-prisma-contract.spec.ts`

Expected: FAIL. ts-jest báo `TS2305: Module '"../../generated/prisma/enums"' has no exported member 'AppointmentDirection'` (tương tự cho `CheckpointStage`, `TroubleCaseStatus`).

- [ ] **Step 3: Sửa `prisma/schema.prisma`**

3a. Chèn 3 enum ngay sau khối `enum AppointmentStatus { ... }`, trước dòng `enum TariffDirection {`:

```prisma
enum AppointmentDirection {
  IN
  OUT
}

enum CheckpointStage {
  GATE_IN
  GATE_PASS
  GATE_OUT
}

enum TroubleCaseStatus {
  OPEN
  OVERRIDDEN
  RESOLVED
}

```

3b. Thêm quan hệ ngược vào 5 model. Mỗi dòng được chèn ngay sau dòng neo, trước dòng trống phía trên khối `@@`:

| Model | Dòng neo (giữ nguyên) | Dòng thêm |
|---|---|---|
| `IcdSite` | `  ediTemplates       EdiTemplate[]` | `  troubleCases       TroubleCase[]` |
| `User` | `  voidedInvoices                 Invoice[]              @relation("InvoiceVoidedBy")` | 3 dòng bên dưới |
| `ContainerVisit` | `  releaseOrderItems  ReleaseOrderItem[]` | `  troubleCases       TroubleCase[]` |
| `TruckVisit` | `  truckAppointment  TruckAppointment?` | `  troubleCases      TroubleCase[]` |
| `ReleaseOrder` | `  items        ReleaseOrderItem[]` | `  truckAppointments TruckAppointment[]` |

3 dòng thêm cho `User`:

```prisma
  openedTroubleCases             TroubleCase[]          @relation("TroubleCaseOpenedBy")
  overriddenTroubleCases         TroubleCase[]          @relation("TroubleCaseOverriddenBy")
  resolvedTroubleCases           TroubleCase[]          @relation("TroubleCaseResolvedBy")
```

3c. Thay toàn bộ `model TruckAppointment { ... }` bằng:

```prisma
model TruckAppointment {
  id              String               @id @default(uuid()) @db.Char(36)
  siteId          String               @map("site_id") @db.Char(36)
  direction       AppointmentDirection @default(IN)
  slotStart       DateTime             @map("slot_start") @db.DateTime(3)
  slotEnd         DateTime             @map("slot_end") @db.DateTime(3)
  transporterId   String?              @map("transporter_id") @db.Char(36)
  plateNumber     String?              @map("plate_number") @db.VarChar(20)
  containerNumber String?              @map("container_number") @db.VarChar(15)
  releaseOrderId  String?              @map("release_order_id") @db.Char(36)
  truckVisitId    String?              @unique @map("truck_visit_id") @db.Char(36)
  notes           String?              @db.Text
  status          AppointmentStatus    @default(BOOKED)
  createdAt       DateTime             @default(now()) @map("created_at") @db.DateTime(3)
  createdById     String               @map("created_by_id") @db.Char(36)

  site         IcdSite       @relation(fields: [siteId], references: [id])
  transporter  Transporter?  @relation(fields: [transporterId], references: [id])
  truckVisit   TruckVisit?   @relation(fields: [truckVisitId], references: [id])
  releaseOrder ReleaseOrder? @relation(fields: [releaseOrderId], references: [id])
  createdBy    User          @relation(fields: [createdById], references: [id])

  @@index([siteId, slotStart, status])
  @@index([siteId, direction, status, slotStart])
  @@map("truck_appointment")
}

model TroubleCase {
  id               String            @id @default(uuid()) @db.Char(36)
  siteId           String            @map("site_id") @db.Char(36)
  containerVisitId String            @map("container_visit_id") @db.Char(36)
  truckVisitId     String?           @map("truck_visit_id") @db.Char(36)
  stage            CheckpointStage
  checkpointCode   String            @map("checkpoint_code") @db.VarChar(64)
  overridable      Boolean
  detailJson       Json?             @map("detail_json")
  status           TroubleCaseStatus @default(OPEN)
  openedAt         DateTime          @default(now()) @map("opened_at") @db.DateTime(3)
  openedById       String            @map("opened_by_id") @db.Char(36)
  overriddenAt     DateTime?         @map("overridden_at") @db.DateTime(3)
  overriddenById   String?           @map("overridden_by_id") @db.Char(36)
  overrideReason   String?           @map("override_reason") @db.Text
  resolvedAt       DateTime?         @map("resolved_at") @db.DateTime(3)
  resolvedById     String?           @map("resolved_by_id") @db.Char(36)

  site           IcdSite        @relation(fields: [siteId], references: [id])
  containerVisit ContainerVisit @relation(fields: [containerVisitId], references: [id])
  truckVisit     TruckVisit?    @relation(fields: [truckVisitId], references: [id])
  openedBy       User           @relation("TroubleCaseOpenedBy", fields: [openedById], references: [id])
  overriddenBy   User?          @relation("TroubleCaseOverriddenBy", fields: [overriddenById], references: [id])
  resolvedBy     User?          @relation("TroubleCaseResolvedBy", fields: [resolvedById], references: [id])

  @@index([containerVisitId, status])
  @@index([siteId, status, openedAt])
  @@map("trouble_case")
}
```

- [ ] **Step 4: Validate schema**

Run: `pnpm --filter @icd/api prisma:validate`

Expected: `The schema at prisma/schema.prisma is valid 🚀`

- [ ] **Step 5: Tạo migration (chỉ tạo file, chưa áp dụng)**

Run: `pnpm --filter @icd/api exec prisma migrate dev --create-only --name contpark_workflow_checkpoints`

Expected:
- Có thư mục mới `prisma/migrations/2026120?xxxxxx_contpark_workflow_checkpoints/`.
- Timestamp do Prisma tự đặt và phải xếp sau `20261208000000_contpark_alignment`.

**Nếu Prisma hỏi reset database hoặc báo drift: DỪNG, trả lời "no"/Ctrl+C và báo lại.** Không reset (X-1).

- [ ] **Step 6: Review SQL đã sinh**

Run:
- `ls apps/api/prisma/migrations | tail -n 2`
- `grep -nE "DROP|RENAME|MODIFY" apps/api/prisma/migrations/*_contpark_workflow_checkpoints/migration.sql`

Expected:
- `ls` cho thấy thư mục mới nằm cuối.
- `grep` **không in dòng nào**: migration chỉ được thêm cột, bảng, index, khoá ngoại.

Mở `migration.sql` và xác nhận có đủ:
- `ALTER TABLE \`truck_appointment\` ADD COLUMN \`direction\` ENUM('IN', 'OUT') NOT NULL DEFAULT 'IN'` và `ADD COLUMN \`release_order_id\` CHAR(36) NULL`.
- `CREATE TABLE \`trouble_case\`` với cột `stage ENUM('GATE_IN', 'GATE_PASS', 'GATE_OUT')` và `status ENUM('OPEN', 'OVERRIDDEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN'`.
- 3 `CREATE INDEX`:
  - `truck_appointment(site_id, direction, status, slot_start)`
  - `trouble_case(container_visit_id, status)`
  - `trouble_case(site_id, status, opened_at)`
- Các `ADD CONSTRAINT ... FOREIGN KEY` của `trouble_case` (site, container_visit, truck_visit, 3 user) và `truck_appointment.release_order_id`.

Có câu lệnh nào ngoài danh sách trên: DỪNG và báo lại.

- [ ] **Step 7: Nối SQL dữ liệu vào cuối `migration.sql`**

```sql
-- ContPark workflow: quyền duyệt vượt Trouble Gate
INSERT IGNORE INTO `permission` (`id`, `code`, `name`, `description`, `active`, `created_at`, `updated_at`)
VALUES (UUID(), 'trouble_gate.override', 'Duyệt vượt Trouble Gate', 'Cho phép duyệt vượt các chốt kiểm soát có thể vượt tại Trouble Gate.', 1, NOW(3), NOW(3));

INSERT IGNORE INTO `role_permission` (`role_id`, `permission_id`, `created_at`)
SELECT r.`id`, p.`id`, NOW(3)
FROM `role` r
JOIN `permission` p ON p.`code` = 'trouble_gate.override'
WHERE r.`code` IN ('MANAGER', 'ADMIN');

-- ContPark workflow: setting mặc định cho mọi ICD hiện có
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_APPOINTMENT_IN', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_APPOINTMENT_OUT', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_REPAIR', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_REQUIRE_RELEASE_ORDER', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_AUTO_WORK_INSTRUCTIONS', 'true', 'STRING', NOW(3) FROM `icd_site` s;
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'APPOINTMENT_GRACE_MINUTES', '60', 'STRING', NOW(3) FROM `icd_site` s;
-- Visit tạo trước thời điểm này được miễn chốt mới (ISO-8601 UTC, ví dụ 2026-12-09T03:04:05.678Z)
INSERT IGNORE INTO `icd_setting` (`id`, `icd_id`, `key`, `value`, `value_type`, `updated_at`)
SELECT UUID(), s.`id`, 'WORKFLOW_ENFORCED_SINCE',
       CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z'),
       'STRING', NOW(3)
FROM `icd_site` s;
```

- [ ] **Step 8: Áp dụng migration vào DB dev**

Run: `pnpm --filter @icd/api exec prisma migrate deploy`

Expected: `Applying migration \`<timestamp>_contpark_workflow_checkpoints\`` rồi `All migrations have been successfully applied.`

- [ ] **Step 9: Generate client**

Run: `pnpm --filter @icd/api prisma:generate`

Expected: `Generated Prisma Client ... to ./src/generated/prisma`

- [ ] **Step 10: Chạy lại test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/workflow-prisma-contract.spec.ts`

Expected: `Tests: 2 passed, 2 total`

- [ ] **Step 11: Checkpoint**

Run:
- `pnpm --filter @icd/api exec prisma migrate status`
- `pnpm --filter @icd/api typecheck`

Expected:
- `Database schema is up to date!`
- Typecheck exit 0.

File đã đổi:
- `prisma/schema.prisma`
- `prisma/migrations/<timestamp>_contpark_workflow_checkpoints/migration.sql`
- `src/generated/prisma/**` (sinh lại)
- `src/modules/workflow/workflow-prisma-contract.spec.ts`

---

## Task 2: Setting vận hành có kiểu + `SettingService`

**Files:**
- Modify: `src/modules/settings/operational-settings.ts`
- Modify: `src/modules/settings/setting.service.ts`
- Modify (viết lại): `src/modules/settings/setting.service.spec.ts`
- Create: `src/modules/settings/operational-settings.spec.ts`

- [ ] **Step 1: Viết test helper (đang fail)**

```ts
// src/modules/settings/operational-settings.spec.ts
import { BadRequestException } from '@nestjs/common';
import {
  isOperationalSetting,
  operationalSettings,
  settingBoolean,
  settingDate,
  settingDefault,
  settingNumber,
  validateSettingValue,
} from './operational-settings';

describe('operational settings', () => {
  it('declares a type for every setting, including the workflow keys', () => {
    expect(operationalSettings.GATE_PASS_TTL_HOURS.type).toBe('integer');
    expect(operationalSettings.APPOINTMENT_GRACE_MINUTES.type).toBe('integer');
    expect(operationalSettings.WORKFLOW_REQUIRE_APPOINTMENT_IN.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_REQUIRE_APPOINTMENT_OUT.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_REQUIRE_REPAIR.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_REQUIRE_RELEASE_ORDER.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_AUTO_WORK_INSTRUCTIONS.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_ENFORCED_SINCE.type).toBe('datetime');
    expect(isOperationalSetting('WORKFLOW_REQUIRE_REPAIR')).toBe(true);
    expect(isOperationalSetting('billing.currency')).toBe(false);
  });

  it('parses integers with defaults and range checks', () => {
    expect(settingNumber('APPOINTMENT_GRACE_MINUTES')).toBe(60);
    expect(settingNumber('APPOINTMENT_GRACE_MINUTES', '0')).toBe(0);
    expect(() => settingNumber('APPOINTMENT_GRACE_MINUTES', '1441')).toThrow(BadRequestException);
  });

  it('parses booleans strictly', () => {
    expect(settingBoolean('WORKFLOW_REQUIRE_REPAIR')).toBe(true);
    expect(settingBoolean('WORKFLOW_REQUIRE_REPAIR', 'false')).toBe(false);
    expect(settingBoolean('WORKFLOW_REQUIRE_REPAIR', 'true')).toBe(true);
    expect(() => settingBoolean('WORKFLOW_REQUIRE_REPAIR', 'TRUE')).toThrow(BadRequestException);
  });

  it('parses ISO-8601 datetimes and treats empty values as unset', () => {
    expect(settingDate('WORKFLOW_ENFORCED_SINCE')).toBeNull();
    expect(settingDate('WORKFLOW_ENFORCED_SINCE', null)).toBeNull();
    expect(settingDate('WORKFLOW_ENFORCED_SINCE', '')).toBeNull();
    expect(settingDate('WORKFLOW_ENFORCED_SINCE', '2026-12-09T01:02:03.456Z')?.toISOString()).toBe(
      '2026-12-09T01:02:03.456Z',
    );
    expect(() => settingDate('WORKFLOW_ENFORCED_SINCE', '2026-12-09')).toThrow(BadRequestException);
    expect(() => settingDate('WORKFLOW_ENFORCED_SINCE', '2026-13-45T00:00:00Z')).toThrow(BadRequestException);
  });

  it('validates by type and renders defaults as strings', () => {
    expect(() => validateSettingValue('WORKFLOW_REQUIRE_REPAIR', 'yes')).toThrow(BadRequestException);
    expect(() => validateSettingValue('WORKFLOW_ENFORCED_SINCE', 'abc')).toThrow(BadRequestException);
    expect(() => validateSettingValue('GATE_PASS_TTL_HOURS', '24')).not.toThrow();
    expect(settingDefault('GATE_PASS_TTL_HOURS')).toBe('24');
    expect(settingDefault('WORKFLOW_REQUIRE_REPAIR')).toBe('true');
    expect(settingDefault('WORKFLOW_ENFORCED_SINCE')).toBe('');
  });
});
```

Viết lại toàn bộ `setting.service.spec.ts`. File mới giữ 3 hành vi cũ (từ chối số ngoài khoảng, reset về mặc định, list/upsert key tự do) và thêm test theo kiểu:

```ts
// src/modules/settings/setting.service.spec.ts
import { BadRequestException } from '@nestjs/common';
import { SettingService } from './setting.service';

type Row = { key: string; value: string; valueType: string };

function setup(rows: Row[] = []) {
  const prisma = {
    icdSetting: {
      findMany: jest.fn().mockResolvedValue(rows),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      upsert: jest.fn().mockImplementation(({ create }: { create: { key: string; value: string } }) =>
        Promise.resolve({
          key: create.key,
          value: create.value,
          valueType: 'STRING',
          updatedAt: new Date('2026-12-09T00:00:00.000Z'),
        }),
      ),
    },
  };
  return { prisma, service: new SettingService(prisma as never) };
}

describe('SettingService', () => {
  it('rejects out-of-range integer operational settings without writing', async () => {
    const { prisma, service } = setup();
    await expect(service.update('icd-1', 'GATE_PASS_TTL_HOURS', '169', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.update('icd-1', 'GATE_IN_SLA_MINUTES', '-1', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.icdSetting.upsert).not.toHaveBeenCalled();
  });

  it('validates boolean, datetime and grace settings by type', async () => {
    const { prisma, service } = setup();
    await expect(service.update('icd-1', 'WORKFLOW_REQUIRE_REPAIR', 'yes', 'user-1')).rejects.toMatchObject({
      response: { code: 'SETTING_VALUE_INVALID' },
    });
    await expect(service.update('icd-1', 'WORKFLOW_ENFORCED_SINCE', 'abc', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.update('icd-1', 'APPOINTMENT_GRACE_MINUTES', '1441', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.icdSetting.upsert).not.toHaveBeenCalled();

    await service.update('icd-1', 'WORKFLOW_REQUIRE_REPAIR', 'false', 'user-1');
    await service.update('icd-1', 'WORKFLOW_ENFORCED_SINCE', '2026-12-09T00:00:00.000Z', 'user-1');
    expect(prisma.icdSetting.upsert).toHaveBeenCalledTimes(2);
  });

  it('resets operational settings to their typed defaults', async () => {
    const { prisma, service } = setup();
    await expect(service.reset('icd-1', 'GATE_PASS_TTL_HOURS')).resolves.toEqual({
      data: { key: 'GATE_PASS_TTL_HOURS', value: '24' },
    });
    expect(prisma.icdSetting.deleteMany).toHaveBeenCalledWith({
      where: { icdId: 'icd-1', key: 'GATE_PASS_TTL_HOURS' },
    });
    await expect(service.reset('icd-1', 'WORKFLOW_REQUIRE_REPAIR')).resolves.toEqual({
      data: { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'true' },
    });
    await expect(service.reset('icd-1', 'WORKFLOW_ENFORCED_SINCE')).resolves.toEqual({
      data: { key: 'WORKFLOW_ENFORCED_SINCE', value: '' },
    });
    await expect(service.reset('icd-1', 'OTHER')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.icdSetting.deleteMany).toHaveBeenCalledTimes(3);
  });

  it('lists settings with their declared type', async () => {
    const { service } = setup([
      { key: 'billing.currency', value: 'VND', valueType: 'STRING' },
      { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'true', valueType: 'STRING' },
      { key: 'APPOINTMENT_GRACE_MINUTES', value: '60', valueType: 'STRING' },
    ]);
    await expect(service.findMany('icd-1')).resolves.toEqual({
      data: [
        { key: 'billing.currency', value: 'VND', valueType: 'STRING', type: null },
        { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'true', valueType: 'STRING', type: 'boolean' },
        { key: 'APPOINTMENT_GRACE_MINUTES', value: '60', valueType: 'STRING', type: 'integer' },
      ],
    });
  });

  it('upserts free-form settings without type validation', async () => {
    const { prisma, service } = setup();
    await expect(service.update('icd-1', 'billing.currency', 'USD', 'user-1')).resolves.toMatchObject({
      key: 'billing.currency',
      value: 'USD',
    });
    expect(prisma.icdSetting.upsert).toHaveBeenCalledWith({
      where: { icdId_key: { icdId: 'icd-1', key: 'billing.currency' } },
      create: { icdId: 'icd-1', key: 'billing.currency', value: 'USD', valueType: 'STRING', updatedBy: 'user-1' },
      update: { value: 'USD', updatedBy: 'user-1' },
      select: { key: true, value: true, valueType: true, updatedAt: true },
    });
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/settings`

Expected: FAIL.
- ts-jest báo `TS2305: Module '"./operational-settings"' has no exported member 'settingBoolean'` (và `settingDate`, `settingDefault`, `validateSettingValue`, `isOperationalSetting`).
- `setting.service.spec.ts` fail ở các test `WORKFLOW_*` / `type`.

- [ ] **Step 3: Viết lại `operational-settings.ts`**

```ts
// src/modules/settings/operational-settings.ts
import { BadRequestException } from '@nestjs/common';

export type OperationalSettingType = 'integer' | 'boolean' | 'datetime';

type IntegerDefinition = { type: 'integer'; defaultValue: number; minimum: number; maximum: number };
type BooleanDefinition = { type: 'boolean'; defaultValue: boolean };
type DatetimeDefinition = { type: 'datetime'; defaultValue: null };
type SettingDefinition = IntegerDefinition | BooleanDefinition | DatetimeDefinition;

export const operationalSettings = {
  BILLING_FREE_STORAGE_DAYS: { type: 'integer', defaultValue: 5, minimum: 0, maximum: 36500 },
  GATE_PASS_TTL_HOURS: { type: 'integer', defaultValue: 24, minimum: 1, maximum: 168 },
  GATE_IN_SLA_MINUTES: { type: 'integer', defaultValue: 120, minimum: 1, maximum: 525600 },
  YARD_ASSIGN_SLA_MINUTES: { type: 'integer', defaultValue: 60, minimum: 1, maximum: 525600 },
  OVERDUE_DEBT_DAYS: { type: 'integer', defaultValue: 30, minimum: 1, maximum: 36500 },
  APPOINTMENT_GRACE_MINUTES: { type: 'integer', defaultValue: 60, minimum: 0, maximum: 1440 },
  WORKFLOW_REQUIRE_APPOINTMENT_IN: { type: 'boolean', defaultValue: true },
  WORKFLOW_REQUIRE_APPOINTMENT_OUT: { type: 'boolean', defaultValue: true },
  WORKFLOW_REQUIRE_REPAIR: { type: 'boolean', defaultValue: true },
  WORKFLOW_REQUIRE_RELEASE_ORDER: { type: 'boolean', defaultValue: true },
  WORKFLOW_AUTO_WORK_INSTRUCTIONS: { type: 'boolean', defaultValue: true },
  WORKFLOW_ENFORCED_SINCE: { type: 'datetime', defaultValue: null },
} as const satisfies Record<string, SettingDefinition>;

export type OperationalSetting = keyof typeof operationalSettings;

type KeysOfType<T extends OperationalSettingType> = {
  [K in OperationalSetting]: (typeof operationalSettings)[K]['type'] extends T ? K : never;
}[OperationalSetting];

export type IntegerSetting = KeysOfType<'integer'>;
export type BooleanSetting = KeysOfType<'boolean'>;
export type DatetimeSetting = KeysOfType<'datetime'>;

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?(Z|[+-]\d{2}:\d{2})$/;

function invalid(message: string): BadRequestException {
  return new BadRequestException({ code: 'SETTING_VALUE_INVALID', message });
}

export function isOperationalSetting(key: string): key is OperationalSetting {
  return Object.prototype.hasOwnProperty.call(operationalSettings, key);
}

export function settingNumber(key: IntegerSetting, stored?: string | null): number {
  const { defaultValue, minimum, maximum } = operationalSettings[key];
  if (stored === undefined || stored === null) return defaultValue;
  const value = Number(stored);
  if (!/^\d+$/.test(stored) || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw invalid(key + ': nhập số nguyên từ ' + minimum + ' đến ' + maximum + '.');
  }
  return value;
}

export function settingBoolean(key: BooleanSetting, stored?: string | null): boolean {
  if (stored === undefined || stored === null) return operationalSettings[key].defaultValue;
  if (stored === 'true') return true;
  if (stored === 'false') return false;
  throw invalid(key + ": chỉ nhận 'true' hoặc 'false'.");
}

export function settingDate(key: DatetimeSetting, stored?: string | null): Date | null {
  if (stored === undefined || stored === null || stored === '') return operationalSettings[key].defaultValue;
  const value = new Date(stored);
  if (!ISO_DATETIME.test(stored) || Number.isNaN(value.getTime())) {
    throw invalid(key + ': nhập thời điểm ISO-8601, ví dụ 2026-12-09T00:00:00.000Z.');
  }
  return value;
}

export function validateSettingValue(key: OperationalSetting, value: string): void {
  const definition: SettingDefinition = operationalSettings[key];
  if (definition.type === 'integer') settingNumber(key as IntegerSetting, value);
  else if (definition.type === 'boolean') settingBoolean(key as BooleanSetting, value);
  else settingDate(key as DatetimeSetting, value);
}

export function settingDefault(key: OperationalSetting): string {
  const definition: SettingDefinition = operationalSettings[key];
  return definition.defaultValue === null ? '' : String(definition.defaultValue);
}
```

Caller hiện có không phải đổi, vì tất cả đều truyền key số nguyên dạng literal:
- `gate-pass.service.ts`: `GATE_PASS_TTL_HOURS`
- `financial-report.service.ts`: `OVERDUE_DEBT_DAYS`
- `report-summary.service.ts`: `BILLING_FREE_STORAGE_DAYS`
- `work-queue.service.ts`: `GATE_IN_SLA_MINUTES`, `YARD_ASSIGN_SLA_MINUTES`

- [ ] **Step 4: Viết lại `setting.service.ts`**

```ts
// src/modules/settings/setting.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  isOperationalSetting,
  operationalSettings,
  settingDefault,
  validateSettingValue,
} from './operational-settings';

@Injectable()
export class SettingService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(icdId: string) {
    const rows = await this.prisma.icdSetting.findMany({
      where: { icdId },
      orderBy: { key: 'asc' },
      select: { key: true, value: true, valueType: true },
    });

    return {
      data: rows.map((row) => ({
        ...row,
        type: isOperationalSetting(row.key) ? operationalSettings[row.key].type : null,
      })),
    };
  }

  async reset(icdId: string, key: string) {
    if (key === 'FREE_STORAGE_DAYS') key = 'BILLING_FREE_STORAGE_DAYS';
    if (!isOperationalSetting(key)) {
      throw new BadRequestException('Chỉ có thể khôi phục cấu hình vận hành có giá trị mặc định.');
    }
    await this.prisma.icdSetting.deleteMany({ where: { icdId, key } });
    return { data: { key, value: settingDefault(key) } };
  }

  async update(icdId: string, key: string, value: string, updatedBy: string) {
    if (key === 'FREE_STORAGE_DAYS') key = 'BILLING_FREE_STORAGE_DAYS';
    if (isOperationalSetting(key)) validateSettingValue(key, value);
    return this.prisma.icdSetting.upsert({
      where: { icdId_key: { icdId, key } },
      create: { icdId, key, value, valueType: 'STRING', updatedBy },
      update: { value, updatedBy },
      select: { key: true, value: true, valueType: true, updatedAt: true },
    });
  }
}
```

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/settings`

Expected: `Tests: 10 passed, 10 total` (5 helper + 5 service).

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0. Nếu caller nào báo lỗi `settingNumber` thì nó đang truyền key không phải literal số nguyên; sửa thành literal key `IntegerSetting`.

File đã đổi:
- `src/modules/settings/operational-settings.ts`
- `src/modules/settings/operational-settings.spec.ts`
- `src/modules/settings/setting.service.ts`
- `src/modules/settings/setting.service.spec.ts`

---

## Task 3: Hằng số quyền, event, audit + seed

**Files:**
- Modify: `src/common/constants/permission-codes.constants.ts`
- Modify: `src/modules/containers/constants/container-event-types.constants.ts`
- Modify: `src/modules/audit/audit.constants.ts`
- Modify: `prisma/seed/data/permissions.data.ts`, `prisma/seed/data/role-permissions.data.ts`
- Test: `src/modules/workflow/workflow-shared-constants.spec.ts`

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/workflow/workflow-shared-constants.spec.ts
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import { CONTAINER_EVENT_TYPES } from '../containers/constants/container-event-types.constants';

describe('shared constants for the ContPark workflow', () => {
  it('declares the override permission, trouble case events and audit codes', () => {
    expect(PERMISSION_CODES.TROUBLE_GATE_OVERRIDE).toBe('trouble_gate.override');
    expect(CONTAINER_EVENT_TYPES.TROUBLE_CASE_OPENED).toBe('TROUBLE_CASE_OPENED');
    expect(CONTAINER_EVENT_TYPES.TROUBLE_CASE_OVERRIDDEN).toBe('TROUBLE_CASE_OVERRIDDEN');
    expect(CONTAINER_EVENT_TYPES.TROUBLE_CASE_RESOLVED).toBe('TROUBLE_CASE_RESOLVED');
    expect(AUDIT_ACTIONS.TROUBLE_CASE_OVERRIDE).toBe('TROUBLE_CASE_OVERRIDE');
    expect(AUDIT_ENTITY_TYPES.TROUBLE_CASE).toBe('TROUBLE_CASE');
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/workflow-shared-constants.spec.ts`

Expected: FAIL với `TS2339: Property 'TROUBLE_GATE_OVERRIDE' does not exist on type ...`.

- [ ] **Step 3: Thêm hằng số**

`src/common/constants/permission-codes.constants.ts`: thêm ngay sau dòng `  EDI_TEMPLATE_MANAGE: 'edi_template.manage',`:

```ts
  TROUBLE_GATE_OVERRIDE: 'trouble_gate.override',
```

`src/modules/containers/constants/container-event-types.constants.ts`: thêm ngay sau dòng `  WORK_INSTRUCTION_CANCELLED: 'WORK_INSTRUCTION_CANCELLED',`:

```ts
  TROUBLE_CASE_OPENED: 'TROUBLE_CASE_OPENED',
  TROUBLE_CASE_OVERRIDDEN: 'TROUBLE_CASE_OVERRIDDEN',
  TROUBLE_CASE_RESOLVED: 'TROUBLE_CASE_RESOLVED',
```

`src/modules/audit/audit.constants.ts`:
- Trong `AUDIT_ACTIONS`, sau dòng `  GATE_OUT_COMPLETED: 'GATE_OUT_COMPLETED',` thêm `  TROUBLE_CASE_OVERRIDE: 'TROUBLE_CASE_OVERRIDE',`.
- Trong `AUDIT_ENTITY_TYPES`, sau dòng `  GATE_PASS: 'GATE_PASS',` thêm `  TROUBLE_CASE: 'TROUBLE_CASE',`.

- [ ] **Step 4: Cập nhật seed**

`prisma/seed/data/permissions.data.ts`: thêm phần tử cuối mảng `permissions`, ngay trước `] as const;`:

```ts
  {
    code: PERMISSION_CODES.TROUBLE_GATE_OVERRIDE,
    name: 'Duyệt vượt Trouble Gate',
    description: 'Cho phép duyệt vượt các chốt kiểm soát có thể vượt tại Trouble Gate.',
  },
```

`prisma/seed/data/role-permissions.data.ts`: trong danh sách `[ROLE_CODES.MANAGER]`, sau dòng `    PERMISSION_CODES.EIR_READ,` thêm:

```ts
    PERMISSION_CODES.TROUBLE_GATE_OVERRIDE,
```

ADMIN dùng `Object.values(PERMISSION_CODES)` nên tự có quyền mới.

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/workflow-shared-constants.spec.ts`

Expected: `Tests: 1 passed, 1 total`

- [ ] **Step 6: Checkpoint**

Run:
- `pnpm --filter @icd/api typecheck`
- `grep -n "TROUBLE_GATE_OVERRIDE" apps/api/prisma/seed/data/permissions.data.ts apps/api/prisma/seed/data/role-permissions.data.ts`

Expected:
- Typecheck exit 0.
- `grep` in đúng 2 dòng: 1 trong `permissions.data.ts`, 1 trong `role-permissions.data.ts`.

File đã đổi:
- `permission-codes.constants.ts`
- `container-event-types.constants.ts`
- `audit.constants.ts`
- `permissions.data.ts`
- `role-permissions.data.ts`
- `workflow-shared-constants.spec.ts`

---

## Task 4: Hằng số, type workflow và `normalizePlate`

**Files:**
- Create: `src/modules/workflow/constants/checkpoint-codes.constants.ts`
- Create: `src/modules/workflow/types/checkpoint.types.ts`
- Create: `src/modules/workflow/utils/plate.util.ts`
- Test: `src/modules/workflow/constants/checkpoint-codes.constants.spec.ts`, `src/modules/workflow/utils/plate.util.spec.ts`

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/workflow/constants/checkpoint-codes.constants.spec.ts
import { CheckpointStage } from '../../../generated/prisma/client';
import type { CheckpointEvaluation, CheckpointFailure, TroubleCaseDto } from '../types/checkpoint.types';
import {
  CHECKPOINT_CODES,
  NON_OVERRIDABLE_CODES,
  STAGE_CHECKPOINT_CODES,
  WORKFLOW_ERROR_CODES,
} from './checkpoint-codes.constants';

describe('checkpoint codes', () => {
  it('uses the code itself as the value', () => {
    expect(Object.keys(CHECKPOINT_CODES)).toHaveLength(6);
    for (const [key, value] of Object.entries(CHECKPOINT_CODES)) expect(value).toBe(key);
    for (const [key, value] of Object.entries(WORKFLOW_ERROR_CODES)) expect(value).toBe(key);
  });

  it('marks only the operational hold as non-overridable', () => {
    expect(NON_OVERRIDABLE_CODES.has(CHECKPOINT_CODES.OPERATIONAL_HOLD)).toBe(true);
    expect(NON_OVERRIDABLE_CODES.has(CHECKPOINT_CODES.APPOINTMENT_MISSING)).toBe(false);
    expect(NON_OVERRIDABLE_CODES.size).toBe(1);
  });

  it('lists the codes evaluated at each stage', () => {
    expect(STAGE_CHECKPOINT_CODES[CheckpointStage.GATE_IN]).toEqual(['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW']);
    expect(STAGE_CHECKPOINT_CODES[CheckpointStage.GATE_PASS]).toEqual([
      'REPAIR_PENDING',
      'RELEASE_ORDER_MISSING',
      'OUTBOUND_APPOINTMENT_MISSING',
    ]);
    expect(STAGE_CHECKPOINT_CODES[CheckpointStage.GATE_OUT]).toEqual(['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW']);
  });

  it('keeps the shared types assignable to the HTTP contract', () => {
    const evaluation: CheckpointEvaluation = {
      stage: CheckpointStage.GATE_IN,
      results: [
        {
          stage: CheckpointStage.GATE_IN,
          code: CHECKPOINT_CODES.APPOINTMENT_MISSING,
          status: 'FAIL',
          message: 'Thiếu lịch hẹn.',
          overridable: true,
        },
      ],
      matchedAppointmentId: null,
    };
    const failure: CheckpointFailure = { code: 'APPOINTMENT_MISSING', message: 'x', overridable: true, troubleCaseId: null };
    const dto: TroubleCaseDto = {
      id: 'case-1',
      containerVisitId: 'visit-1',
      truckVisitId: null,
      stage: CheckpointStage.GATE_IN,
      checkpointCode: 'APPOINTMENT_MISSING',
      overridable: true,
      status: 'OPEN',
      detailJson: null,
      openedAt: '2026-12-09T00:00:00.000Z',
      openedBy: null,
      overriddenAt: null,
      overriddenBy: null,
      overrideReason: null,
      resolvedAt: null,
    };
    expect(evaluation.results).toHaveLength(1);
    expect(failure.troubleCaseId).toBeNull();
    expect(dto.status).toBe('OPEN');
  });
});
```

```ts
// src/modules/workflow/utils/plate.util.spec.ts
import { normalizePlate } from './plate.util';

describe('normalizePlate', () => {
  it.each([
    ['51C-123.45', '51C12345'],
    [' 51c 123.45 ', '51C12345'],
    ['29H1-999.99', '29H199999'],
    ['51C12345', '51C12345'],
  ])('normalizes %p to %p', (input, expected) => {
    expect(normalizePlate(input)).toBe(expected);
  });

  it.each([[null], [undefined], [''], [' - . ']])('returns null for %p', (input) => {
    expect(normalizePlate(input)).toBeNull();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/constants src/modules/workflow/utils`

Expected: FAIL với `Cannot find module './checkpoint-codes.constants'` và `Cannot find module './plate.util'`.

- [ ] **Step 3: Viết code**

```ts
// src/modules/workflow/constants/checkpoint-codes.constants.ts
import { CheckpointStage } from '../../../generated/prisma/client';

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

/** Các mã mà `CheckpointService.evaluate` có thể sinh ở từng stage. `OPERATIONAL_HOLD` không thuộc stage nào. */
export const STAGE_CHECKPOINT_CODES: Record<CheckpointStage, readonly CheckpointCode[]> = {
  [CheckpointStage.GATE_IN]: [CHECKPOINT_CODES.APPOINTMENT_MISSING, CHECKPOINT_CODES.APPOINTMENT_OUT_OF_WINDOW],
  [CheckpointStage.GATE_PASS]: [
    CHECKPOINT_CODES.REPAIR_PENDING,
    CHECKPOINT_CODES.RELEASE_ORDER_MISSING,
    CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING,
  ],
  [CheckpointStage.GATE_OUT]: [CHECKPOINT_CODES.APPOINTMENT_MISSING, CHECKPOINT_CODES.APPOINTMENT_OUT_OF_WINDOW],
};
```

```ts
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
```

```ts
// src/modules/workflow/utils/plate.util.ts
/** Chuẩn hoá biển số để so sánh: viết hoa, bỏ khoảng trắng, dấu chấm, gạch ngang. */
export function normalizePlate(plate: string | null | undefined): string | null {
  if (plate === null || plate === undefined) return null;
  const normalized = plate.toUpperCase().replace(/[\s.\-]/g, '');
  return normalized.length > 0 ? normalized : null;
}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/constants src/modules/workflow/utils`

Expected: `Tests: 12 passed, 12 total` (4 constants + 8 plate).

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0.

File đã đổi:
- `checkpoint-codes.constants.ts` (+ spec)
- `checkpoint.types.ts`
- `plate.util.ts` (+ spec)

---

## Task 5: `WorkflowSettingsService`

**Files:**
- Create: `src/modules/workflow/services/workflow-settings.service.ts`
- Test: `src/modules/workflow/services/workflow-settings.service.spec.ts`

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/workflow/services/workflow-settings.service.spec.ts
import { BadRequestException } from '@nestjs/common';
import { WORKFLOW_SETTING_KEYS, WorkflowSettingsService } from './workflow-settings.service';

function dbWith(rows: { key: string; value: string }[]) {
  return { icdSetting: { findMany: jest.fn().mockResolvedValue(rows) } };
}

describe('WorkflowSettingsService', () => {
  const service = new WorkflowSettingsService();

  it('returns the defaults when nothing is stored', async () => {
    const db = dbWith([]);
    await expect(service.get(db as never, 'icd-1')).resolves.toEqual({
      requireAppointmentIn: true,
      requireAppointmentOut: true,
      requireRepair: true,
      requireReleaseOrder: true,
      autoWorkInstructions: true,
      appointmentGraceMinutes: 60,
      enforcedSince: null,
    });
    expect(db.icdSetting.findMany).toHaveBeenCalledWith({
      where: { icdId: 'icd-1', key: { in: [...WORKFLOW_SETTING_KEYS] } },
      select: { key: true, value: true },
    });
  });

  it('parses stored values by type', async () => {
    const db = dbWith([
      { key: 'WORKFLOW_REQUIRE_APPOINTMENT_IN', value: 'false' },
      { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'false' },
      { key: 'APPOINTMENT_GRACE_MINUTES', value: '15' },
      { key: 'WORKFLOW_ENFORCED_SINCE', value: '2026-12-09T00:00:00.000Z' },
    ]);
    const settings = await service.get(db as never, 'icd-1');
    expect(settings.requireAppointmentIn).toBe(false);
    expect(settings.requireAppointmentOut).toBe(true);
    expect(settings.requireRepair).toBe(false);
    expect(settings.appointmentGraceMinutes).toBe(15);
    expect(settings.enforcedSince?.toISOString()).toBe('2026-12-09T00:00:00.000Z');
  });

  it('treats an empty enforced-since value as unset', async () => {
    const settings = await service.get(dbWith([{ key: 'WORKFLOW_ENFORCED_SINCE', value: '' }]) as never, 'icd-1');
    expect(settings.enforcedSince).toBeNull();
  });

  it('fails loudly on a corrupt stored value', async () => {
    await expect(
      service.get(dbWith([{ key: 'WORKFLOW_REQUIRE_REPAIR', value: 'maybe' }]) as never, 'icd-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/workflow-settings.service.spec.ts`

Expected: FAIL với `Cannot find module './workflow-settings.service'`.

- [ ] **Step 3: Viết service**

```ts
// src/modules/workflow/services/workflow-settings.service.ts
import { Injectable } from '@nestjs/common';
import { settingBoolean, settingDate, settingNumber } from '../../settings/operational-settings';
import type { WorkflowDb, WorkflowSettings } from '../types/checkpoint.types';

export const WORKFLOW_SETTING_KEYS = [
  'WORKFLOW_REQUIRE_APPOINTMENT_IN',
  'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
  'WORKFLOW_REQUIRE_REPAIR',
  'WORKFLOW_REQUIRE_RELEASE_ORDER',
  'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
  'APPOINTMENT_GRACE_MINUTES',
  'WORKFLOW_ENFORCED_SINCE',
] as const;

@Injectable()
export class WorkflowSettingsService {
  async get(db: WorkflowDb, icdId: string): Promise<WorkflowSettings> {
    const rows = await db.icdSetting.findMany({
      where: { icdId, key: { in: [...WORKFLOW_SETTING_KEYS] } },
      select: { key: true, value: true },
    });
    const stored = new Map(rows.map((row) => [row.key, row.value]));

    return {
      requireAppointmentIn: settingBoolean('WORKFLOW_REQUIRE_APPOINTMENT_IN', stored.get('WORKFLOW_REQUIRE_APPOINTMENT_IN')),
      requireAppointmentOut: settingBoolean(
        'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
        stored.get('WORKFLOW_REQUIRE_APPOINTMENT_OUT'),
      ),
      requireRepair: settingBoolean('WORKFLOW_REQUIRE_REPAIR', stored.get('WORKFLOW_REQUIRE_REPAIR')),
      requireReleaseOrder: settingBoolean('WORKFLOW_REQUIRE_RELEASE_ORDER', stored.get('WORKFLOW_REQUIRE_RELEASE_ORDER')),
      autoWorkInstructions: settingBoolean(
        'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
        stored.get('WORKFLOW_AUTO_WORK_INSTRUCTIONS'),
      ),
      appointmentGraceMinutes: settingNumber('APPOINTMENT_GRACE_MINUTES', stored.get('APPOINTMENT_GRACE_MINUTES')),
      enforcedSince: settingDate('WORKFLOW_ENFORCED_SINCE', stored.get('WORKFLOW_ENFORCED_SINCE')),
    };
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/workflow-settings.service.spec.ts`

Expected: `Tests: 4 passed, 4 total`

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0.

File đã đổi: `workflow-settings.service.ts` (+ spec).

---

## Task 6: `appointment-matcher` (`matchInbound`, `matchOutbound`)

**Quy tắc khớp**
- Cửa sổ hợp lệ của một lịch hẹn là `[slotStart − grace, slotEnd + grace]`.
- Nhiều ứng viên: ưu tiên lịch có `containerNumber` trùng đúng container, sau đó lịch có `slotStart` gần `now` nhất.
- `MATCHED`: có ít nhất một ứng viên trong cửa sổ.
- `OUT_OF_WINDOW`: có ứng viên nhưng tất cả nằm ngoài cửa sổ. `appointmentId` là ứng viên gần nhất.
- `MISSING`: không có ứng viên.
- Chỉ xét ứng viên trong phạm vi 24 giờ quanh cửa sổ (`APPOINTMENT_LOOKUP_HORIZON_MS`).

**Lịch vào (IN):**
- Khớp theo biển số đã chuẩn hoá của Truck Visit.
- `containerNumber` của lịch hẹn phải bằng container hoặc để trống.
- Nếu đã có lịch `CHECKED_IN` gắn với chính Truck Visit đó thì `MATCHED` ngay.

**Lịch ra (OUT):**
- Khớp theo container: `containerNumber` trùng, hoặc Release Order của lịch có item trỏ tới visit/container này.
- Biển số chỉ dùng để lọc khi cả lịch hẹn và Gate Pass đều có biển số.
- `checkWindow = false` (dùng ở GATE_PASS): chỉ cần có lịch chưa hết hạn (`slotEnd + grace ≥ now`).
- `checkWindow = true` (dùng ở GATE_OUT): phân loại như lịch vào.

**Files:**
- Create: `src/modules/workflow/services/appointment-matcher.ts`
- Test: `src/modules/workflow/services/appointment-matcher.spec.ts`

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/workflow/services/appointment-matcher.spec.ts
import { AppointmentDirection, AppointmentStatus } from '../../../generated/prisma/client';
import { matchInbound, matchOutbound, releaseItemFilter } from './appointment-matcher';

type Candidate = {
  id: string;
  slotStart: Date;
  slotEnd: Date;
  containerNumber: string | null;
  plateNumber: string | null;
};

const now = new Date('2026-12-09T08:00:00.000Z');
const at = (iso: string) => new Date(iso);

function candidate(id: string, start: string, end: string, extra: Partial<Candidate> = {}): Candidate {
  return { id, slotStart: at(start), slotEnd: at(end), containerNumber: null, plateNumber: '51C-123.45', ...extra };
}

function mockDb(options: { linked?: { id: string } | null; vehiclePlate?: string | null; candidates?: Candidate[] } = {}) {
  const vehiclePlate = options.vehiclePlate === undefined ? '51C 12345' : options.vehiclePlate;
  return {
    truckAppointment: {
      findFirst: jest.fn().mockResolvedValue(options.linked ?? null),
      findMany: jest.fn().mockResolvedValue(options.candidates ?? []),
    },
    truckVisit: {
      findFirst: jest.fn().mockResolvedValue(vehiclePlate === null ? null : { vehiclePlate }),
    },
  };
}

const inbound = { icdId: 'icd-1', truckVisitId: 'truck-1', containerNumber: 'MSCU1234565', now, graceMinutes: 60 };
const outbound = {
  icdId: 'icd-1',
  containerVisitId: 'visit-1',
  containerNumber: 'MSCU1234565',
  now,
  graceMinutes: 60,
  checkWindow: true,
};

describe('matchInbound', () => {
  it('is MISSING without a truck visit and does not query', async () => {
    const db = mockDb();
    await expect(matchInbound(db as never, { ...inbound, truckVisitId: undefined })).resolves.toEqual({
      status: 'MISSING',
      appointmentId: null,
    });
    expect(db.truckAppointment.findFirst).not.toHaveBeenCalled();
  });

  it('reuses the appointment already checked in for this truck visit', async () => {
    const db = mockDb({ linked: { id: 'appt-linked' } });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MATCHED', appointmentId: 'appt-linked' });
    expect(db.truckAppointment.findFirst).toHaveBeenCalledWith({
      where: {
        siteId: 'icd-1',
        direction: AppointmentDirection.IN,
        truckVisitId: 'truck-1',
        status: AppointmentStatus.CHECKED_IN,
      },
      select: { id: true },
    });
    expect(db.truckAppointment.findMany).not.toHaveBeenCalled();
  });

  it('matches an in-window appointment by normalized plate', async () => {
    const db = mockDb({ candidates: [candidate('appt-1', '2026-12-09T08:30:00.000Z', '2026-12-09T09:00:00.000Z')] });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MATCHED', appointmentId: 'appt-1' });
    const where = db.truckAppointment.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ siteId: 'icd-1', direction: AppointmentDirection.IN, plateNumber: { not: null } });
    expect(where.slotStart.lte.toISOString()).toBe('2026-12-10T09:00:00.000Z');
    expect(where.slotEnd.gte.toISOString()).toBe('2026-12-08T07:00:00.000Z');
  });

  it('prefers the appointment booked for this exact container', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-any', '2026-12-09T08:00:00.000Z', '2026-12-09T08:30:00.000Z'),
        candidate('appt-exact', '2026-12-09T08:45:00.000Z', '2026-12-09T09:15:00.000Z', { containerNumber: 'MSCU1234565' }),
      ],
    });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MATCHED', appointmentId: 'appt-exact' });
  });

  it('reports OUT_OF_WINDOW with the nearest candidate', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-far', '2026-12-09T20:00:00.000Z', '2026-12-09T21:00:00.000Z'),
        candidate('appt-near', '2026-12-09T11:00:00.000Z', '2026-12-09T12:00:00.000Z'),
      ],
    });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({
      status: 'OUT_OF_WINDOW',
      appointmentId: 'appt-near',
    });
  });

  it('ignores appointments for another plate', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-other', '2026-12-09T08:00:00.000Z', '2026-12-09T09:00:00.000Z', { plateNumber: '29H-999.99' }),
      ],
    });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MISSING', appointmentId: null });
  });

  it('is MISSING when the truck visit cannot be found', async () => {
    const db = mockDb({ vehiclePlate: null });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MISSING', appointmentId: null });
    expect(db.truckAppointment.findMany).not.toHaveBeenCalled();
  });
});

describe('matchOutbound', () => {
  it('only needs an unexpired appointment when the window is not checked', async () => {
    const db = mockDb({ candidates: [candidate('appt-out', '2026-12-10T08:00:00.000Z', '2026-12-10T09:00:00.000Z')] });
    await expect(matchOutbound(db as never, { ...outbound, checkWindow: false })).resolves.toEqual({
      status: 'MATCHED',
      appointmentId: 'appt-out',
    });
    const where = db.truckAppointment.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      siteId: 'icd-1',
      direction: AppointmentDirection.OUT,
      OR: [
        { containerNumber: 'MSCU1234565' },
        { releaseOrder: { siteId: 'icd-1', items: { some: releaseItemFilter('visit-1', 'MSCU1234565') } } },
      ],
    });
    expect(where.slotEnd.gte.toISOString()).toBe('2026-12-09T07:00:00.000Z');
  });

  it('is MISSING without candidates', async () => {
    await expect(matchOutbound(mockDb() as never, { ...outbound, checkWindow: false })).resolves.toEqual({
      status: 'MISSING',
      appointmentId: null,
    });
  });

  it('classifies a late truck as OUT_OF_WINDOW when the window is checked', async () => {
    const db = mockDb({ candidates: [candidate('appt-late', '2026-12-09T04:00:00.000Z', '2026-12-09T05:00:00.000Z')] });
    await expect(matchOutbound(db as never, outbound)).resolves.toEqual({
      status: 'OUT_OF_WINDOW',
      appointmentId: 'appt-late',
    });
    expect(db.truckAppointment.findMany.mock.calls[0][0].where.slotEnd.gte.toISOString()).toBe(
      '2026-12-08T07:00:00.000Z',
    );
  });

  it('filters by gate pass plate only when both plates exist', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-other', '2026-12-09T08:00:00.000Z', '2026-12-09T09:00:00.000Z', { plateNumber: '29H-999.99' }),
        candidate('appt-noplate', '2026-12-09T08:10:00.000Z', '2026-12-09T09:10:00.000Z', { plateNumber: null }),
      ],
    });
    await expect(matchOutbound(db as never, { ...outbound, gatePassPlate: '51C-123.45' })).resolves.toEqual({
      status: 'MATCHED',
      appointmentId: 'appt-noplate',
    });
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/appointment-matcher.spec.ts`

Expected: FAIL với `Cannot find module './appointment-matcher'`.

- [ ] **Step 3: Viết matcher**

```ts
// src/modules/workflow/services/appointment-matcher.ts
import {
  AppointmentDirection,
  AppointmentStatus,
  ReleaseOrderItemStatus,
  type Prisma,
} from '../../../generated/prisma/client';
import type { AppointmentMatch, WorkflowDb } from '../types/checkpoint.types';
import { normalizePlate } from '../utils/plate.util';

export const MINUTE_MS = 60_000;
export const APPOINTMENT_LOOKUP_HORIZON_MS = 24 * 60 * MINUTE_MS;
export const OPEN_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.BOOKED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
];

export type MatchInboundArgs = {
  icdId: string;
  truckVisitId?: string;
  containerNumber: string;
  now: Date;
  graceMinutes: number;
};

export type MatchOutboundArgs = {
  icdId: string;
  containerVisitId: string;
  containerNumber: string;
  now: Date;
  graceMinutes: number;
  checkWindow: boolean;
  gatePassPlate?: string | null;
};

const CANDIDATE_SELECT = {
  id: true,
  slotStart: true,
  slotEnd: true,
  containerNumber: true,
  plateNumber: true,
} satisfies Prisma.TruckAppointmentSelect;

type Candidate = Prisma.TruckAppointmentGetPayload<{ select: typeof CANDIDATE_SELECT }>;

/** Item Release Order trỏ tới visit này, hoặc chưa gắn visit nhưng ghi đúng số container. */
export function releaseItemFilter(containerVisitId: string, containerNumber: string): Prisma.ReleaseOrderItemWhereInput {
  return {
    status: { in: [ReleaseOrderItemStatus.PENDING, ReleaseOrderItemStatus.MATCHED] },
    OR: [{ containerVisitId }, { containerVisitId: null, containerNumber }],
  };
}

function missing(): AppointmentMatch {
  return { status: 'MISSING', appointmentId: null };
}

function inWindow(candidate: Candidate, now: Date, graceMinutes: number): boolean {
  const graceMs = graceMinutes * MINUTE_MS;
  const time = now.getTime();
  return candidate.slotStart.getTime() - graceMs <= time && time <= candidate.slotEnd.getTime() + graceMs;
}

function pickBest(candidates: Candidate[], containerNumber: string, now: Date): Candidate | null {
  let best: Candidate | null = null;
  for (const current of candidates) {
    if (best === null) {
      best = current;
      continue;
    }
    const currentExact = current.containerNumber === containerNumber;
    const bestExact = best.containerNumber === containerNumber;
    if (currentExact !== bestExact) {
      if (currentExact) best = current;
      continue;
    }
    const currentDistance = Math.abs(current.slotStart.getTime() - now.getTime());
    const bestDistance = Math.abs(best.slotStart.getTime() - now.getTime());
    if (currentDistance < bestDistance) best = current;
  }
  return best;
}

function classify(candidates: Candidate[], containerNumber: string, now: Date, graceMinutes: number): AppointmentMatch {
  const matched = pickBest(
    candidates.filter((candidate) => inWindow(candidate, now, graceMinutes)),
    containerNumber,
    now,
  );
  if (matched) return { status: 'MATCHED', appointmentId: matched.id };
  const nearest = pickBest(candidates, containerNumber, now);
  if (nearest) return { status: 'OUT_OF_WINDOW', appointmentId: nearest.id };
  return missing();
}

export async function matchInbound(db: WorkflowDb, args: MatchInboundArgs): Promise<AppointmentMatch> {
  if (!args.truckVisitId) return missing();

  const linked = await db.truckAppointment.findFirst({
    where: {
      siteId: args.icdId,
      direction: AppointmentDirection.IN,
      truckVisitId: args.truckVisitId,
      status: AppointmentStatus.CHECKED_IN,
    },
    select: { id: true },
  });
  if (linked) return { status: 'MATCHED', appointmentId: linked.id };

  const truck = await db.truckVisit.findFirst({
    where: { id: args.truckVisitId, icdId: args.icdId },
    select: { vehiclePlate: true },
  });
  const plate = normalizePlate(truck?.vehiclePlate);
  if (!plate) return missing();

  const graceMs = args.graceMinutes * MINUTE_MS;
  const candidates = await db.truckAppointment.findMany({
    where: {
      siteId: args.icdId,
      direction: AppointmentDirection.IN,
      status: { in: OPEN_APPOINTMENT_STATUSES },
      plateNumber: { not: null },
      AND: [
        { OR: [{ truckVisitId: null }, { truckVisitId: args.truckVisitId }] },
        { OR: [{ containerNumber: null }, { containerNumber: args.containerNumber }] },
      ],
      slotStart: { lte: new Date(args.now.getTime() + graceMs + APPOINTMENT_LOOKUP_HORIZON_MS) },
      slotEnd: { gte: new Date(args.now.getTime() - graceMs - APPOINTMENT_LOOKUP_HORIZON_MS) },
    },
    select: CANDIDATE_SELECT,
    orderBy: { slotStart: 'asc' },
  });

  return classify(
    candidates.filter((candidate) => normalizePlate(candidate.plateNumber) === plate),
    args.containerNumber,
    args.now,
    args.graceMinutes,
  );
}

export async function matchOutbound(db: WorkflowDb, args: MatchOutboundArgs): Promise<AppointmentMatch> {
  const graceMs = args.graceMinutes * MINUTE_MS;
  const horizonMs = args.checkWindow ? APPOINTMENT_LOOKUP_HORIZON_MS : 0;
  const candidates = await db.truckAppointment.findMany({
    where: {
      siteId: args.icdId,
      direction: AppointmentDirection.OUT,
      status: { in: OPEN_APPOINTMENT_STATUSES },
      slotEnd: { gte: new Date(args.now.getTime() - graceMs - horizonMs) },
      OR: [
        { containerNumber: args.containerNumber },
        {
          releaseOrder: {
            siteId: args.icdId,
            items: { some: releaseItemFilter(args.containerVisitId, args.containerNumber) },
          },
        },
      ],
    },
    select: CANDIDATE_SELECT,
    orderBy: { slotStart: 'asc' },
  });

  const gatePassPlate = normalizePlate(args.gatePassPlate);
  const eligible = gatePassPlate
    ? candidates.filter((candidate) => {
        const plate = normalizePlate(candidate.plateNumber);
        return plate === null || plate === gatePassPlate;
      })
    : candidates;

  if (!args.checkWindow) {
    const best = pickBest(eligible, args.containerNumber, args.now);
    return best ? { status: 'MATCHED', appointmentId: best.id } : missing();
  }
  return classify(eligible, args.containerNumber, args.now, args.graceMinutes);
}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/appointment-matcher.spec.ts`

Expected: `Tests: 11 passed, 11 total`

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0.

File đã đổi: `appointment-matcher.ts` (+ spec).

---

## Task 7: `TroubleCaseService` lõi

Task này viết các phần dùng trong transaction:
- `toDto`
- `openInTx`: idempotent, mỗi (visit, stage, code) chỉ có một case OPEN.
- `resolveInTx`: theo id hoặc theo bộ lọc; trả về số case đã đóng.
- `syncTroubleGate`: `troubleGateAt` được đặt khi còn case OPEN, và được xoá khi hết case OPEN **và** không còn giữ hàng ACTIVE. Điều kiện giữ hàng bảo vệ các visit cũ đã vào Trouble Gate vì giữ hàng trước khi có Trouble Case.
- `findOpenByVisitIds`

`override` / `recheck` được thêm ở Task 10.

**Files:**
- Create: `src/modules/workflow/services/trouble-case.service.ts`
- Test: `src/modules/workflow/services/trouble-case.service.spec.ts`

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/workflow/services/trouble-case.service.spec.ts
import { CheckpointStage, Prisma, TroubleCaseStatus } from '../../../generated/prisma/client';
import { TroubleCaseService, type OpenTroubleCaseInput, type TroubleCaseRow } from './trouble-case.service';

const openedAt = new Date('2026-12-09T01:00:00.000Z');

function caseRow(overrides: Partial<TroubleCaseRow> = {}): TroubleCaseRow {
  return {
    id: 'case-1',
    containerVisitId: 'visit-1',
    truckVisitId: 'truck-1',
    stage: CheckpointStage.GATE_IN,
    checkpointCode: 'APPOINTMENT_MISSING',
    overridable: true,
    status: TroubleCaseStatus.OPEN,
    detailJson: { message: 'Thiếu lịch hẹn.' },
    openedAt,
    overriddenAt: null,
    overrideReason: null,
    resolvedAt: null,
    openedBy: { id: 'user-1', name: 'Nguyễn Văn A' },
    overriddenBy: null,
    ...overrides,
  };
}

function setup() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    troubleCase: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    containerVisit: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    operationalHold: { count: jest.fn().mockResolvedValue(0) },
  };
  const prisma = { $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)) };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new TroubleCaseService(prisma as never, events as never, audit as never);
  return { tx, prisma, events, audit, service };
}

const input: OpenTroubleCaseInput = {
  siteId: 'icd-1',
  containerVisitId: 'visit-1',
  truckVisitId: 'truck-1',
  stage: CheckpointStage.GATE_IN,
  checkpointCode: 'APPOINTMENT_MISSING',
  overridable: true,
};

describe('TroubleCaseService core', () => {
  it('maps a row to the HTTP DTO', () => {
    const { service } = setup();
    const row = caseRow({
      overriddenAt: new Date('2026-12-09T02:00:00.000Z'),
      overriddenBy: { id: 'user-2', name: 'Trần Thị B' },
      overrideReason: 'Khách hàng xác nhận qua điện thoại',
    });
    expect(service.toDto(row)).toEqual({
      id: 'case-1',
      containerVisitId: 'visit-1',
      truckVisitId: 'truck-1',
      stage: 'GATE_IN',
      checkpointCode: 'APPOINTMENT_MISSING',
      overridable: true,
      status: 'OPEN',
      detailJson: { message: 'Thiếu lịch hẹn.' },
      openedAt: '2026-12-09T01:00:00.000Z',
      openedBy: { id: 'user-1', fullName: 'Nguyễn Văn A' },
      overriddenAt: '2026-12-09T02:00:00.000Z',
      overriddenBy: { id: 'user-2', fullName: 'Trần Thị B' },
      overrideReason: 'Khách hàng xác nhận qua điện thoại',
      resolvedAt: null,
    });
  });

  it('reuses the open case for the same visit, stage and code', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.findFirst.mockResolvedValue(caseRow());
    const dto = await service.openInTx(tx as never, { ...input, detailJson: { message: 'x' } }, 'user-1');
    expect(dto.id).toBe('case-1');
    expect(tx.troubleCase.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: 'visit-1', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', status: 'OPEN' },
      }),
    );
    expect(tx.troubleCase.create).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('opens a new case and records TROUBLE_CASE_OPENED', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.create.mockResolvedValue(caseRow({ id: 'case-new', detailJson: null }));
    const dto = await service.openInTx(tx as never, input, 'user-1');
    expect(dto.id).toBe('case-new');
    expect(tx.troubleCase.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          siteId: 'icd-1',
          containerVisitId: 'visit-1',
          truckVisitId: 'truck-1',
          stage: 'GATE_IN',
          checkpointCode: 'APPOINTMENT_MISSING',
          overridable: true,
          detailJson: Prisma.JsonNull,
          openedById: 'user-1',
        },
      }),
    );
    expect(events.record).toHaveBeenCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_CASE_OPENED',
      actorUserId: 'user-1',
      referenceType: 'trouble_case',
      referenceId: 'case-new',
      metadataJson: { stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', overridable: true },
    });
  });

  it('resolves cases matching a filter as SYSTEM', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.findMany.mockResolvedValue([
      { id: 'case-1', containerVisitId: 'visit-1', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', status: 'OPEN' },
      { id: 'case-2', containerVisitId: 'visit-1', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING', status: 'OVERRIDDEN' },
    ]);
    await expect(
      service.resolveInTx(
        tx as never,
        { containerVisitId: 'visit-1', stage: CheckpointStage.GATE_IN, codes: ['APPOINTMENT_MISSING'] },
        null,
      ),
    ).resolves.toBe(2);
    expect(tx.troubleCase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          containerVisitId: 'visit-1',
          status: { in: ['OPEN', 'OVERRIDDEN'] },
          stage: 'GATE_IN',
          checkpointCode: { in: ['APPOINTMENT_MISSING'] },
        },
      }),
    );
    expect(tx.troubleCase.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['case-1', 'case-2'] } },
      data: { status: 'RESOLVED', resolvedAt: expect.any(Date), resolvedById: null },
    });
    expect(events.record).toHaveBeenCalledTimes(2);
    expect(events.record).toHaveBeenLastCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_CASE_RESOLVED',
      referenceType: 'trouble_case',
      referenceId: 'case-2',
      metadataJson: {
        stage: 'GATE_IN',
        checkpointCode: 'APPOINTMENT_MISSING',
        previousStatus: 'OVERRIDDEN',
        resolvedBy: 'SYSTEM',
      },
    });
  });

  it('resolves a single case by id on behalf of a user', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.findMany.mockResolvedValue([
      { id: 'case-1', containerVisitId: 'visit-1', stage: 'GATE_PASS', checkpointCode: 'REPAIR_PENDING', status: 'OPEN' },
    ]);
    await expect(service.resolveInTx(tx as never, 'case-1', 'user-9')).resolves.toBe(1);
    expect(tx.troubleCase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'case-1', status: { in: ['OPEN', 'OVERRIDDEN'] } } }),
    );
    expect(tx.troubleCase.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['case-1'] } },
      data: { status: 'RESOLVED', resolvedAt: expect.any(Date), resolvedById: 'user-9' },
    });
    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ actorUserId: 'user-9', metadataJson: expect.objectContaining({ resolvedBy: 'USER' }) }),
    );
  });

  it('does not write when nothing matches', async () => {
    const { tx, events, service } = setup();
    await expect(service.resolveInTx(tx as never, { containerVisitId: 'visit-1', codes: [] }, null)).resolves.toBe(0);
    expect(tx.troubleCase.updateMany).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('puts the visit into Trouble Gate while a case is open', async () => {
    const { tx, events, service } = setup();
    tx.troubleCase.count.mockResolvedValue(2);
    await expect(service.syncTroubleGate(tx as never, 'visit-1', 'user-1')).resolves.toBe(true);
    expect(tx.troubleCase.count).toHaveBeenCalledWith({ where: { containerVisitId: 'visit-1', status: 'OPEN' } });
    expect(tx.containerVisit.updateMany).toHaveBeenCalledWith({
      where: { id: 'visit-1', troubleGateAt: null },
      data: { troubleGateAt: expect.any(Date) },
    });
    expect(events.record).not.toHaveBeenCalled();
  });

  it('clears Trouble Gate once no case is open and no hold is active', async () => {
    const { tx, events, service } = setup();
    tx.containerVisit.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.syncTroubleGate(tx as never, 'visit-1', 'user-1')).resolves.toBe(false);
    expect(tx.containerVisit.updateMany).toHaveBeenCalledWith({
      where: { id: 'visit-1', troubleGateAt: { not: null } },
      data: { troubleGateAt: null },
    });
    expect(events.record).toHaveBeenCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_GATE_CLEARED',
      actorUserId: 'user-1',
      note: 'Tự động rời Trouble Gate: không còn Trouble Case mở.',
    });
  });

  it('keeps a legacy Trouble Gate while an operational hold is active', async () => {
    const { tx, events, service } = setup();
    tx.operationalHold.count.mockResolvedValue(1);
    await expect(service.syncTroubleGate(tx as never, 'visit-1', null)).resolves.toBe(false);
    expect(tx.operationalHold.count).toHaveBeenCalledWith({ where: { containerVisitId: 'visit-1', status: 'ACTIVE' } });
    expect(tx.containerVisit.updateMany).not.toHaveBeenCalled();
    expect(events.record).not.toHaveBeenCalled();
  });

  it('groups open cases by visit', async () => {
    const { tx, service } = setup();
    await expect(service.findOpenByVisitIds(tx as never, [])).resolves.toEqual(new Map());
    expect(tx.troubleCase.findMany).not.toHaveBeenCalled();

    tx.troubleCase.findMany.mockResolvedValue([
      caseRow({ id: 'case-1' }),
      caseRow({ id: 'case-2', checkpointCode: 'APPOINTMENT_OUT_OF_WINDOW' }),
      caseRow({ id: 'case-3', containerVisitId: 'visit-2' }),
    ]);
    const grouped = await service.findOpenByVisitIds(tx as never, ['visit-1', 'visit-2', 'visit-3']);
    expect(tx.troubleCase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: { in: ['visit-1', 'visit-2', 'visit-3'] }, status: 'OPEN' },
        orderBy: { openedAt: 'asc' },
      }),
    );
    expect(grouped.get('visit-1')?.map((dto) => dto.id)).toEqual(['case-1', 'case-2']);
    expect(grouped.get('visit-2')?.map((dto) => dto.id)).toEqual(['case-3']);
    expect(grouped.has('visit-3')).toBe(false);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/trouble-case.service.spec.ts`

Expected: FAIL với `Cannot find module './trouble-case.service'`.

- [ ] **Step 3: Viết service**

```ts
// src/modules/workflow/services/trouble-case.service.ts
import { Injectable } from '@nestjs/common';
import {
  OperationalHoldStatus,
  Prisma,
  TroubleCaseStatus,
  type CheckpointStage,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import type { TroubleCaseDto, WorkflowDb } from '../types/checkpoint.types';

export const TROUBLE_CASE_DTO_SELECT = {
  id: true,
  containerVisitId: true,
  truckVisitId: true,
  stage: true,
  checkpointCode: true,
  overridable: true,
  status: true,
  detailJson: true,
  openedAt: true,
  overriddenAt: true,
  overrideReason: true,
  resolvedAt: true,
  openedBy: { select: { id: true, name: true } },
  overriddenBy: { select: { id: true, name: true } },
} satisfies Prisma.TroubleCaseSelect;

export type TroubleCaseRow = Prisma.TroubleCaseGetPayload<{ select: typeof TROUBLE_CASE_DTO_SELECT }>;

export type OpenTroubleCaseInput = {
  siteId: string;
  containerVisitId: string;
  truckVisitId?: string | null;
  stage: CheckpointStage;
  checkpointCode: string;
  overridable: boolean;
  detailJson?: Prisma.InputJsonObject;
};

export type ResolveTroubleCaseFilter = {
  containerVisitId: string;
  stage?: CheckpointStage;
  codes?: readonly string[];
  statuses?: TroubleCaseStatus[];
};

const UNRESOLVED_STATUSES: TroubleCaseStatus[] = [TroubleCaseStatus.OPEN, TroubleCaseStatus.OVERRIDDEN];

@Injectable()
export class TroubleCaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventService: ContainerEventService,
    private readonly auditService: AuditService,
  ) {}

  toDto(row: TroubleCaseRow): TroubleCaseDto {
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
      openedBy: { id: row.openedBy.id, fullName: row.openedBy.name },
      overriddenAt: row.overriddenAt ? row.overriddenAt.toISOString() : null,
      overriddenBy: row.overriddenBy ? { id: row.overriddenBy.id, fullName: row.overriddenBy.name } : null,
      overrideReason: row.overrideReason,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    };
  }

  async openInTx(tx: WorkflowDb, input: OpenTroubleCaseInput, actorId: string): Promise<TroubleCaseDto> {
    const existing = await tx.troubleCase.findFirst({
      where: {
        containerVisitId: input.containerVisitId,
        stage: input.stage,
        checkpointCode: input.checkpointCode,
        status: TroubleCaseStatus.OPEN,
      },
      select: TROUBLE_CASE_DTO_SELECT,
    });
    if (existing) return this.toDto(existing);

    const created = await tx.troubleCase.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        truckVisitId: input.truckVisitId ?? null,
        stage: input.stage,
        checkpointCode: input.checkpointCode,
        overridable: input.overridable,
        detailJson: input.detailJson ?? Prisma.JsonNull,
        openedById: actorId,
      },
      select: TROUBLE_CASE_DTO_SELECT,
    });

    await this.eventService.record(tx, {
      containerVisitId: input.containerVisitId,
      eventType: CONTAINER_EVENT_TYPES.TROUBLE_CASE_OPENED,
      actorUserId: actorId,
      referenceType: 'trouble_case',
      referenceId: created.id,
      metadataJson: { stage: input.stage, checkpointCode: input.checkpointCode, overridable: input.overridable },
    });

    return this.toDto(created);
  }

  async resolveInTx(
    tx: WorkflowDb,
    target: string | ResolveTroubleCaseFilter,
    actorId: string | null,
  ): Promise<number> {
    const where: Prisma.TroubleCaseWhereInput =
      typeof target === 'string'
        ? { id: target, status: { in: UNRESOLVED_STATUSES } }
        : {
            containerVisitId: target.containerVisitId,
            status: { in: target.statuses ?? UNRESOLVED_STATUSES },
            ...(target.stage ? { stage: target.stage } : {}),
            ...(target.codes ? { checkpointCode: { in: [...target.codes] } } : {}),
          };

    const cases = await tx.troubleCase.findMany({
      where,
      select: { id: true, containerVisitId: true, stage: true, checkpointCode: true, status: true },
    });
    if (cases.length === 0) return 0;

    await tx.troubleCase.updateMany({
      where: { id: { in: cases.map((item) => item.id) } },
      data: { status: TroubleCaseStatus.RESOLVED, resolvedAt: new Date(), resolvedById: actorId },
    });

    for (const item of cases) {
      await this.eventService.record(tx, {
        containerVisitId: item.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_CASE_RESOLVED,
        ...(actorId ? { actorUserId: actorId } : {}),
        referenceType: 'trouble_case',
        referenceId: item.id,
        metadataJson: {
          stage: item.stage,
          checkpointCode: item.checkpointCode,
          previousStatus: item.status,
          resolvedBy: actorId ? 'USER' : 'SYSTEM',
        },
      });
    }
    return cases.length;
  }

  /** Đồng bộ `troubleGateAt` với số Trouble Case OPEN. Trả về `true` nếu visit đang ở Trouble Gate vì case mở. */
  async syncTroubleGate(tx: WorkflowDb, containerVisitId: string, actorId: string | null): Promise<boolean> {
    const openCount = await tx.troubleCase.count({
      where: { containerVisitId, status: TroubleCaseStatus.OPEN },
    });
    if (openCount > 0) {
      await tx.containerVisit.updateMany({
        where: { id: containerVisitId, troubleGateAt: null },
        data: { troubleGateAt: new Date() },
      });
      return true;
    }

    const activeHolds = await tx.operationalHold.count({
      where: { containerVisitId, status: OperationalHoldStatus.ACTIVE },
    });
    if (activeHolds > 0) return false;

    const cleared = await tx.containerVisit.updateMany({
      where: { id: containerVisitId, troubleGateAt: { not: null } },
      data: { troubleGateAt: null },
    });
    if (cleared.count > 0) {
      await this.eventService.record(tx, {
        containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_CLEARED,
        ...(actorId ? { actorUserId: actorId } : {}),
        note: 'Tự động rời Trouble Gate: không còn Trouble Case mở.',
      });
    }
    return false;
  }

  async findOpenByVisitIds(db: WorkflowDb, containerVisitIds: string[]): Promise<Map<string, TroubleCaseDto[]>> {
    const grouped = new Map<string, TroubleCaseDto[]>();
    if (containerVisitIds.length === 0) return grouped;

    const rows = await db.troubleCase.findMany({
      where: { containerVisitId: { in: containerVisitIds }, status: TroubleCaseStatus.OPEN },
      select: TROUBLE_CASE_DTO_SELECT,
      orderBy: { openedAt: 'asc' },
    });
    for (const row of rows) {
      const list = grouped.get(row.containerVisitId) ?? [];
      list.push(this.toDto(row));
      grouped.set(row.containerVisitId, list);
    }
    return grouped;
  }
}
```

> Ghi chú: `prisma` và `auditService` sẽ được dùng ở Task 10 (`override`, `recheck`). tsconfig không bật `noUnusedLocals` nên khai báo trước không lỗi.

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/trouble-case.service.spec.ts`

Expected: `Tests: 10 passed, 10 total`

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0.

File đã đổi: `trouble-case.service.ts` (+ spec).

---

## Task 8: `CheckpointService.evaluate`

**Quy tắc `evaluate`** (chỉ đọc, không ghi DB):
- Visit không thuộc ICD → 404 `CONTAINER_VISIT_NOT_FOUND`.
- Visit có `createdAt < WORKFLOW_ENFORCED_SINCE` → mọi chốt `SKIPPED` (miễn trừ dữ liệu cũ).
- Chốt bị tắt trong setting → `SKIPPED`.
- Chốt không đạt:
  - có case OVERRIDDEN cùng code ở stage này → `OVERRIDDEN` (kèm `troubleCaseId`);
  - ngược lại → `FAIL` (kèm `troubleCaseId` nếu đã có case OPEN).
- Mã kết quả lịch hẹn:
  - `APPOINTMENT_OUT_OF_WINDOW` chỉ khi chốt đang bật và matcher trả `OUT_OF_WINDOW`;
  - mọi trường hợp khác là `APPOINTMENT_MISSING`.
- `matchedAppointmentId`:
  - GATE_IN / GATE_OUT: id lịch khi `MATCHED`, hoặc khi `OUT_OF_WINDOW` mà kết quả là `OVERRIDDEN`/`SKIPPED`;
  - GATE_PASS: id lịch OUT khi `MATCHED`.
- Container `EXPORT` luôn `PASS` ở chốt Release Order.

**Files:**
- Create: `src/modules/workflow/services/checkpoint.service.ts`
- Test: `src/modules/workflow/services/checkpoint.service.spec.ts`

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/workflow/services/checkpoint.service.spec.ts
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  CheckpointStage,
  ContainerCategory,
  ContainerRepairStatus,
  ContainerVisitStatus,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { WorkflowSettings } from '../types/checkpoint.types';
import { matchInbound, matchOutbound } from './appointment-matcher';
import { CheckpointService } from './checkpoint.service';

jest.mock('./appointment-matcher', () => ({
  ...jest.requireActual('./appointment-matcher'),
  matchInbound: jest.fn(),
  matchOutbound: jest.fn(),
}));

const mockedMatchInbound = jest.mocked(matchInbound);
const mockedMatchOutbound = jest.mocked(matchOutbound);

const now = new Date('2026-12-09T08:00:00.000Z');
const actor = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;
const ctx = { icdId: 'icd-1', containerVisitId: 'visit-1', truckVisitId: 'truck-1', now };

const defaultSettings: WorkflowSettings = {
  requireAppointmentIn: true,
  requireAppointmentOut: true,
  requireRepair: true,
  requireReleaseOrder: true,
  autoWorkInstructions: true,
  appointmentGraceMinutes: 60,
  enforcedSince: null,
};

type CaseSnapshot = { id: string; checkpointCode: string; status: TroubleCaseStatus };

function setup(
  options: {
    settings?: Partial<WorkflowSettings>;
    visit?: Record<string, unknown> | null;
    cases?: CaseSnapshot[];
    releaseItem?: { id: string } | null;
    validPasses?: number;
  } = {},
) {
  const visit =
    options.visit === null
      ? null
      : {
          id: 'visit-1',
          state: ContainerVisitStatus.AUTHORIZED,
          createdAt: new Date('2026-12-09T07:00:00.000Z'),
          category: ContainerCategory.IMPORT,
          repairStatus: null,
          container: { containerNumber: 'MSCU1234565' },
          ...options.visit,
        };
  const db = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    containerVisit: { findFirst: jest.fn().mockResolvedValue(visit) },
    troubleCase: { findMany: jest.fn().mockResolvedValue(options.cases ?? []) },
    releaseOrderItem: {
      findFirst: jest.fn().mockResolvedValue(options.releaseItem === undefined ? { id: 'item-1' } : options.releaseItem),
    },
    gatePass: {
      findFirst: jest.fn().mockResolvedValue({ vehiclePlate: '51C-123.45' }),
      count: jest.fn().mockResolvedValue(options.validPasses ?? 0),
    },
  };
  const prisma = { $transaction: jest.fn((callback: (tx: typeof db) => unknown) => callback(db)) };
  const settings = { get: jest.fn().mockResolvedValue({ ...defaultSettings, ...options.settings }) };
  const troubleCases = {
    openInTx: jest.fn((_tx: unknown, input: { checkpointCode: string }) =>
      Promise.resolve({ id: `case-${input.checkpointCode}` }),
    ),
    resolveInTx: jest.fn().mockResolvedValue(0),
    syncTroubleGate: jest.fn().mockResolvedValue(false),
  };
  const service = new CheckpointService(prisma as never, settings as never, troubleCases as never);
  return { db, prisma, settings, troubleCases, service };
}

beforeEach(() => {
  mockedMatchInbound.mockReset().mockResolvedValue({ status: 'MATCHED', appointmentId: 'appt-in' });
  mockedMatchOutbound.mockReset().mockResolvedValue({ status: 'MATCHED', appointmentId: 'appt-out' });
});

describe('CheckpointService.evaluate', () => {
  it('passes GATE_IN with the matched appointment', async () => {
    const { db, service } = setup();
    await expect(service.evaluate(db as never, CheckpointStage.GATE_IN, ctx)).resolves.toEqual({
      stage: 'GATE_IN',
      results: [
        { stage: 'GATE_IN', code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'Có lịch hẹn xe vào hợp lệ.', overridable: true },
      ],
      matchedAppointmentId: 'appt-in',
    });
    expect(mockedMatchInbound).toHaveBeenCalledWith(db, {
      icdId: 'icd-1',
      truckVisitId: 'truck-1',
      containerNumber: 'MSCU1234565',
      now,
      graceMinutes: 60,
    });
    expect(db.containerVisit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'visit-1', icdId: 'icd-1' } }),
    );
  });

  it('fails GATE_IN without an appointment and points at the open case', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, service } = setup({
      cases: [{ id: 'case-open', checkpointCode: 'APPOINTMENT_MISSING', status: TroubleCaseStatus.OPEN }],
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results).toEqual([
      {
        stage: 'GATE_IN',
        code: 'APPOINTMENT_MISSING',
        status: 'FAIL',
        message: 'Không có lịch hẹn xe vào khớp biển số và container.',
        overridable: true,
        troubleCaseId: 'case-open',
      },
    ]);
    expect(evaluation.matchedAppointmentId).toBeNull();
  });

  it('reports APPOINTMENT_OUT_OF_WINDOW for a truck outside the slot', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, service } = setup();
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results[0]).toMatchObject({
      code: 'APPOINTMENT_OUT_OF_WINDOW',
      status: 'FAIL',
      message: 'Xe đến ngoài khung giờ của lịch hẹn vào (cho phép lệch 60 phút).',
    });
    expect(evaluation.matchedAppointmentId).toBeNull();
  });

  it('honours an override and still links the late appointment', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, service } = setup({
      cases: [{ id: 'case-ovr', checkpointCode: 'APPOINTMENT_OUT_OF_WINDOW', status: TroubleCaseStatus.OVERRIDDEN }],
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results[0]).toMatchObject({ status: 'OVERRIDDEN', troubleCaseId: 'case-ovr' });
    expect(evaluation.matchedAppointmentId).toBe('appt-late');
  });

  it('skips a disabled check but keeps the appointment link', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, service } = setup({ settings: { requireAppointmentIn: false } });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_IN, ctx);
    expect(evaluation.results[0]).toMatchObject({
      code: 'APPOINTMENT_MISSING',
      status: 'SKIPPED',
      message: 'Không bắt buộc lịch hẹn xe vào.',
    });
    expect(evaluation.matchedAppointmentId).toBe('appt-late');
  });

  it('exempts visits created before WORKFLOW_ENFORCED_SINCE', async () => {
    const { db, service } = setup({
      settings: { enforcedSince: new Date('2026-12-09T07:30:00.000Z') },
      visit: { state: ContainerVisitStatus.IN_YARD, repairStatus: ContainerRepairStatus.IN_PROGRESS },
      releaseItem: null,
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_PASS, ctx);
    expect(evaluation.results.map((result) => [result.code, result.status, result.message])).toEqual([
      ['REPAIR_PENDING', 'SKIPPED', 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.'],
      ['RELEASE_ORDER_MISSING', 'SKIPPED', 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.'],
      ['OUTBOUND_APPOINTMENT_MISSING', 'SKIPPED', 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.'],
    ]);
    expect(db.releaseOrderItem.findFirst).not.toHaveBeenCalled();
    expect(mockedMatchOutbound).not.toHaveBeenCalled();
  });

  it('fails every GATE_PASS check when repair, release order and outbound appointment are missing', async () => {
    mockedMatchOutbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, service } = setup({
      visit: { state: ContainerVisitStatus.IN_YARD, repairStatus: ContainerRepairStatus.IN_PROGRESS },
      releaseItem: null,
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_PASS, ctx);
    expect(evaluation.results.map((result) => [result.code, result.status])).toEqual([
      ['REPAIR_PENDING', 'FAIL'],
      ['RELEASE_ORDER_MISSING', 'FAIL'],
      ['OUTBOUND_APPOINTMENT_MISSING', 'FAIL'],
    ]);
    expect(db.releaseOrderItem.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          releaseOrder: {
            siteId: 'icd-1',
            status: 'AUTHORIZED',
            OR: [{ validUntil: null }, { validUntil: { gte: now } }],
          },
        }),
      }),
    );
    expect(mockedMatchOutbound).toHaveBeenCalledWith(db, {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      containerNumber: 'MSCU1234565',
      now,
      graceMinutes: 60,
      checkWindow: false,
    });
    expect(evaluation.matchedAppointmentId).toBeNull();
  });

  it('does not require a release order for EXPORT containers', async () => {
    const { db, service } = setup({
      visit: { state: ContainerVisitStatus.IN_YARD, category: ContainerCategory.EXPORT },
      releaseItem: null,
    });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_PASS, ctx);
    expect(evaluation.results.map((result) => result.status)).toEqual(['PASS', 'PASS', 'PASS']);
    expect(evaluation.results[1]?.message).toBe('Container xuất khẩu không cần Release Order.');
    expect(db.releaseOrderItem.findFirst).not.toHaveBeenCalled();
    expect(evaluation.matchedAppointmentId).toBe('appt-out');
  });

  it('checks GATE_OUT against the gate pass plate inside the slot window', async () => {
    const { db, service } = setup({ visit: { state: ContainerVisitStatus.GATE_PASS_ISSUED } });
    const evaluation = await service.evaluate(db as never, CheckpointStage.GATE_OUT, { ...ctx, gatePassId: 'pass-1' });
    expect(db.gatePass.findFirst).toHaveBeenCalledWith({
      where: { id: 'pass-1', containerVisitId: 'visit-1' },
      select: { vehiclePlate: true },
    });
    expect(mockedMatchOutbound).toHaveBeenCalledWith(db, {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      containerNumber: 'MSCU1234565',
      now,
      graceMinutes: 60,
      checkWindow: true,
      gatePassPlate: '51C-123.45',
    });
    expect(evaluation.results[0]).toMatchObject({ code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'Có lịch hẹn xe ra hợp lệ.' });
    expect(evaluation.matchedAppointmentId).toBe('appt-out');
  });

  it('returns 404 for a visit outside the ICD', async () => {
    const { db, service } = setup({ visit: null });
    await expect(service.evaluate(db as never, CheckpointStage.GATE_IN, ctx)).rejects.toBeInstanceOf(NotFoundException);
  });
});
```

> `ConflictException` và `actor` được import/khai báo sẵn cho các test ở Task 9.

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/checkpoint.service.spec.ts`

Expected: FAIL với `Cannot find module './checkpoint.service'`.

- [ ] **Step 3: Viết service (phần `evaluate`)**

File dưới đây đã import sẵn những gì Task 9 cần.

```ts
// src/modules/workflow/services/checkpoint.service.ts
import { ConflictException, Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import {
  CheckpointStage,
  ContainerCategory,
  ContainerRepairStatus,
  ContainerVisitStatus,
  GatePassStatus,
  Prisma,
  ReleaseOrderStatus,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import {
  CHECKPOINT_CODES,
  NON_OVERRIDABLE_CODES,
  STAGE_CHECKPOINT_CODES,
  WORKFLOW_ERROR_CODES,
  type CheckpointCode,
} from '../constants/checkpoint-codes.constants';
import type {
  AppointmentMatch,
  CheckpointContext,
  CheckpointEvaluation,
  CheckpointFailure,
  CheckpointResult,
  WorkflowDb,
  WorkflowSettings,
} from '../types/checkpoint.types';
import { matchInbound, matchOutbound, releaseItemFilter } from './appointment-matcher';
import { TroubleCaseService } from './trouble-case.service';
import { WorkflowSettingsService } from './workflow-settings.service';

export const STAGE_ELIGIBLE_STATES: Record<CheckpointStage, readonly ContainerVisitStatus[]> = {
  GATE_IN: [ContainerVisitStatus.AUTHORIZED],
  GATE_PASS: [ContainerVisitStatus.IN_YARD, ContainerVisitStatus.GATE_PASS_ISSUED],
  GATE_OUT: [ContainerVisitStatus.GATE_PASS_ISSUED],
};

export const STAGE_LABELS: Record<CheckpointStage, string> = {
  GATE_IN: 'Gate-in',
  GATE_PASS: 'Gate Pass',
  GATE_OUT: 'Gate-out',
};

const EXEMPT_MESSAGE = 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.';

type VisitSnapshot = {
  id: string;
  createdAt: Date;
  category: ContainerCategory;
  repairStatus: ContainerRepairStatus | null;
  container: { containerNumber: string };
};

type CaseSnapshot = { id: string; checkpointCode: string; status: TroubleCaseStatus };

type CheckScope = {
  db: WorkflowDb;
  stage: CheckpointStage;
  ctx: CheckpointContext;
  visit: VisitSnapshot;
  settings: WorkflowSettings;
  cases: CaseSnapshot[];
  exempt: boolean;
};

type ResultMessages = { pass: string; fail: string; skipped: string };

@Injectable()
export class CheckpointService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settingsService: WorkflowSettingsService,
    @Inject(forwardRef(() => TroubleCaseService))
    private readonly troubleCaseService: TroubleCaseService,
  ) {}

  /** Đánh giá chỉ đọc; dùng cho readiness, recheck và màn hình workflow. */
  async evaluate(db: WorkflowDb, stage: CheckpointStage, ctx: CheckpointContext): Promise<CheckpointEvaluation> {
    return this.runChecks(db, stage, ctx);
  }

  private async runChecks(db: WorkflowDb, stage: CheckpointStage, ctx: CheckpointContext): Promise<CheckpointEvaluation> {
    const visit = await db.containerVisit.findFirst({
      where: { id: ctx.containerVisitId, icdId: ctx.icdId },
      select: {
        id: true,
        createdAt: true,
        category: true,
        repairStatus: true,
        container: { select: { containerNumber: true } },
      },
    });
    if (!visit) {
      throw new NotFoundException({ code: 'CONTAINER_VISIT_NOT_FOUND', message: 'Không tìm thấy Container Visit.' });
    }

    const settings = await this.settingsService.get(db, ctx.icdId);
    const cases = await db.troubleCase.findMany({
      where: {
        containerVisitId: visit.id,
        stage,
        status: { in: [TroubleCaseStatus.OPEN, TroubleCaseStatus.OVERRIDDEN] },
      },
      select: { id: true, checkpointCode: true, status: true },
      orderBy: { openedAt: 'desc' },
    });
    const exempt = settings.enforcedSince !== null && visit.createdAt < settings.enforcedSince;
    const scope: CheckScope = { db, stage, ctx, visit, settings, cases, exempt };

    if (stage === CheckpointStage.GATE_IN) return this.checkGateIn(scope);
    if (stage === CheckpointStage.GATE_PASS) return this.checkGatePass(scope);
    return this.checkGateOut(scope);
  }

  private async checkGateIn(scope: CheckScope): Promise<CheckpointEvaluation> {
    const match = await matchInbound(scope.db, {
      icdId: scope.ctx.icdId,
      truckVisitId: scope.ctx.truckVisitId,
      containerNumber: scope.visit.container.containerNumber,
      now: scope.ctx.now,
      graceMinutes: scope.settings.appointmentGraceMinutes,
    });
    return this.appointmentEvaluation(scope, scope.settings.requireAppointmentIn, match, 'vào');
  }

  private async checkGatePass(scope: CheckScope): Promise<CheckpointEvaluation> {
    const { db, ctx, visit, settings } = scope;
    const containerNumber = visit.container.containerNumber;

    const repairPending =
      visit.repairStatus === ContainerRepairStatus.PENDING || visit.repairStatus === ContainerRepairStatus.IN_PROGRESS;
    const repair = this.result(scope, CHECKPOINT_CODES.REPAIR_PENDING, settings.requireRepair, repairPending, {
      pass: 'Container không còn lệnh sửa chữa dang dở.',
      fail: 'Container đang chờ hoặc đang sửa chữa; phải sửa xong mới được xuất.',
      skipped: 'Không bắt buộc sửa xong trước khi xuất.',
    });

    const isExport = visit.category === ContainerCategory.EXPORT;
    let releaseOrderMissing = false;
    if (settings.requireReleaseOrder && !scope.exempt && !isExport) {
      const item = await db.releaseOrderItem.findFirst({
        where: {
          ...releaseItemFilter(visit.id, containerNumber),
          releaseOrder: {
            siteId: ctx.icdId,
            status: ReleaseOrderStatus.AUTHORIZED,
            OR: [{ validUntil: null }, { validUntil: { gte: ctx.now } }],
          },
        },
        select: { id: true },
      });
      releaseOrderMissing = item === null;
    }
    const releaseOrder = this.result(
      scope,
      CHECKPOINT_CODES.RELEASE_ORDER_MISSING,
      settings.requireReleaseOrder,
      releaseOrderMissing,
      {
        pass: isExport ? 'Container xuất khẩu không cần Release Order.' : 'Có Release Order đã duyệt và còn hiệu lực.',
        fail: 'Chưa có Release Order đã duyệt, còn hiệu lực cho container này.',
        skipped: 'Không bắt buộc Release Order.',
      },
    );

    let outbound: AppointmentMatch = { status: 'MISSING', appointmentId: null };
    if (settings.requireAppointmentOut && !scope.exempt) {
      outbound = await matchOutbound(db, {
        icdId: ctx.icdId,
        containerVisitId: visit.id,
        containerNumber,
        now: ctx.now,
        graceMinutes: settings.appointmentGraceMinutes,
        checkWindow: false,
      });
    }
    const outboundAppointment = this.result(
      scope,
      CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING,
      settings.requireAppointmentOut,
      outbound.status !== 'MATCHED',
      {
        pass: 'Đã có lịch hẹn xe ra cho container.',
        fail: 'Chưa có lịch hẹn xe ra (OUT) cho container hoặc Release Order của container.',
        skipped: 'Không bắt buộc lịch hẹn xe ra.',
      },
    );

    return {
      stage: scope.stage,
      results: [repair, releaseOrder, outboundAppointment],
      matchedAppointmentId: outbound.status === 'MATCHED' ? outbound.appointmentId : null,
    };
  }

  private async checkGateOut(scope: CheckScope): Promise<CheckpointEvaluation> {
    const { db, ctx, visit, settings } = scope;
    const gatePass = ctx.gatePassId
      ? await db.gatePass.findFirst({
          where: { id: ctx.gatePassId, containerVisitId: visit.id },
          select: { vehiclePlate: true },
        })
      : null;
    const match = await matchOutbound(db, {
      icdId: ctx.icdId,
      containerVisitId: visit.id,
      containerNumber: visit.container.containerNumber,
      now: ctx.now,
      graceMinutes: settings.appointmentGraceMinutes,
      checkWindow: true,
      gatePassPlate: gatePass?.vehiclePlate ?? null,
    });
    return this.appointmentEvaluation(scope, settings.requireAppointmentOut, match, 'ra');
  }

  private appointmentEvaluation(
    scope: CheckScope,
    enabled: boolean,
    match: AppointmentMatch,
    direction: 'vào' | 'ra',
  ): CheckpointEvaluation {
    const outOfWindow = enabled && !scope.exempt && match.status === 'OUT_OF_WINDOW';
    const code = outOfWindow ? CHECKPOINT_CODES.APPOINTMENT_OUT_OF_WINDOW : CHECKPOINT_CODES.APPOINTMENT_MISSING;
    const result = this.result(scope, code, enabled, match.status !== 'MATCHED', {
      pass: `Có lịch hẹn xe ${direction} hợp lệ.`,
      fail: outOfWindow
        ? `Xe đến ngoài khung giờ của lịch hẹn ${direction} (cho phép lệch ${scope.settings.appointmentGraceMinutes} phút).`
        : `Không có lịch hẹn xe ${direction} khớp biển số và container.`,
      skipped: `Không bắt buộc lịch hẹn xe ${direction}.`,
    });
    const usable =
      match.status === 'MATCHED' ||
      (match.status === 'OUT_OF_WINDOW' && (result.status === 'OVERRIDDEN' || result.status === 'SKIPPED'));
    return { stage: scope.stage, results: [result], matchedAppointmentId: usable ? match.appointmentId : null };
  }

  private result(
    scope: CheckScope,
    code: CheckpointCode,
    enabled: boolean,
    failed: boolean,
    messages: ResultMessages,
  ): CheckpointResult {
    const base = { stage: scope.stage, code, overridable: !NON_OVERRIDABLE_CODES.has(code) };
    if (scope.exempt) return { ...base, status: 'SKIPPED', message: EXEMPT_MESSAGE };
    if (!enabled) return { ...base, status: 'SKIPPED', message: messages.skipped };
    if (!failed) return { ...base, status: 'PASS', message: messages.pass };

    const overridden = scope.cases.find(
      (item) => item.checkpointCode === code && item.status === TroubleCaseStatus.OVERRIDDEN,
    );
    if (overridden) return { ...base, status: 'OVERRIDDEN', message: messages.fail, troubleCaseId: overridden.id };

    const open = scope.cases.find((item) => item.checkpointCode === code && item.status === TroubleCaseStatus.OPEN);
    return open
      ? { ...base, status: 'FAIL', message: messages.fail, troubleCaseId: open.id }
      : { ...base, status: 'FAIL', message: messages.fail };
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/checkpoint.service.spec.ts`

Expected: `Tests: 10 passed, 10 total`

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0.

File đã đổi: `checkpoint.service.ts` (+ spec).

---

## Task 9: `CheckpointService.assertPassable` và `verifyInTx`

Hai pha (index §3.4):

**`assertPassable(stage, ctx, actor)`** — gọi **trước** transaction nghiệp vụ, trong một transaction riêng.
1. Khoá visit (`FOR UPDATE`) và kiểm tra điều kiện:
   - state phải nằm trong `STAGE_ELIGIBLE_STATES[stage]`;
   - GATE_PASS: visit chưa có Gate Pass ACTIVE còn hạn;
   - GATE_OUT: `gatePassId` trỏ tới Gate Pass ACTIVE còn hạn của visit.
   Không đủ điều kiện → trả về luôn, không mở case. Lỗi nghiệp vụ gốc (409/404/422 sẵn có) sẽ được service chính ném ra.
2. Mỗi chốt `FAIL` → `openInTx` (idempotent).
3. Các case OPEN của những mã không còn FAIL ở stage này → `resolveInTx` (SYSTEM).
4. `syncTroubleGate`.
5. Commit, **rồi** mới ném 409 `CHECKPOINT_FAILED` (để case còn lại sau khi request thất bại).

**`verifyInTx(tx, stage, ctx, actor)`** — gọi **trong** transaction nghiệp vụ, sau khi đã khoá visit.
1. Đánh giá lại; còn `FAIL` → ném 409, không mở case (transaction nghiệp vụ rollback).
2. Hết FAIL → đóng mọi case OPEN/OVERRIDDEN của stage với `resolvedById = actor.id` (tiêu thụ override).
3. `syncTroubleGate`.
4. Trả về `CheckpointEvaluation` để caller lấy `matchedAppointmentId`.

**Files:**
- Modify: `src/modules/workflow/services/checkpoint.service.ts`
- Test: `src/modules/workflow/services/checkpoint.service.spec.ts`

- [ ] **Step 1: Viết test (đang fail)**

Nối khối sau vào **cuối** `checkpoint.service.spec.ts`:

```ts
describe('CheckpointService.assertPassable', () => {
  it('opens trouble cases for failing checks, commits, then throws 409', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, prisma, troubleCases, service } = setup();

    const error = await service.assertPassable(CheckpointStage.GATE_IN, ctx, actor).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toEqual({
      code: 'CHECKPOINT_FAILED',
      message: 'Container chưa qua được chốt kiểm soát Gate-in.',
      details: {
        stage: 'GATE_IN',
        failures: [
          {
            code: 'APPOINTMENT_MISSING',
            message: 'Không có lịch hẹn xe vào khớp biển số và container.',
            overridable: true,
            troubleCaseId: 'case-APPOINTMENT_MISSING',
          },
        ],
      },
    });
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(troubleCases.openInTx).toHaveBeenCalledWith(
      db,
      {
        siteId: 'icd-1',
        containerVisitId: 'visit-1',
        truckVisitId: 'truck-1',
        stage: 'GATE_IN',
        checkpointCode: 'APPOINTMENT_MISSING',
        overridable: true,
        detailJson: { message: 'Không có lịch hẹn xe vào khớp biển số và container.' },
      },
      'user-1',
    );
    expect(troubleCases.resolveInTx).toHaveBeenCalledWith(
      db,
      { containerVisitId: 'visit-1', stage: 'GATE_IN', codes: ['APPOINTMENT_OUT_OF_WINDOW'], statuses: ['OPEN'] },
      null,
    );
    expect(troubleCases.syncTroubleGate).toHaveBeenCalledWith(db, 'visit-1', 'user-1');
    // Transaction callback đã resolve (commit) trước khi 409 được ném.
    await expect(prisma.$transaction.mock.results[0]?.value).resolves.toHaveLength(1);
  });

  it('passes silently and resolves stale open cases', async () => {
    const { troubleCases, service } = setup();
    await expect(service.assertPassable(CheckpointStage.GATE_IN, ctx, actor)).resolves.toBeUndefined();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
    expect(troubleCases.resolveInTx).toHaveBeenCalledWith(
      expect.anything(),
      {
        containerVisitId: 'visit-1',
        stage: 'GATE_IN',
        codes: ['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW'],
        statuses: ['OPEN'],
      },
      null,
    );
    expect(troubleCases.syncTroubleGate).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a visit that is not in an eligible state', async () => {
    const { db, troubleCases, service } = setup({ visit: { state: ContainerVisitStatus.IN_YARD } });
    await expect(service.assertPassable(CheckpointStage.GATE_IN, ctx, actor)).resolves.toBeUndefined();
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(mockedMatchInbound).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
    expect(troubleCases.syncTroubleGate).not.toHaveBeenCalled();
  });

  it('does nothing at GATE_PASS while the visit already holds a valid gate pass', async () => {
    const { db, troubleCases, service } = setup({
      visit: { state: ContainerVisitStatus.GATE_PASS_ISSUED },
      validPasses: 1,
    });
    await expect(service.assertPassable(CheckpointStage.GATE_PASS, ctx, actor)).resolves.toBeUndefined();
    expect(db.gatePass.count).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: 'ACTIVE', expiresAt: { gt: now } },
    });
    expect(db.releaseOrderItem.findFirst).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
  });

  it('does nothing at GATE_OUT when the gate pass is no longer active', async () => {
    const { db, troubleCases, service } = setup({
      visit: { state: ContainerVisitStatus.GATE_PASS_ISSUED },
      validPasses: 0,
    });
    await expect(
      service.assertPassable(CheckpointStage.GATE_OUT, { ...ctx, gatePassId: 'pass-1' }, actor),
    ).resolves.toBeUndefined();
    expect(db.gatePass.count).toHaveBeenCalledWith({
      where: { id: 'pass-1', containerVisitId: 'visit-1', status: 'ACTIVE', expiresAt: { gt: now } },
    });
    expect(mockedMatchOutbound).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
  });
});

describe('CheckpointService.verifyInTx', () => {
  it('throws 409 inside the business transaction without opening cases', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'MISSING', appointmentId: null });
    const { db, prisma, troubleCases, service } = setup({
      cases: [{ id: 'case-open', checkpointCode: 'APPOINTMENT_MISSING', status: TroubleCaseStatus.OPEN }],
    });

    const error = await service
      .verifyInTx(db as never, CheckpointStage.GATE_IN, ctx, actor)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'CHECKPOINT_FAILED',
      details: { stage: 'GATE_IN', failures: [{ code: 'APPOINTMENT_MISSING', troubleCaseId: 'case-open' }] },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(troubleCases.openInTx).not.toHaveBeenCalled();
    expect(troubleCases.resolveInTx).not.toHaveBeenCalled();
  });

  it('consumes the override and resolves every case of the stage on behalf of the actor', async () => {
    mockedMatchInbound.mockResolvedValue({ status: 'OUT_OF_WINDOW', appointmentId: 'appt-late' });
    const { db, troubleCases, service } = setup({
      cases: [{ id: 'case-ovr', checkpointCode: 'APPOINTMENT_OUT_OF_WINDOW', status: TroubleCaseStatus.OVERRIDDEN }],
    });

    const evaluation = await service.verifyInTx(db as never, CheckpointStage.GATE_IN, ctx, actor);

    expect(evaluation.matchedAppointmentId).toBe('appt-late');
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(troubleCases.resolveInTx).toHaveBeenCalledWith(
      db,
      { containerVisitId: 'visit-1', stage: 'GATE_IN', codes: ['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW'] },
      'user-1',
    );
    expect(troubleCases.syncTroubleGate).toHaveBeenCalledWith(db, 'visit-1', 'user-1');
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/checkpoint.service.spec.ts`

Expected: FAIL với `TS2339: Property 'assertPassable' does not exist on type 'CheckpointService'` (ts-jest báo lỗi kiểu, cả file fail).

- [ ] **Step 3: Thêm phương thức**

Trong `checkpoint.service.ts`, chèn khối sau ngay **sau** phương thức `evaluate` (trước `private async runChecks`):

```ts
  /**
   * Pha 1: chạy trước transaction nghiệp vụ. Mỗi chốt FAIL mở (hoặc dùng lại) một Trouble Case.
   * Transaction này commit rồi mới ném 409, để Trouble Case còn lại sau khi request thất bại.
   */
  async assertPassable(stage: CheckpointStage, ctx: CheckpointContext, actor: AuthenticatedUser): Promise<void> {
    const failures = await this.prisma.$transaction(async (tx): Promise<CheckpointFailure[]> => {
      const eligible = await this.lockAndCheckEligibility(tx, stage, ctx);
      if (!eligible) return [];

      const evaluation = await this.runChecks(tx, stage, ctx);
      const collected: CheckpointFailure[] = [];
      for (const result of evaluation.results) {
        if (result.status !== 'FAIL') continue;
        const opened = await this.troubleCaseService.openInTx(
          tx,
          {
            siteId: ctx.icdId,
            containerVisitId: ctx.containerVisitId,
            truckVisitId: ctx.truckVisitId ?? null,
            stage,
            checkpointCode: result.code,
            overridable: result.overridable,
            detailJson: { message: result.message },
          },
          actor.id,
        );
        collected.push({
          code: result.code,
          message: result.message,
          overridable: result.overridable,
          troubleCaseId: opened.id,
        });
      }

      await this.resolveStale(tx, stage, ctx.containerVisitId, evaluation);
      await this.troubleCaseService.syncTroubleGate(tx, ctx.containerVisitId, actor.id);
      return collected;
    });

    if (failures.length > 0) throw this.checkpointFailed(stage, failures);
  }

  /**
   * Pha 2: gọi trong transaction nghiệp vụ. Không mở case; còn FAIL thì ném 409 để rollback.
   * Hết FAIL thì đóng mọi case của stage (tiêu thụ override) với người thao tác hiện tại.
   */
  async verifyInTx(
    tx: WorkflowDb,
    stage: CheckpointStage,
    ctx: CheckpointContext,
    actor: AuthenticatedUser,
  ): Promise<CheckpointEvaluation> {
    await this.lockVisit(tx, ctx);
    const evaluation = await this.runChecks(tx, stage, ctx);

    const failures: CheckpointFailure[] = evaluation.results
      .filter((result) => result.status === 'FAIL')
      .map((result) => ({
        code: result.code,
        message: result.message,
        overridable: result.overridable,
        troubleCaseId: result.troubleCaseId ?? null,
      }));
    if (failures.length > 0) throw this.checkpointFailed(stage, failures);

    await this.troubleCaseService.resolveInTx(
      tx,
      { containerVisitId: ctx.containerVisitId, stage, codes: [...STAGE_CHECKPOINT_CODES[stage]] },
      actor.id,
    );
    await this.troubleCaseService.syncTroubleGate(tx, ctx.containerVisitId, actor.id);
    return evaluation;
  }

  private async lockVisit(tx: WorkflowDb, ctx: CheckpointContext): Promise<void> {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM container_visit WHERE id = ${ctx.containerVisitId} AND icd_id = ${ctx.icdId} FOR UPDATE`,
    );
  }

  private async lockAndCheckEligibility(
    tx: WorkflowDb,
    stage: CheckpointStage,
    ctx: CheckpointContext,
  ): Promise<boolean> {
    await this.lockVisit(tx, ctx);
    const visit = await tx.containerVisit.findFirst({
      where: { id: ctx.containerVisitId, icdId: ctx.icdId },
      select: { state: true },
    });
    if (!visit || !STAGE_ELIGIBLE_STATES[stage].includes(visit.state)) return false;

    if (stage === CheckpointStage.GATE_PASS) {
      const validPasses = await tx.gatePass.count({
        where: { containerVisitId: ctx.containerVisitId, status: GatePassStatus.ACTIVE, expiresAt: { gt: ctx.now } },
      });
      return validPasses === 0;
    }

    if (stage === CheckpointStage.GATE_OUT) {
      if (!ctx.gatePassId) return false;
      const activePass = await tx.gatePass.count({
        where: {
          id: ctx.gatePassId,
          containerVisitId: ctx.containerVisitId,
          status: GatePassStatus.ACTIVE,
          expiresAt: { gt: ctx.now },
        },
      });
      return activePass > 0;
    }

    return true;
  }

  /** Đóng (SYSTEM) các case OPEN của những mã ở stage này không còn FAIL. Case OVERRIDDEN giữ lại cho `verifyInTx`. */
  private async resolveStale(
    tx: WorkflowDb,
    stage: CheckpointStage,
    containerVisitId: string,
    evaluation: CheckpointEvaluation,
  ): Promise<void> {
    const failing = new Set(
      evaluation.results.filter((result) => result.status === 'FAIL').map((result) => result.code),
    );
    const codes = STAGE_CHECKPOINT_CODES[stage].filter((code) => !failing.has(code));
    if (codes.length === 0) return;
    await this.troubleCaseService.resolveInTx(
      tx,
      { containerVisitId, stage, codes, statuses: [TroubleCaseStatus.OPEN] },
      null,
    );
  }

  private checkpointFailed(stage: CheckpointStage, failures: CheckpointFailure[]): ConflictException {
    return new ConflictException({
      code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED,
      message: `Container chưa qua được chốt kiểm soát ${STAGE_LABELS[stage]}.`,
      details: { stage, failures },
    });
  }
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/checkpoint.service.spec.ts`

Expected: `Tests: 17 passed, 17 total`

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0.

File đã đổi: `checkpoint.service.ts` (+ spec).

---

## Task 10: Duyệt vượt / kiểm tra lại, controller, `WorkflowModule`

**API** (index §3.5):
- `POST /trouble-cases/:id/override` — body `{ reason }`, cần quyền `trouble_gate.override`, trả `200 { data: TroubleCaseDto }`.
- `POST /trouble-cases/:id/recheck` — cần quyền `container.update`, trả `200 { data: TroubleCaseDto }`.

**Lỗi:**

| Tình huống | HTTP | `code` | `message` |
|---|---|---|---|
| Case không thuộc ICD | 404 | `TROUBLE_CASE_NOT_FOUND` | `Không tìm thấy Trouble Case.` |
| Case không còn OPEN | 409 | `TROUBLE_CASE_CLOSED` | `Trouble Case đã được xử lý.` |
| Duyệt vượt case `overridable = false` | 422 | `CHECKPOINT_NOT_OVERRIDABLE` | `Chốt kiểm soát này không thể duyệt vượt.` |

**Thứ tự khoá:** đọc `containerVisitId` của case → khoá visit (`FOR UPDATE`) → đọc lại case. Cùng thứ tự với `assertPassable`, nên không deadlock.

**Recheck:**
- Case `OPERATIONAL_HOLD` → còn giữ hàng ACTIVE thì giữ nguyên.
- Case khác → `checkpointService.evaluate(tx, stage, ...)`; còn `FAIL` cùng mã thì giữ nguyên.
- GATE_OUT lấy Gate Pass ACTIVE mới nhất để so biển số.
- Hết lỗi → `resolveInTx(tx, id, actor.id)` + `syncTroubleGate`.

**Files:**
- Modify: `src/modules/workflow/services/trouble-case.service.ts`
- Modify: `src/modules/workflow/services/trouble-case.service.spec.ts`
- Create: `src/modules/workflow/dto/override-trouble-case.dto.ts`
- Create: `src/modules/workflow/controllers/trouble-case.controller.ts`
- Create: `src/modules/workflow/controllers/trouble-case.controller.spec.ts`
- Create: `src/modules/workflow/workflow.module.ts`
- Create: `src/modules/workflow/workflow.module.spec.ts`
- Modify: `src/app.module.ts`

- [ ] **Step 1: Viết test (đang fail)**

**(a)** Trong `trouble-case.service.spec.ts`:

Thay dòng import đầu file bằng:

```ts
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { CheckpointStage, Prisma, TroubleCaseStatus } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { TroubleCaseService, type OpenTroubleCaseInput, type TroubleCaseRow } from './trouble-case.service';
```

Thay toàn bộ hàm `setup()` bằng:

```ts
function setup() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    troubleCase: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    containerVisit: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    operationalHold: { count: jest.fn().mockResolvedValue(0) },
    gatePass: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const prisma = { $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)) };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const checkpoints = { evaluate: jest.fn() };
  const service = new TroubleCaseService(prisma as never, events as never, audit as never, checkpoints as never);
  return { tx, prisma, events, audit, checkpoints, service };
}
```

Nối vào **cuối** file:

```ts
const manager = { id: 'user-2', icdId: 'icd-1' } as AuthenticatedUser;
const reason = 'Khách hàng xác nhận qua điện thoại';

describe('TroubleCaseService.override', () => {
  it('returns 404 for a case outside the ICD', async () => {
    const { tx, service } = setup();
    await expect(service.override('case-1', reason, manager)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.troubleCase.findFirst).toHaveBeenCalledWith({
      where: { id: 'case-1', siteId: 'icd-1' },
      select: { containerVisitId: true },
    });
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('rejects a case that is no longer open with 409', async () => {
    const { tx, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ status: TroubleCaseStatus.RESOLVED }));
    const error = await service.override('case-1', reason, manager).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toEqual({
      code: 'TROUBLE_CASE_CLOSED',
      message: 'Trouble Case đã được xử lý.',
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.troubleCase.update).not.toHaveBeenCalled();
  });

  it('rejects a non-overridable checkpoint with 422', async () => {
    const { tx, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ checkpointCode: 'OPERATIONAL_HOLD', overridable: false }));
    const error = await service.override('case-1', reason, manager).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toEqual({
      code: 'CHECKPOINT_NOT_OVERRIDABLE',
      message: 'Chốt kiểm soát này không thể duyệt vượt.',
    });
    expect(tx.troubleCase.update).not.toHaveBeenCalled();
  });

  it('overrides an open case, audits it and lets the visit leave Trouble Gate', async () => {
    const { tx, events, audit, service } = setup();
    tx.troubleCase.findFirst.mockResolvedValueOnce({ containerVisitId: 'visit-1' }).mockResolvedValueOnce(caseRow());
    tx.troubleCase.update.mockResolvedValue(
      caseRow({
        status: TroubleCaseStatus.OVERRIDDEN,
        overriddenAt: new Date('2026-12-09T02:00:00.000Z'),
        overriddenBy: { id: 'user-2', name: 'Trần Thị B' },
        overrideReason: reason,
      }),
    );
    tx.containerVisit.updateMany.mockResolvedValue({ count: 1 });

    const dto = await service.override('case-1', reason, manager);

    expect(dto).toMatchObject({
      status: 'OVERRIDDEN',
      overriddenAt: '2026-12-09T02:00:00.000Z',
      overriddenBy: { id: 'user-2', fullName: 'Trần Thị B' },
      overrideReason: reason,
    });
    expect(tx.troubleCase.update).toHaveBeenCalledWith({
      where: { id: 'case-1' },
      data: {
        status: 'OVERRIDDEN',
        overriddenAt: expect.any(Date),
        overriddenById: 'user-2',
        overrideReason: reason,
      },
      select: expect.any(Object),
    });
    expect(audit.record).toHaveBeenCalledWith(
      {
        icdId: 'icd-1',
        actorUserId: 'user-2',
        action: 'TROUBLE_CASE_OVERRIDE',
        entityType: 'TROUBLE_CASE',
        entityId: 'case-1',
        oldData: { status: 'OPEN' },
        newData: { status: 'OVERRIDDEN', stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING' },
        reason,
      },
      tx,
    );
    expect(events.record).toHaveBeenCalledWith(tx, {
      containerVisitId: 'visit-1',
      eventType: 'TROUBLE_CASE_OVERRIDDEN',
      actorUserId: 'user-2',
      referenceType: 'trouble_case',
      referenceId: 'case-1',
      metadataJson: { stage: 'GATE_IN', checkpointCode: 'APPOINTMENT_MISSING' },
      note: reason,
    });
    expect(events.record).toHaveBeenCalledWith(tx, expect.objectContaining({ eventType: 'TROUBLE_GATE_CLEARED' }));
  });
});

describe('TroubleCaseService.recheck', () => {
  it('keeps an OPERATIONAL_HOLD case open while the hold is active', async () => {
    const { tx, checkpoints, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ checkpointCode: 'OPERATIONAL_HOLD', overridable: false }));
    tx.operationalHold.count.mockResolvedValue(1);

    const dto = await service.recheck('case-1', manager);

    expect(dto.status).toBe('OPEN');
    expect(checkpoints.evaluate).not.toHaveBeenCalled();
    expect(tx.troubleCase.updateMany).not.toHaveBeenCalled();
  });

  it('keeps the case open while the checkpoint still fails', async () => {
    const { tx, checkpoints, service } = setup();
    tx.troubleCase.findFirst.mockResolvedValueOnce({ containerVisitId: 'visit-1' }).mockResolvedValueOnce(caseRow());
    checkpoints.evaluate.mockResolvedValue({
      stage: 'GATE_IN',
      results: [
        {
          stage: 'GATE_IN',
          code: 'APPOINTMENT_MISSING',
          status: 'FAIL',
          message: 'Không có lịch hẹn xe vào khớp biển số và container.',
          overridable: true,
          troubleCaseId: 'case-1',
        },
      ],
      matchedAppointmentId: null,
    });

    const dto = await service.recheck('case-1', manager);

    expect(dto.status).toBe('OPEN');
    expect(checkpoints.evaluate).toHaveBeenCalledWith(tx, 'GATE_IN', {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      truckVisitId: 'truck-1',
      now: expect.any(Date),
    });
    expect(tx.gatePass.findFirst).not.toHaveBeenCalled();
    expect(tx.troubleCase.updateMany).not.toHaveBeenCalled();
  });

  it('resolves a GATE_OUT case once the checkpoint passes', async () => {
    const { tx, checkpoints, events, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ stage: CheckpointStage.GATE_OUT }))
      .mockResolvedValueOnce(
        caseRow({
          stage: CheckpointStage.GATE_OUT,
          status: TroubleCaseStatus.RESOLVED,
          resolvedAt: new Date('2026-12-09T03:00:00.000Z'),
        }),
      );
    tx.gatePass.findFirst.mockResolvedValue({ id: 'pass-1' });
    checkpoints.evaluate.mockResolvedValue({
      stage: 'GATE_OUT',
      results: [
        { stage: 'GATE_OUT', code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'Có lịch hẹn xe ra hợp lệ.', overridable: true },
      ],
      matchedAppointmentId: 'appt-out',
    });
    tx.troubleCase.findMany.mockResolvedValue([
      { id: 'case-1', containerVisitId: 'visit-1', stage: 'GATE_OUT', checkpointCode: 'APPOINTMENT_MISSING', status: 'OPEN' },
    ]);

    const dto = await service.recheck('case-1', manager);

    expect(tx.gatePass.findFirst).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: 'ACTIVE' },
      select: { id: true },
      orderBy: { expiresAt: 'desc' },
    });
    expect(checkpoints.evaluate).toHaveBeenCalledWith(tx, 'GATE_OUT', {
      icdId: 'icd-1',
      containerVisitId: 'visit-1',
      truckVisitId: 'truck-1',
      gatePassId: 'pass-1',
      now: expect.any(Date),
    });
    expect(tx.troubleCase.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['case-1'] } },
      data: { status: 'RESOLVED', resolvedAt: expect.any(Date), resolvedById: 'user-2' },
    });
    expect(events.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: 'TROUBLE_CASE_RESOLVED', actorUserId: 'user-2' }),
    );
    expect(dto).toMatchObject({ status: 'RESOLVED', resolvedAt: '2026-12-09T03:00:00.000Z' });
  });

  it('rejects rechecking a case that is no longer open with 409', async () => {
    const { tx, checkpoints, service } = setup();
    tx.troubleCase.findFirst
      .mockResolvedValueOnce({ containerVisitId: 'visit-1' })
      .mockResolvedValueOnce(caseRow({ status: TroubleCaseStatus.OVERRIDDEN }));
    await expect(service.recheck('case-1', manager)).rejects.toBeInstanceOf(ConflictException);
    expect(checkpoints.evaluate).not.toHaveBeenCalled();
  });
});
```

**(b)** Controller spec:

```ts
// src/modules/workflow/controllers/trouble-case.controller.spec.ts
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { REQUIRED_PERMISSIONS_KEY } from '../../../common/constants/auth-metadata.constants';
import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { OverrideTroubleCaseDto } from '../dto/override-trouble-case.dto';
import { TroubleCaseController } from './trouble-case.controller';

const actor = { id: 'user-2', icdId: 'icd-1' } as AuthenticatedUser;

describe('TroubleCaseController', () => {
  it('requires trouble_gate.override to override and container.update to recheck', () => {
    const reflector = new Reflector();
    expect(reflector.get(REQUIRED_PERMISSIONS_KEY, TroubleCaseController.prototype.override)).toEqual([
      PERMISSION_CODES.TROUBLE_GATE_OVERRIDE,
    ]);
    expect(reflector.get(REQUIRED_PERMISSIONS_KEY, TroubleCaseController.prototype.recheck)).toEqual([
      PERMISSION_CODES.CONTAINER_UPDATE,
    ]);
  });

  it('delegates to the service and wraps the result in data', async () => {
    const service = {
      override: jest.fn().mockResolvedValue({ id: 'case-1' }),
      recheck: jest.fn().mockResolvedValue({ id: 'case-1' }),
    };
    const controller = new TroubleCaseController(service as never);

    await expect(
      controller.override('case-1', { reason: 'Khách hàng xác nhận qua điện thoại' }, actor),
    ).resolves.toEqual({ data: { id: 'case-1' } });
    expect(service.override).toHaveBeenCalledWith('case-1', 'Khách hàng xác nhận qua điện thoại', actor);

    await expect(controller.recheck('case-1', actor)).resolves.toEqual({ data: { id: 'case-1' } });
    expect(service.recheck).toHaveBeenCalledWith('case-1', actor);
  });

  it('trims the override reason and requires at least 10 characters', async () => {
    const short = plainToInstance(OverrideTroubleCaseDto, { reason: '   ngắn   ' });
    expect(short.reason).toBe('ngắn');
    expect(await validate(short)).toHaveLength(1);

    const valid = plainToInstance(OverrideTroubleCaseDto, { reason: '  Khách hàng xác nhận qua điện thoại  ' });
    expect(valid.reason).toBe('Khách hàng xác nhận qua điện thoại');
    expect(await validate(valid)).toHaveLength(0);
  });
});
```

**(c)** DI spec (kiểm tra vòng phụ thuộc `forwardRef`):

```ts
// src/modules/workflow/workflow.module.spec.ts
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CheckpointService } from './services/checkpoint.service';
import { TroubleCaseService } from './services/trouble-case.service';
import { WorkflowSettingsService } from './services/workflow-settings.service';
import { WorkflowModule } from './workflow.module';

@Global()
@Module({
  providers: [{ provide: AuditService, useValue: { record: jest.fn() } }],
  exports: [AuditService],
})
class FakeAuditModule {}

describe('WorkflowModule', () => {
  it('wires CheckpointService and TroubleCaseService to each other', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [FakeAuditModule, WorkflowModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();

    const checkpoints = moduleRef.get(CheckpointService);
    const troubleCases = moduleRef.get(TroubleCaseService);

    expect(moduleRef.get(WorkflowSettingsService)).toBeInstanceOf(WorkflowSettingsService);
    expect((checkpoints as unknown as { troubleCaseService: unknown }).troubleCaseService).toBe(troubleCases);
    expect((troubleCases as unknown as { checkpointService: unknown }).checkpointService).toBe(checkpoints);
    await moduleRef.close();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/trouble-case.service.spec.ts src/modules/workflow/controllers/trouble-case.controller.spec.ts src/modules/workflow/workflow.module.spec.ts`

Expected: cả 3 suite FAIL:
- `TS2554: Expected 3 arguments, but got 4` và `TS2339: Property 'override' does not exist` ở service spec;
- `Cannot find module './trouble-case.controller'` và `Cannot find module './workflow.module'` ở 2 spec còn lại.

- [ ] **Step 3: Mở rộng `TroubleCaseService`**

Thay **khối import** đầu `trouble-case.service.ts` bằng:

```ts
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  forwardRef,
} from '@nestjs/common';
import {
  CheckpointStage,
  GatePassStatus,
  OperationalHoldStatus,
  Prisma,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../../audit/audit.constants';
import { AuditService } from '../../audit/audit.service';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { CHECKPOINT_CODES, WORKFLOW_ERROR_CODES } from '../constants/checkpoint-codes.constants';
import type { CheckpointContext, TroubleCaseDto, WorkflowDb } from '../types/checkpoint.types';
import { CheckpointService } from './checkpoint.service';
```

Thay **constructor** bằng:

```ts
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventService: ContainerEventService,
    private readonly auditService: AuditService,
    @Inject(forwardRef(() => CheckpointService))
    private readonly checkpointService: CheckpointService,
  ) {}
```

Thêm các phương thức sau vào **cuối class** (sau `findOpenByVisitIds`):

```ts
  async override(id: string, reason: string, actor: AuthenticatedUser): Promise<TroubleCaseDto> {
    return this.prisma.$transaction(async (tx) => {
      const target = await this.lockCase(tx, id, actor.icdId);
      if (target.status !== TroubleCaseStatus.OPEN) throw this.closedError();
      if (!target.overridable) {
        throw new UnprocessableEntityException({
          code: WORKFLOW_ERROR_CODES.CHECKPOINT_NOT_OVERRIDABLE,
          message: 'Chốt kiểm soát này không thể duyệt vượt.',
        });
      }

      const updated = await tx.troubleCase.update({
        where: { id },
        data: {
          status: TroubleCaseStatus.OVERRIDDEN,
          overriddenAt: new Date(),
          overriddenById: actor.id,
          overrideReason: reason,
        },
        select: TROUBLE_CASE_DTO_SELECT,
      });

      await this.auditService.record(
        {
          icdId: actor.icdId,
          actorUserId: actor.id,
          action: AUDIT_ACTIONS.TROUBLE_CASE_OVERRIDE,
          entityType: AUDIT_ENTITY_TYPES.TROUBLE_CASE,
          entityId: id,
          oldData: { status: target.status },
          newData: { status: updated.status, stage: updated.stage, checkpointCode: updated.checkpointCode },
          reason,
        },
        tx,
      );
      await this.eventService.record(tx, {
        containerVisitId: updated.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_CASE_OVERRIDDEN,
        actorUserId: actor.id,
        referenceType: 'trouble_case',
        referenceId: id,
        metadataJson: { stage: updated.stage, checkpointCode: updated.checkpointCode },
        note: reason,
      });
      await this.syncTroubleGate(tx, updated.containerVisitId, actor.id);
      return this.toDto(updated);
    });
  }

  async recheck(id: string, actor: AuthenticatedUser): Promise<TroubleCaseDto> {
    return this.prisma.$transaction(async (tx) => {
      const target = await this.lockCase(tx, id, actor.icdId);
      if (target.status !== TroubleCaseStatus.OPEN) throw this.closedError();

      const stillFailing = await this.isStillFailing(tx, target, actor.icdId);
      if (stillFailing) return this.toDto(target);

      await this.resolveInTx(tx, id, actor.id);
      await this.syncTroubleGate(tx, target.containerVisitId, actor.id);
      const refreshed = await tx.troubleCase.findFirst({ where: { id }, select: TROUBLE_CASE_DTO_SELECT });
      return this.toDto(refreshed ?? target);
    });
  }

  /** Khoá theo thứ tự visit → case (cùng thứ tự với `CheckpointService.assertPassable`). */
  private async lockCase(tx: WorkflowDb, id: string, icdId: string): Promise<TroubleCaseRow> {
    const located = await tx.troubleCase.findFirst({
      where: { id, siteId: icdId },
      select: { containerVisitId: true },
    });
    if (!located) throw this.notFoundError();

    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM container_visit WHERE id = ${located.containerVisitId} AND icd_id = ${icdId} FOR UPDATE`,
    );
    const locked = await tx.troubleCase.findFirst({
      where: { id, siteId: icdId },
      select: TROUBLE_CASE_DTO_SELECT,
    });
    if (!locked) throw this.notFoundError();
    return locked;
  }

  private async isStillFailing(tx: WorkflowDb, target: TroubleCaseRow, icdId: string): Promise<boolean> {
    if (target.checkpointCode === CHECKPOINT_CODES.OPERATIONAL_HOLD) {
      const activeHolds = await tx.operationalHold.count({
        where: { containerVisitId: target.containerVisitId, status: OperationalHoldStatus.ACTIVE },
      });
      return activeHolds > 0;
    }

    const gatePass =
      target.stage === CheckpointStage.GATE_OUT
        ? await tx.gatePass.findFirst({
            where: { containerVisitId: target.containerVisitId, status: GatePassStatus.ACTIVE },
            select: { id: true },
            orderBy: { expiresAt: 'desc' },
          })
        : null;
    const ctx: CheckpointContext = {
      icdId,
      containerVisitId: target.containerVisitId,
      ...(target.truckVisitId ? { truckVisitId: target.truckVisitId } : {}),
      ...(gatePass ? { gatePassId: gatePass.id } : {}),
      now: new Date(),
    };
    const evaluation = await this.checkpointService.evaluate(tx, target.stage, ctx);
    return evaluation.results.some((result) => result.code === target.checkpointCode && result.status === 'FAIL');
  }

  private notFoundError(): NotFoundException {
    return new NotFoundException({
      code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_NOT_FOUND,
      message: 'Không tìm thấy Trouble Case.',
    });
  }

  private closedError(): ConflictException {
    return new ConflictException({
      code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_CLOSED,
      message: 'Trouble Case đã được xử lý.',
    });
  }
```

> `CheckpointStage` giờ được import như giá trị (không còn `type`), vì `isStillFailing` so sánh với `CheckpointStage.GATE_OUT`.

- [ ] **Step 4: Viết DTO, controller, module**

```ts
// src/modules/workflow/dto/override-trouble-case.dto.ts
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class OverrideTroubleCaseDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Lý do duyệt vượt phải là chuỗi.' })
  @MinLength(10, { message: 'Lý do duyệt vượt phải có ít nhất 10 ký tự.' })
  @MaxLength(2000, { message: 'Lý do duyệt vượt tối đa 2000 ký tự.' })
  reason!: string;
}
```

```ts
// src/modules/workflow/controllers/trouble-case.controller.ts
import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { OverrideTroubleCaseDto } from '../dto/override-trouble-case.dto';
import { TroubleCaseService } from '../services/trouble-case.service';

@Controller('trouble-cases')
export class TroubleCaseController {
  constructor(private readonly troubleCaseService: TroubleCaseService) {}

  @Permissions(PERMISSION_CODES.TROUBLE_GATE_OVERRIDE)
  @Post(':id/override')
  @HttpCode(200)
  async override(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OverrideTroubleCaseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.troubleCaseService.override(id, body.reason, actor) };
  }

  @Permissions(PERMISSION_CODES.CONTAINER_UPDATE)
  @Post(':id/recheck')
  @HttpCode(200)
  async recheck(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.troubleCaseService.recheck(id, actor) };
  }
}
```

```ts
// src/modules/workflow/workflow.module.ts
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ContainersModule } from '../containers/containers.module';
import { TroubleCaseController } from './controllers/trouble-case.controller';
import { CheckpointService } from './services/checkpoint.service';
import { TroubleCaseService } from './services/trouble-case.service';
import { WorkflowSettingsService } from './services/workflow-settings.service';

@Module({
  imports: [PrismaModule, ContainersModule],
  controllers: [TroubleCaseController],
  providers: [WorkflowSettingsService, CheckpointService, TroubleCaseService],
  exports: [WorkflowSettingsService, CheckpointService, TroubleCaseService],
})
export class WorkflowModule {}
```

`src/app.module.ts`:
- Sau dòng `import { TroubleGateModule } from './modules/trouble-gate/trouble-gate.module';` thêm:
  ```ts
  import { WorkflowModule } from './modules/workflow/workflow.module';
  ```
- Trong mảng `imports`, sau dòng `    TroubleGateModule,` thêm `    WorkflowModule,`.

`AuditService` đến từ `AuditModule` (`@Global`) nên `WorkflowModule` không cần import.

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/workflow/services/trouble-case.service.spec.ts src/modules/workflow/controllers/trouble-case.controller.spec.ts src/modules/workflow/workflow.module.spec.ts`

Expected: `Test Suites: 3 passed, 3 total` và `Tests: 22 passed, 22 total` (18 + 3 + 1).

- [ ] **Step 6: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/workflow`
- `pnpm --filter @icd/api typecheck`
- `pnpm --filter @icd/api build`

Expected:
- `Test Suites: 10 passed, 10 total`, `Tests: 69 passed, 69 total`.
- Typecheck exit 0; build exit 0.

File đã đổi:
- `trouble-case.service.ts` (+ spec)
- `dto/override-trouble-case.dto.ts`
- `controllers/trouble-case.controller.ts` (+ spec)
- `workflow.module.ts` (+ spec)
- `app.module.ts`

---

## Task 11: `TruckAppointmentService.markCheckedInInTx` / `completeInTx`

**Files:**
- Modify: `src/modules/truck-appointments/services/truck-appointment.service.ts`
- Test: `src/modules/truck-appointments/services/truck-appointment.service.spec.ts` (nối thêm)

**Thiết kế**
- `markCheckedInInTx(tx, appointmentId, truckVisitId)`:
  - Chỉ tác động lịch còn mở (`BOOKED`, `CONFIRMED`, `CHECKED_IN`). Lịch đã đóng thì bỏ qua, không ném lỗi.
  - Chỉ gắn `truckVisitId` khi lịch chưa có truck visit **và** truck visit đó chưa thuộc lịch khác. Cột `truckVisitId` là `@unique`, nên gắn trùng sẽ ném P2002 và làm hỏng cả transaction gate-in.
  - Trường hợp này xảy ra khi một xe chở 2 container và cả hai khớp cùng một lịch.
- `completeInTx(tx, appointmentId)`: chuyển `COMPLETED` bằng `updateMany` có điều kiện trạng thái mở, nên gọi lại nhiều lần vẫn an toàn.

- [ ] **Step 1: Viết test (đang fail)**

Nối vào **cuối** `truck-appointment.service.spec.ts`, sau dấu `});` đóng `describe('TruckAppointmentService')`:

```ts
describe('TruckAppointmentService workflow hooks', () => {
  function makeTx(appointment: unknown, linkedElsewhere: { id: string } | null = null) {
    return {
      truckAppointment: {
        findFirst: jest.fn().mockResolvedValueOnce(appointment).mockResolvedValueOnce(linkedElsewhere),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
  }

  const service = new TruckAppointmentService({} as never);

  it('marks the matched appointment CHECKED_IN and links the truck visit', async () => {
    const tx = makeTx(makeAppt());

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'appt-1' },
      select: { status: true, truckVisitId: true },
    });
    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(2, {
      where: { truckVisitId: 'truck-1', id: { not: 'appt-1' } },
      select: { id: true },
    });
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN, truckVisitId: 'truck-1' },
    });
  });

  it('does not link a truck visit that already belongs to another appointment', async () => {
    const tx = makeTx(makeAppt(), { id: 'appt-2' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('keeps the truck visit already linked to the appointment', async () => {
    const tx = makeTx({ ...makeAppt({ status: AppointmentStatus.CHECKED_IN }), truckVisitId: 'truck-0' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenCalledTimes(1);
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('ignores an appointment that is already closed', async () => {
    const tx = makeTx(makeAppt({ status: AppointmentStatus.COMPLETED }));

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).not.toHaveBeenCalled();
  });

  it('completes only an appointment that is still open', async () => {
    const tx = makeTx(null);

    await service.completeInTx(tx as never, 'appt-1');

    expect(tx.truckAppointment.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'appt-1',
        status: { in: [AppointmentStatus.BOOKED, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN] },
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/truck-appointments/services/truck-appointment.service.spec.ts`

Expected: suite FAIL với `TS2339: Property 'markCheckedInInTx' does not exist on type 'TruckAppointmentService'` (và tương tự cho `completeInTx`).

- [ ] **Step 3: Viết code**

Trong `truck-appointment.service.ts`:

1. Thêm import sau dòng `import { AppointmentStatus, TruckVisitStatus } from '../../../generated/prisma/enums';`:

```ts
import type { Prisma } from '../../../generated/prisma/client';
```

2. Thêm hằng số ngay trước `@Injectable()`:

```ts
/** Lịch hẹn còn mở: gate-in/gate-out còn được phép cập nhật. */
const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.BOOKED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
];
```

3. Thêm hai method vào cuối class, ngay trước dấu `}` đóng class:

```ts
  /**
   * Gate-in khớp lịch hẹn IN: chuyển CHECKED_IN và gắn truck visit nếu an toàn.
   * `truckVisitId` là unique, nên không gắn khi lịch đã có truck visit hoặc truck visit đã thuộc lịch khác.
   */
  async markCheckedInInTx(tx: Prisma.TransactionClient, appointmentId: string, truckVisitId: string): Promise<void> {
    const appointment = await tx.truckAppointment.findFirst({
      where: { id: appointmentId },
      select: { status: true, truckVisitId: true },
    });
    if (!appointment || !ACTIVE_APPOINTMENT_STATUSES.includes(appointment.status)) return;

    let linkTruckVisit = false;
    if (appointment.truckVisitId === null) {
      const linkedElsewhere = await tx.truckAppointment.findFirst({
        where: { truckVisitId, id: { not: appointmentId } },
        select: { id: true },
      });
      linkTruckVisit = linkedElsewhere === null;
    }

    await tx.truckAppointment.update({
      where: { id: appointmentId },
      data: { status: AppointmentStatus.CHECKED_IN, ...(linkTruckVisit ? { truckVisitId } : {}) },
    });
  }

  /** Gate-out khớp lịch hẹn OUT: chuyển COMPLETED nếu lịch còn mở. Gọi lại nhiều lần vẫn an toàn. */
  async completeInTx(tx: Prisma.TransactionClient, appointmentId: string): Promise<void> {
    await tx.truckAppointment.updateMany({
      where: { id: appointmentId, status: { in: ACTIVE_APPOINTMENT_STATUSES } },
      data: { status: AppointmentStatus.COMPLETED },
    });
  }
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/truck-appointments/services/truck-appointment.service.spec.ts`

Expected: `Tests: 16 passed, 16 total` (11 cũ + 5 mới).

- [ ] **Step 5: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/truck-appointments`
- `pnpm --filter @icd/api typecheck`

Expected: mọi suite của `truck-appointments` PASS; typecheck exit 0.

File đã đổi: `truck-appointment.service.ts` (+ spec).

---

## Task 12: `EirService.createInTx`

**Files:**
- Modify: `src/modules/eir/services/eir.service.ts`
- Test: `src/modules/eir/services/eir.service.spec.ts` (nối thêm)

**Thiết kế**
- Tách phần ghi DB của `createEir` thành `createInTx(tx, input)`, để gate-out tạo EIR `GATE_OUT` trong **cùng** transaction xác nhận ra cổng.
- `createEir` giữ nguyên chữ ký và hành vi: kiểm tra visit, mở `$transaction`, gọi `createInTx`, rồi `findById`.
- `CreateEirInTxInput` là type mới, export từ `eir.service.ts`.
- `EirModule` đã `exports: [EirService]`, nên không cần sửa module.

- [ ] **Step 1: Viết test (đang fail)**

Trong `eir.service.spec.ts`:

1. Sửa dòng import enum thành:

```ts
import { ContainerConditionCode, DamageFace, EirType, SealStatus } from '../../../generated/prisma/client';
```

2. Nối vào cuối file:

```ts
describe('EirService.createInTx', () => {
  function buildTx() {
    return {
      eirRecord: { create: jest.fn().mockResolvedValue({ id: 'eir-9' }) },
      containerDamage: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      containerReception: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
  }

  it('creates a GATE_OUT record with defaults inside the caller transaction', async () => {
    const prisma = buildPrisma();
    const service = new EirService(prisma as unknown as PrismaService);
    const tx = buildTx();

    const record = await service.createInTx(tx as never, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      eirType: EirType.GATE_OUT,
      actorId: 'user-1',
    });

    expect(record.id).toBe('eir-9');
    expect(tx.eirRecord.create).toHaveBeenCalledWith({
      data: {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        eirType: EirType.GATE_OUT,
        conditionCode: ContainerConditionCode.SOUND,
        sealStatus: SealStatus.NOT_APPLICABLE,
        sealNumber: null,
        overallNotes: null,
        pdfUrl: null,
        createdById: 'user-1',
      },
    });
    expect(tx.containerDamage.createMany).not.toHaveBeenCalled();
    expect(tx.containerReception.updateMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('stores inline damages and links the reception for GATE_IN', async () => {
    const service = new EirService(buildPrisma() as unknown as PrismaService);
    const tx = buildTx();

    await service.createInTx(tx as never, {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      eirType: EirType.GATE_IN,
      actorId: 'user-1',
      conditionCode: ContainerConditionCode.MINOR_DAMAGE,
      sealStatus: SealStatus.INTACT,
      sealNumber: 'SEAL-01',
      damages: [{ face: DamageFace.ROOF, notes: 'Móp nhẹ' }],
    });

    expect(tx.containerDamage.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          containerVisitId: 'visit-1',
          eirRecordId: 'eir-9',
          face: DamageFace.ROOF,
          damageType: null,
          notes: 'Móp nhẹ',
          recordedById: 'user-1',
        }),
      ],
    });
    expect(tx.containerReception.updateMany).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', eirRecordId: null },
      data: { eirRecordId: 'eir-9' },
    });
  });

  it('createEir delegates to createInTx with the actor site and id', async () => {
    const tx = buildTx();
    const prisma = buildPrisma({ $transaction: jest.fn(async (cb: (client: unknown) => unknown) => cb(tx)) });
    const service = new EirService(prisma as unknown as PrismaService);
    const spy = jest.spyOn(service, 'createInTx');

    await service.createEir({ containerVisitId: 'visit-1', eirType: EirType.GATE_IN }, actor);

    expect(spy).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ siteId: 'site-1', actorId: 'user-1', containerVisitId: 'visit-1', eirType: EirType.GATE_IN }),
    );
    expect(tx.eirRecord.create).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/eir/services/eir.service.spec.ts`

Expected: suite FAIL với `TS2339: Property 'createInTx' does not exist on type 'EirService'`.

- [ ] **Step 3: Viết code**

Trong `eir.service.ts`:

1. Thay hai dòng import:
   - `import type { Prisma } from '../../../generated/prisma/client';`
   - `import { CreateEirDto } from '../dtos/create-eir.dto';`

   bằng:

```ts
import type { ContainerConditionCode, EirType, Prisma, SealStatus } from '../../../generated/prisma/client';
import { CreateContainerDamageInlineDto, CreateEirDto } from '../dtos/create-eir.dto';
```

2. Thêm type ngay trước `@Injectable()`:

```ts
/** Đầu vào của `createInTx`; caller tự kiểm tra visit thuộc site. */
export type CreateEirInTxInput = {
  siteId: string;
  containerVisitId: string;
  eirType: EirType;
  actorId: string;
  conditionCode?: ContainerConditionCode;
  sealStatus?: SealStatus;
  sealNumber?: string | null;
  overallNotes?: string | null;
  pdfUrl?: string | null;
  damages?: CreateContainerDamageInlineDto[];
};
```

3. Thay toàn bộ method `createEir` bằng hai method sau:

```ts
  /**
   * Tạo EirRecord + các ContainerDamage inline.
   * Nếu có ContainerReception đã tồn tại cho visit, tự động cập nhật
   * eirRecordId trên reception để liên kết cross-reference.
   */
  async createEir(dto: CreateEirDto, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: dto.containerVisitId, icdId: actor.icdId },
      select: { id: true },
    });

    if (!visit) {
      throw new NotFoundException({
        code: EIR_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    const eir = await this.prisma.$transaction((tx) =>
      this.createInTx(tx, { ...dto, siteId: actor.icdId, actorId: actor.id }),
    );

    return this.findById(eir.id, actor);
  }

  /** Ghi EIR trong transaction của caller (gate-out dùng để tạo EIR `GATE_OUT` nguyên tử với việc ra cổng). */
  async createInTx(tx: Prisma.TransactionClient, input: CreateEirInTxInput) {
    const record = await tx.eirRecord.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        eirType: input.eirType,
        conditionCode: input.conditionCode ?? 'SOUND',
        sealStatus: input.sealStatus ?? 'NOT_APPLICABLE',
        sealNumber: input.sealNumber ?? null,
        overallNotes: input.overallNotes ?? null,
        pdfUrl: input.pdfUrl ?? null,
        createdById: input.actorId,
      },
    });

    if (input.damages && input.damages.length > 0) {
      await tx.containerDamage.createMany({
        data: input.damages.map((d) => ({
          containerVisitId: input.containerVisitId,
          eirRecordId: record.id,
          face: d.face,
          damageType: d.damageType ?? null,
          repairMethod: d.repairMethod ?? null,
          cedexComponent: d.cedexComponent ?? null,
          cedexDamageCode: d.cedexDamageCode ?? null,
          cedexRepairCode: d.cedexRepairCode ?? null,
          position: d.position ?? null,
          severity: d.severity ?? null,
          photoUrl: d.photoUrl ?? null,
          notes: d.notes ?? null,
          recordedById: input.actorId,
        })),
      });
    }

    // Cross-reference: only link GATE_IN EIR to ContainerReception (design spec §4.4 note 5)
    if (input.eirType === 'GATE_IN') {
      await tx.containerReception.updateMany({
        where: { containerVisitId: input.containerVisitId, eirRecordId: null },
        data: { eirRecordId: record.id },
      });
    }

    return record;
  }
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/eir/services/eir.service.spec.ts`

Expected: `Tests: 8 passed, 8 total` (5 cũ + 3 mới).

- [ ] **Step 5: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/eir`
- `pnpm --filter @icd/api typecheck`

Expected: mọi suite của `eir` PASS; typecheck exit 0.

File đã đổi: `eir.service.ts` (+ spec).

---

## Task 13: Móc Gate-in (kể cả khối giữ hàng)

**Files:**
- Modify: `src/modules/gate-in/gate-in.service.ts`, `src/modules/gate-in/gate-in.module.ts`
- Test: `src/modules/gate-in/gate-in.service.spec.ts` (viết lại toàn bộ)

**Thiết kế**
- `now = new Date()` dùng chung cho cả hai pha.
- `ctx = { icdId: actor.icdId, containerVisitId: visitId, truckVisitId: dto.truckVisitId, now }`.
- Trước `$transaction`:
  - Gọi `checkpointService.assertPassable(CheckpointStage.GATE_IN, ctx, actor)`.
  - Không đạt → 409 `CHECKPOINT_FAILED`. Case đã được commit, chưa ghi gì của gate-in.
- Trong transaction:
  - Ngay sau khi validate truck visit (bước 4), gọi `verifyInTx`. Lúc đó visit vẫn ở `AUTHORIZED`, đúng `STAGE_ELIGIBLE_STATES.GATE_IN`.
  - Sau `markInYardByGateIn`, nếu `evaluation.matchedAppointmentId` khác null thì gọi `truckAppointmentService.markCheckedInInTx(tx, matchedAppointmentId, truckCtx.id)`.
- Khối giữ hàng: thay `containerVisit.update({ troubleGateAt })` bằng:
  - `troubleCaseService.openInTx` mở case `OPERATIONAL_HOLD`, stage `GATE_IN`, `overridable: false`, `detailJson: { activeHoldCount }`;
  - rồi `troubleCaseService.syncTroubleGate(tx, visitId, actor.id)`.
  - Vẫn ghi event `TROUBLE_GATE_REDIRECT` như cũ.
  - Gate-in **không** bị chặn: container vẫn vào bãi nhưng nằm ở Trouble Gate. Chỉ có cách release hold (Task 16) mới đóng được case này.
- Thứ tự khoá trong `verifyInTx`: visit (đã khoá bởi `lockForGateIn`, khoá lại cùng transaction không sao) → case.

- [ ] **Step 1: Viết lại spec (đang fail)**

Thay toàn bộ `src/modules/gate-in/gate-in.service.spec.ts` bằng:

```ts
/**
 * gate-in.service.spec.ts
 *
 * Unit tests for GateInService.gateIn:
 *   (a) EirRecord creation inside the transaction + eirRecordId in response
 *   (b) TROUBLE_GATE_REDIRECT event + OPERATIONAL_HOLD trouble case when holds are active
 *   (c) GATE_IN checkpoint (assertPassable before, verifyInTx inside the transaction)
 *   (d) Matched IN appointment is marked CHECKED_IN
 */
import { ConflictException } from '@nestjs/common';
import { GateInService } from './gate-in.service';
import { CheckpointStage, ContainerConditionCode, EirType, SealStatus } from '../../generated/prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { ContainerVisitTransitionService } from '../containers/services/container-visit-transition.service';
import type { TruckVisitTransitionService } from '../truck-visits/services/truck-visit-transition.service';
import type { MovementOrdersService } from '../movement-orders/movement-orders.service';
import type { GateInPolicy } from './policies/gate-in.policy';
import type { ContainerEventService } from '../containers/services/container-event.service';
import type { EdiOutboxService } from '../edi/services/edi-outbox.service';
import type { TruckAppointmentService } from '../truck-appointments/services/truck-appointment.service';
import type { CheckpointService } from '../workflow/services/checkpoint.service';
import type { TroubleCaseService } from '../workflow/services/trouble-case.service';
import { CONTAINER_EVENT_TYPES } from '../containers/constants/container-event-types.constants';
import { CHECKPOINT_CODES, WORKFLOW_ERROR_CODES } from '../workflow/constants/checkpoint-codes.constants';

const actor: AuthenticatedUser = {
  id: 'user-1',
  icdId: 'site-1',
  sessionId: 'sess-1',
  name: 'Tester',
  email: 'test@test.com',
  roleCodes: ['GATE_STAFF'],
  permissionCodes: ['gate.in'],
  consigneeId: null,
};

const dto = {
  truckVisitId: 'truck-1',
  actualSeal: 'SEAL001',
  conditionCode: ContainerConditionCode.SOUND,
};

function buildMocks(holdCount = 0, matchedAppointmentId: string | null = null) {
  const eirRecord = {
    id: 'eir-1',
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    eirType: EirType.GATE_IN,
    conditionCode: ContainerConditionCode.SOUND,
    sealStatus: SealStatus.INTACT,
    createdAt: new Date(),
  };
  const reception = { id: 'reception-1', receivedAt: new Date() };

  const tx = {
    containerReception: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(reception),
    },
    eirRecord: {
      create: jest.fn().mockResolvedValue(eirRecord),
    },
    containerVisit: {
      update: jest.fn().mockResolvedValue({}),
    },
    operationalHold: {
      count: jest.fn().mockResolvedValue(holdCount),
    },
  };

  const prisma = {
    $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(tx)),
    containerReception: {
      findUnique: jest.fn().mockResolvedValue({
        ...reception,
        containerVisit: {
          container: { containerNumber: 'CONT1234567' },
          sealNo: 'SEAL001',
        },
        receivedBy: { id: 'user-1', name: 'Tester' },
        truckVisit: { id: 'truck-1', licensePlate: 'ABC-1234', transporter: null },
        eirRecord: eirRecord,
      }),
    },
  } as unknown as PrismaService;

  const containerTransitionService = {
    lockForGateIn: jest.fn().mockResolvedValue({
      id: 'visit-1',
      state: 'AUTHORIZED',
      expectedSeal: 'SEAL001',
    }),
    markInYardByGateIn: jest.fn().mockResolvedValue(undefined),
  } as unknown as ContainerVisitTransitionService;

  const truckVisitTransitionService = {
    getGateInContextOrThrow: jest.fn().mockResolvedValue({ id: 'truck-1' }),
    markInProgress: jest.fn().mockResolvedValue(undefined),
    completeIfAllContainersGateIn: jest.fn().mockResolvedValue(undefined),
  } as unknown as TruckVisitTransitionService;

  const movementOrdersService = {
    getUsableForGateInOrThrow: jest.fn().mockResolvedValue(undefined),
  } as unknown as MovementOrdersService;

  const gateInPolicy = {
    checkSeal: jest.fn().mockReturnValue({
      actualSeal: 'SEAL001',
      comparison: 'MATCH',
    }),
    assertSealMismatchHasNote: jest.fn(),
  } as unknown as GateInPolicy;

  const containerEventService = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as ContainerEventService;

  const ediOutboxService = {
    enqueueCodecoGateIn: jest.fn().mockResolvedValue(undefined),
  } as unknown as EdiOutboxService;

  const checkpointService = {
    assertPassable: jest.fn().mockResolvedValue(undefined),
    verifyInTx: jest.fn().mockResolvedValue({ stage: CheckpointStage.GATE_IN, results: [], matchedAppointmentId }),
  };

  const troubleCaseService = {
    openInTx: jest.fn().mockResolvedValue({ id: 'case-hold' }),
    syncTroubleGate: jest.fn().mockResolvedValue(true),
  };

  const truckAppointmentService = {
    markCheckedInInTx: jest.fn().mockResolvedValue(undefined),
  };

  return {
    prisma,
    tx,
    containerTransitionService,
    truckVisitTransitionService,
    movementOrdersService,
    gateInPolicy,
    containerEventService,
    ediOutboxService,
    checkpointService,
    troubleCaseService,
    truckAppointmentService,
  };
}

function makeService(mocks: ReturnType<typeof buildMocks>): GateInService {
  return new GateInService(
    mocks.prisma,
    mocks.containerTransitionService,
    mocks.truckVisitTransitionService,
    mocks.movementOrdersService,
    mocks.gateInPolicy,
    mocks.containerEventService,
    mocks.ediOutboxService,
    mocks.checkpointService as unknown as CheckpointService,
    mocks.troubleCaseService as unknown as TroubleCaseService,
    mocks.truckAppointmentService as unknown as TruckAppointmentService,
  );
}

describe('GateInService.gateIn Phase 2 — EirRecord creation', () => {
  it('creates EirRecord inside transaction and returns eirRecordId', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    const result = await service.gateIn('visit-1', dto, actor);

    const txArg = (mocks.prisma.$transaction as jest.Mock).mock.calls[0];
    expect(txArg).toBeDefined();
    expect(result.eirRecordId).toBe('eir-1');
    expect(result.hasTroubleGate).toBe(false);
    expect(result.nextAction).toBe('YARD_ASSIGN');
  });

  it('returns nextAction TROUBLE_GATE when activeHoldCount > 0', async () => {
    const mocks = buildMocks(2);
    const service = makeService(mocks);

    const result = await service.gateIn('visit-1', dto, actor);

    expect(result.hasTroubleGate).toBe(true);
    expect(result.nextAction).toBe('TROUBLE_GATE');
    expect(result.eirRecordId).toBe('eir-1');
  });

  it('emits TROUBLE_GATE_REDIRECT event when activeHoldCount > 0', async () => {
    const mocks = buildMocks(3);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.containerEventService.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        containerVisitId: 'visit-1',
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_REDIRECT,
      }),
    );
  });

  it('does not emit TROUBLE_GATE_REDIRECT when activeHoldCount is 0', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    const troubleGateCalls = (mocks.containerEventService.record as jest.Mock).mock.calls.filter(
      ([, args]: [unknown, { eventType?: string }]) =>
        args?.eventType === CONTAINER_EVENT_TYPES.TROUBLE_GATE_REDIRECT,
    );
    expect(troubleGateCalls).toHaveLength(0);
  });

  it('throws ConflictException when visit already has a reception', async () => {
    const mocks = buildMocks(0);
    (mocks.prisma.$transaction as jest.Mock).mockImplementation(
      async (cb: (tx: unknown) => unknown) =>
        cb({
          containerReception: {
            findUnique: jest.fn().mockResolvedValue({ id: 'existing-reception' }),
          },
        }),
    );
    const service = makeService(mocks);

    await expect(service.gateIn('visit-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('GateInService.gateIn — ContPark checkpoint', () => {
  it('stops before the business transaction when the GATE_IN checkpoint fails', async () => {
    const mocks = buildMocks(0);
    mocks.checkpointService.assertPassable.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );
    const service = makeService(mocks);

    await expect(service.gateIn('visit-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(mocks.checkpointService.assertPassable).toHaveBeenCalledWith(
      CheckpointStage.GATE_IN,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1', truckVisitId: 'truck-1' }),
      actor,
    );
    expect(mocks.prisma.$transaction as jest.Mock).not.toHaveBeenCalled();
  });

  it('verifies the GATE_IN checkpoint inside the transaction before creating the EIR', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.checkpointService.verifyInTx).toHaveBeenCalledWith(
      mocks.tx,
      CheckpointStage.GATE_IN,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1', truckVisitId: 'truck-1' }),
      actor,
    );
    const verifyOrder = mocks.checkpointService.verifyInTx.mock.invocationCallOrder[0] ?? 0;
    const eirOrder = mocks.tx.eirRecord.create.mock.invocationCallOrder[0] ?? 0;
    expect(verifyOrder).toBeGreaterThan(0);
    expect(verifyOrder).toBeLessThan(eirOrder);
  });

  it('marks the matched IN appointment CHECKED_IN with the truck visit', async () => {
    const mocks = buildMocks(0, 'appt-in');
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.truckAppointmentService.markCheckedInInTx).toHaveBeenCalledWith(mocks.tx, 'appt-in', 'truck-1');
  });

  it('does not touch appointments when no appointment matched', async () => {
    const mocks = buildMocks(0, null);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.truckAppointmentService.markCheckedInInTx).not.toHaveBeenCalled();
  });

  it('opens a non-overridable OPERATIONAL_HOLD case and syncs the Trouble Gate when holds are active', async () => {
    const mocks = buildMocks(2);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.troubleCaseService.openInTx).toHaveBeenCalledWith(
      mocks.tx,
      {
        siteId: 'site-1',
        containerVisitId: 'visit-1',
        truckVisitId: 'truck-1',
        stage: CheckpointStage.GATE_IN,
        checkpointCode: CHECKPOINT_CODES.OPERATIONAL_HOLD,
        overridable: false,
        detailJson: { activeHoldCount: 2 },
      },
      'user-1',
    );
    expect(mocks.troubleCaseService.syncTroubleGate).toHaveBeenCalledWith(mocks.tx, 'visit-1', 'user-1');
    expect(mocks.tx.containerVisit.update).not.toHaveBeenCalled();
  });

  it('opens no case when there is no active hold', async () => {
    const mocks = buildMocks(0);
    const service = makeService(mocks);

    await service.gateIn('visit-1', dto, actor);

    expect(mocks.troubleCaseService.openInTx).not.toHaveBeenCalled();
    expect(mocks.troubleCaseService.syncTroubleGate).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/gate-in/gate-in.service.spec.ts`

Expected: suite FAIL với `TS2554: Expected 7 arguments, but got 10.` tại `makeService`.

- [ ] **Step 3: Viết code**

`src/modules/gate-in/gate-in.service.ts`:

1. Thay dòng import Prisma (dòng 3) bằng:

```ts
import { CheckpointStage, ContainerConditionCode, EirType, MovementOrderStatus, OperationalHoldStatus, Prisma, SealStatus, TruckVisitStatus } from '../../generated/prisma/client';
```

2. Sau dòng `import { EdiOutboxService } from '../edi/services/edi-outbox.service';` thêm:

```ts
import { TruckAppointmentService } from '../truck-appointments/services/truck-appointment.service';
import { CHECKPOINT_CODES } from '../workflow/constants/checkpoint-codes.constants';
import { CheckpointService } from '../workflow/services/checkpoint.service';
import { TroubleCaseService } from '../workflow/services/trouble-case.service';
import type { CheckpointContext } from '../workflow/types/checkpoint.types';
```

3. Thay constructor bằng:

```ts
  constructor(
    private readonly prisma: PrismaService,
    private readonly containerTransitionService: ContainerVisitTransitionService,
    private readonly truckVisitTransitionService: TruckVisitTransitionService,
    private readonly movementOrdersService: MovementOrdersService,
    private readonly gateInPolicy: GateInPolicy,
    private readonly containerEventService: ContainerEventService,
    private readonly ediOutboxService: EdiOutboxService,
    private readonly checkpointService: CheckpointService,
    private readonly troubleCaseService: TroubleCaseService,
    private readonly truckAppointmentService: TruckAppointmentService,
  ) {}
```

4. Thay toàn bộ JSDoc + method `gateIn` (từ `/**` trước `async gateIn(` tới `}` đóng method, trước `async getReceptionByVisitId`) bằng:

```ts
  /**
   * Gate-in (luồng ContPark):
   * 0. Chốt GATE_IN pha 1 (`assertPassable`): lịch hẹn IN. Không đạt → mở Trouble Case, 409 CHECKPOINT_FAILED.
   * 1. Lock Container Visit (kiểm tra state AUTHORIZED).
   * 2. Kiểm tra chưa có Reception.
   * 3. Kiểm tra Movement Order AUTHORIZED + còn hạn.
   * 4. Lock & Validate Truck Visit (ARRIVED/IN_PROGRESS, có chứa container này).
   * 5. Chốt GATE_IN pha 2 (`verifyInTx`): đánh giá lại trong transaction, tiêu thụ override.
   * 6. So sánh Seal & validate note nếu lệch.
   * 7. Tạo EirRecord (GATE_IN) + ContainerReception với eirRecordId.
   * 8. Chuyển Container Visit sang IN_YARD; lịch hẹn IN khớp → CHECKED_IN.
   * 9. Ghi timeline GATE_IN_SEAL_MISMATCH nếu seal lệch.
   * 10. Truck Visit → IN_PROGRESS / COMPLETED; EDI CODECO.
   * 11. Có hold ACTIVE → Trouble Case OPERATIONAL_HOLD (không duyệt vượt được) + Trouble Gate + TROUBLE_GATE_REDIRECT.
   */
  async gateIn(visitId: string, dto: CreateContainerReceptionDto, actor: AuthenticatedUser) {
    const checkpointCtx: CheckpointContext = {
      icdId: actor.icdId,
      containerVisitId: visitId,
      truckVisitId: dto.truckVisitId,
      now: new Date(),
    };
    await this.checkpointService.assertPassable(CheckpointStage.GATE_IN, checkpointCtx, actor);

    const { receptionId, sealComparison, eirRecordId, hasTroubleGate } = await this.prisma.$transaction(async (tx) => {
      const containerCtx = await this.containerTransitionService.lockForGateIn(
        tx,
        visitId,
        actor.icdId,
      );

      const existingReception = await tx.containerReception.findUnique({
        where: { containerVisitId: visitId },
      });

      if (existingReception) {
        throw new ConflictException({
          code: GATE_IN_ERROR_CODES.RECEPTION_EXISTS,
          message: 'Container Visit này đã được Gate-in tiếp nhận trước đó.',
        });
      }

      await this.movementOrdersService.getUsableForGateInOrThrow(tx, visitId, actor.icdId);

      const truckCtx = await this.truckVisitTransitionService.getGateInContextOrThrow(
        tx,
        dto.truckVisitId,
        visitId,
        actor.icdId,
      );

      const evaluation = await this.checkpointService.verifyInTx(tx, CheckpointStage.GATE_IN, checkpointCtx, actor);

      const sealResult = this.gateInPolicy.checkSeal(containerCtx.expectedSeal, dto.actualSeal);

      this.gateInPolicy.assertSealMismatchHasNote(sealResult, dto.conditionNotes);

      // Phase 2 — A-8: Tạo EirRecord (GATE_IN) trước trong cùng transaction
      // Derive sealStatus from actual seal check result
      const derivedSealStatus: SealStatus =
        sealResult.comparison === 'MATCH'
          ? SealStatus.INTACT
          : sealResult.comparison === 'MISMATCH'
          ? SealStatus.BROKEN
          : sealResult.actualSeal === null || sealResult.actualSeal === ''
          ? SealStatus.MISSING
          : SealStatus.NOT_APPLICABLE;

      const eirRecord = await tx.eirRecord.create({
        data: {
          siteId: actor.icdId,
          containerVisitId: visitId,
          eirType: EirType.GATE_IN,
          conditionCode: dto.conditionCode ?? ContainerConditionCode.SOUND,
          sealStatus: derivedSealStatus,
          sealNumber: sealResult.actualSeal,
          createdById: actor.id,
        },
      });

      const reception = await tx.containerReception.create({
        data: {
          containerVisitId: visitId,
          truckVisitId: dto.truckVisitId,
          actualSeal: sealResult.actualSeal,
          actualWeight:
            dto.actualWeight !== undefined ? new Prisma.Decimal(dto.actualWeight) : null,
          conditionCode: dto.conditionCode,
          conditionNotes: dto.conditionNotes,
          photoRef: dto.photoRef,
          receivedById: actor.id,
          receivedAt: new Date(),
          eirRecordId: eirRecord.id,
        },
      });

      await this.containerTransitionService.markInYardByGateIn(tx, {
        visitId,
        icdId: actor.icdId,
        receptionId: reception.id,
        truckVisitId: dto.truckVisitId,
        gateInAt: reception.receivedAt,
        actorUserId: actor.id,
        actualSeal: sealResult.actualSeal,
        actualWeight: dto.actualWeight,
        conditionCode: dto.conditionCode,
        sealComparison: sealResult.comparison,
      });

      if (evaluation.matchedAppointmentId) {
        await this.truckAppointmentService.markCheckedInInTx(tx, evaluation.matchedAppointmentId, truckCtx.id);
      }

      if (sealResult.comparison === 'MISMATCH') {
        await this.containerEventService.record(tx, {
          containerVisitId: visitId,
          eventType: CONTAINER_EVENT_TYPES.GATE_IN_SEAL_MISMATCH,
          actorUserId: actor.id,
          referenceType: 'container_reception',
          referenceId: reception.id,
          note: `Cảnh báo lệch Seal: Hồ sơ [${containerCtx.expectedSeal}], Thực tế [${sealResult.actualSeal}]. Ghi chú: ${dto.conditionNotes ?? 'N/A'}`,
          metadataJson: {
            expectedSeal: containerCtx.expectedSeal,
            actualSeal: sealResult.actualSeal,
            conditionNotes: dto.conditionNotes ?? null,
          },
        });
      }

      await this.truckVisitTransitionService.markInProgress(tx, truckCtx.id, actor.id);

      await this.truckVisitTransitionService.completeIfAllContainersGateIn(
        tx,
        truckCtx.id,
        actor.id,
      );

      await this.ediOutboxService.enqueueCodecoGateIn(
        visitId,
        actor.icdId,
        tx,
      );

      // Giữ hàng ACTIVE → Trouble Case OPERATIONAL_HOLD (không duyệt vượt) + Trouble Gate + TROUBLE_GATE_REDIRECT
      const activeHoldCount = await tx.operationalHold.count({
        where: {
          containerVisitId: visitId,
          status: OperationalHoldStatus.ACTIVE,
        },
      });

      let hasTroubleGate = false;
      if (activeHoldCount > 0) {
        await this.troubleCaseService.openInTx(
          tx,
          {
            siteId: actor.icdId,
            containerVisitId: visitId,
            truckVisitId: truckCtx.id,
            stage: CheckpointStage.GATE_IN,
            checkpointCode: CHECKPOINT_CODES.OPERATIONAL_HOLD,
            overridable: false,
            detailJson: { activeHoldCount },
          },
          actor.id,
        );
        await this.troubleCaseService.syncTroubleGate(tx, visitId, actor.id);
        hasTroubleGate = true;
        await this.containerEventService.record(tx, {
          containerVisitId: visitId,
          eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_REDIRECT,
          actorUserId: actor.id,
          referenceType: 'container_reception',
          referenceId: reception.id,
          note: `Chuyển Trouble Gate: ${activeHoldCount} giữ hàng ACTIVE tại thời điểm Gate-in.`,
          metadataJson: { activeHoldCount },
        });
      }

      return {
        receptionId: reception.id,
        sealComparison: sealResult.comparison,
        eirRecordId: eirRecord.id,
        hasTroubleGate,
      };
    });

    const receptionRecord = await this.prisma.containerReception.findUnique({
      where: { id: receptionId },
      include: CONTAINER_RECEPTION_DETAIL_INCLUDE,
    });

    if (!receptionRecord) {
      throw new NotFoundException({
        code: GATE_IN_ERROR_CODES.INVALID_STATE,
        message: 'Không tìm thấy bản ghi tiếp nhận sau khi tạo.',
      });
    }

    return {
      reception: mapContainerReception(receptionRecord),
      sealComparison,
      eirRecordId,
      hasTroubleGate,
      nextAction: hasTroubleGate ? 'TROUBLE_GATE' : 'YARD_ASSIGN',
    };
  }
```

`src/modules/gate-in/gate-in.module.ts` — thay toàn bộ bằng:

```ts
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ContainersModule } from '../containers/containers.module';
import { MovementOrdersModule } from '../movement-orders/movement-orders.module';
import { TruckVisitsModule } from '../truck-visits/truck-visits.module';
import { EdiModule } from '../edi/edi.module';
import { TruckAppointmentsModule } from '../truck-appointments/truck-appointments.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { GateInController } from './gate-in.controller';
import { GateInService } from './gate-in.service';
import { GateInPolicy } from './policies/gate-in.policy';

@Module({
  imports: [
    PrismaModule,
    ContainersModule,
    MovementOrdersModule,
    TruckVisitsModule,
    EdiModule,
    TruckAppointmentsModule,
    WorkflowModule,
  ],
  controllers: [GateInController],
  providers: [GateInService, GateInPolicy],
  exports: [GateInService, GateInPolicy],
})
export class GateInModule {}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/gate-in/gate-in.service.spec.ts`

Expected: `Tests: 11 passed, 11 total` (5 cũ + 6 mới).

- [ ] **Step 5: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/gate-in src/modules/workflow`
- `pnpm --filter @icd/api typecheck`

Expected: mọi suite PASS; typecheck exit 0.

File đã đổi: `gate-in.service.ts` (+ spec), `gate-in.module.ts`.

---

## Task 14: Readiness + phát hành Gate Pass

**Files:**
- Modify: `src/modules/gate-pass/constants/gate-pass-blocker-codes.constants.ts`
- Modify: `src/modules/gate-pass/services/gate-pass-readiness.service.ts` (+ spec)
- Modify: `src/modules/gate-pass/services/gate-pass.service.ts`, `src/modules/gate-pass/gate-pass.module.ts`
- Modify: `src/modules/gate-pass/services/gate-pass-qr.service.spec.ts` (thêm tham số constructor thứ 6)
- Create: `src/modules/gate-pass/services/gate-pass-issue.service.spec.ts`

**Thiết kế**

*Readiness*
- Thêm 3 blocker có cùng chuỗi với mã chốt: `REPAIR_PENDING`, `RELEASE_ORDER_MISSING`, `OUTBOUND_APPOINTMENT_MISSING`.
- Constructor thêm tham số thứ 5 `@Optional() checkpointService?: CheckpointService`. Spec cũ (4 tham số) vẫn biên dịch được.
- `evaluateReadiness(visitId, actor, mode, clientTx?, options = {})`, với `options.checkpointEvaluation?: CheckpointEvaluation`.
- Chỉ ở mode `ISSUE`:
  - Lấy kết quả từ `options.checkpointEvaluation`, nếu không có thì gọi `checkpointService.evaluate(db, GATE_PASS, ctx)`.
  - Mỗi kết quả `FAIL` thêm blocker tương ứng. `OVERRIDDEN`, `PASS` và `SKIPPED` không chặn.
- Mode `GATE_OUT` (`checkWithDb` của gate-out) **không** đánh giá lại chốt GATE_PASS. Lý do: override đã được tiêu thụ lúc phát hành, nên đánh giá lại sẽ chặn nhầm.
- `details.checkpoints: CheckpointResult[]` để UI hiển thị (rỗng khi không đánh giá).

*Phát hành Gate Pass*
- Trước `$transaction`: `assertPassable(GATE_PASS, ctx, actor)`, với `ctx = { icdId, containerVisitId: visitId, now }`.
- Trong transaction, sau vòng đối soát pass hết hạn:
  - Nếu visit đang `IN_YARD` thì `verifyInTx`.
  - Truyền kết quả vào readiness qua `options.checkpointEvaluation`, để readiness không đánh giá lần hai.
  - Visit không ở `IN_YARD` thì bỏ qua `verifyInTx`. Readiness sẽ trả 400 `GATE_PASS_NOT_READY` với `CONTAINER_NOT_IN_YARD` như cũ, không đổi thành 409.

- [ ] **Step 1: Viết test readiness (đang fail)**

Trong `gate-pass-readiness.service.spec.ts`:

1. Thay khối import đầu file (dòng 1–8) bằng:

```ts
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import { CheckpointStage, ContainerVisitStatus, Prisma } from '../../../generated/prisma/client';
import type { BillingReadinessService } from '../../billing/services/billing-readiness.service';
import type { OperationalHoldReadService } from '../../operational-holds/services/operational-hold-read.service';
import { CHECKPOINT_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointEvaluation, CheckpointResult } from '../../workflow/types/checkpoint.types';
import type { YardReadinessService } from '../../yard/services/yard-readiness.service';
import { GATE_PASS_BLOCKER_CODES } from '../constants/gate-pass-blocker-codes.constants';
import { GatePassReadinessService } from './gate-pass-readiness.service';
```

2. Thay toàn bộ hàm `fixture` bằng:

```ts
function fixture(
  state: ContainerVisitStatus = ContainerVisitStatus.IN_YARD,
  checkpointService?: { evaluate: jest.Mock },
) {
  const db = { containerVisit: { findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', state }) } };
  const yard = {
    checkWithDb: jest.fn().mockResolvedValue({
      currentLocation: { id: 'location-1', yardSlotId: 'slot-1' },
      activeOperations: { movementCount: 0, inspectionCount: 0, bookingCount: 0, hasActiveOperations: false },
      inspectionHoldCount: 0,
    }),
  };
  const holds = { findActiveWithDb: jest.fn().mockResolvedValue([]) };
  const billingData = {
    hasNoOrders: false,
    pendingOrders: [{ id: 'order-secret', orderNumber: 'SO-SECRET', status: 'DRAFT' }],
    unpaidInvoices: [{
      id: 'invoice-secret', invoiceNo: 'INV-SECRET', status: 'PARTIALLY_PAID',
      totalAmount: 1000000, paidAmount: 300000, outstandingAmount: 700000,
    }],
    unbilledServicesCount: 2,
    billingConfigMissing: false,
  };
  const billing = { checkWithDb: jest.fn().mockResolvedValue(billingData) };
  const service = new GatePassReadinessService(
    db as unknown as PrismaService,
    yard as unknown as YardReadinessService,
    holds as unknown as OperationalHoldReadService,
    billing as unknown as BillingReadinessService,
    checkpointService as unknown as CheckpointService | undefined,
  );
  return { db, billingData, billing, service };
}
```

3. Nối vào cuối file:

```ts
describe('Gate-pass readiness ContPark checkpoints', () => {
  const repair: CheckpointResult = {
    stage: CheckpointStage.GATE_PASS,
    code: CHECKPOINT_CODES.REPAIR_PENDING,
    status: 'FAIL',
    message: 'Container đang chờ hoặc đang sửa chữa; phải sửa xong mới được xuất.',
    overridable: true,
    troubleCaseId: 'case-1',
  };
  const releaseOrder: CheckpointResult = {
    stage: CheckpointStage.GATE_PASS,
    code: CHECKPOINT_CODES.RELEASE_ORDER_MISSING,
    status: 'OVERRIDDEN',
    message: 'Đã duyệt vượt.',
    overridable: true,
    troubleCaseId: 'case-2',
  };
  const outbound: CheckpointResult = {
    stage: CheckpointStage.GATE_PASS,
    code: CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING,
    status: 'PASS',
    message: 'Có lịch hẹn lấy hàng.',
    overridable: true,
  };
  const evaluation: CheckpointEvaluation = {
    stage: CheckpointStage.GATE_PASS,
    results: [repair, releaseOrder, outbound],
    matchedAppointmentId: null,
  };

  it('turns failing GATE_PASS checkpoints into blockers and exposes every result', async () => {
    const checkpoints = { evaluate: jest.fn().mockResolvedValue(evaluation) };
    const f = fixture(ContainerVisitStatus.IN_YARD, checkpoints);

    const result = await f.service.evaluateReadiness('visit-1', actor(['billing.read']));

    expect(checkpoints.evaluate).toHaveBeenCalledWith(
      f.db,
      CheckpointStage.GATE_PASS,
      expect.objectContaining({ icdId: 'icd-1', containerVisitId: 'visit-1' }),
    );
    expect(result.blockers).toContain(GATE_PASS_BLOCKER_CODES.REPAIR_PENDING);
    expect(result.blockers).not.toContain(GATE_PASS_BLOCKER_CODES.RELEASE_ORDER_MISSING);
    expect(result.blockers).not.toContain(GATE_PASS_BLOCKER_CODES.OUTBOUND_APPOINTMENT_MISSING);
    expect(result.details.checkpoints).toEqual([repair, releaseOrder, outbound]);
  });

  it('reuses the evaluation handed over by the caller', async () => {
    const checkpoints = { evaluate: jest.fn() };
    const f = fixture(ContainerVisitStatus.IN_YARD, checkpoints);
    const failing: CheckpointEvaluation = { ...evaluation, results: [{ ...outbound, status: 'FAIL' }] };

    const result = await f.service.evaluateReadiness(
      'visit-1',
      actor(['billing.read']),
      'ISSUE',
      f.db as unknown as Prisma.TransactionClient,
      { checkpointEvaluation: failing },
    );

    expect(checkpoints.evaluate).not.toHaveBeenCalled();
    expect(result.blockers).toContain(GATE_PASS_BLOCKER_CODES.OUTBOUND_APPOINTMENT_MISSING);
    expect(result.details.checkpoints).toEqual(failing.results);
  });

  it('does not evaluate GATE_PASS checkpoints for the gate-out recheck', async () => {
    const checkpoints = { evaluate: jest.fn() };
    const f = fixture(ContainerVisitStatus.GATE_PASS_ISSUED, checkpoints);

    const result = await f.service.checkWithDb(f.db as unknown as Prisma.TransactionClient, 'visit-1', 'icd-1');

    expect(checkpoints.evaluate).not.toHaveBeenCalled();
    expect(result.details.checkpoints).toEqual([]);
  });

  it('reports no checkpoints when no CheckpointService is wired', async () => {
    const f = fixture();

    const result = await f.service.evaluateReadiness('visit-1', actor(['billing.read']));

    expect(result.details.checkpoints).toEqual([]);
  });
});
```

- [ ] **Step 2: Viết test phát hành Gate Pass (đang fail)**

```ts
// src/modules/gate-pass/services/gate-pass-issue.service.spec.ts
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CheckpointStage, ContainerVisitStatus } from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { CheckpointEvaluation } from '../../workflow/types/checkpoint.types';
import type { IssueGatePassDto } from '../dto/issue-gate-pass.dto';
import { GatePassService } from './gate-pass.service';

type Dependencies = ConstructorParameters<typeof GatePassService>;

const actor = { id: 'user-1', icdId: 'site-1' } as AuthenticatedUser;
const dto = { ttlHours: 12 } as IssueGatePassDto;
const evaluation: CheckpointEvaluation = { stage: CheckpointStage.GATE_PASS, results: [], matchedAppointmentId: null };

function setup(state: ContainerVisitStatus = ContainerVisitStatus.IN_YARD) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    containerVisit: {
      findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', state, container: { containerNumber: 'MSCU1234567' } }),
    },
    gatePass: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({
        id: 'pass-1',
        code: 'GP-1',
        issuedAt: new Date('2026-12-09T08:00:00Z'),
        expiresAt: new Date('2026-12-09T20:00:00Z'),
      }),
    },
    icdSetting: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const prisma = { $transaction: jest.fn(async (cb: (client: unknown) => unknown) => cb(tx)) };
  const readiness = {
    evaluateReadiness: jest.fn().mockResolvedValue({ isReady: true, blockers: [], details: {} }),
  };
  const transitions = { issueGatePass: jest.fn().mockResolvedValue(undefined) };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const tokens = { create: jest.fn().mockReturnValue('signed-qr'), hash: jest.fn().mockReturnValue('hash') };
  const checkpoints = {
    assertPassable: jest.fn().mockResolvedValue(undefined),
    verifyInTx: jest.fn().mockResolvedValue(evaluation),
  };
  const service = new GatePassService(
    prisma as unknown as Dependencies[0],
    readiness as unknown as Dependencies[1],
    transitions as unknown as Dependencies[2],
    events as unknown as Dependencies[3],
    tokens as unknown as Dependencies[4],
    checkpoints as unknown as Dependencies[5],
  );
  jest.spyOn(service, 'findById').mockResolvedValue({} as never);
  return { tx, prisma, readiness, checkpoints, service };
}

describe('GatePassService.issue — ContPark GATE_PASS checkpoint', () => {
  it('stops before the business transaction when the checkpoint fails', async () => {
    const s = setup();
    s.checkpoints.assertPassable.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );

    await expect(s.service.issue('visit-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(s.checkpoints.assertPassable).toHaveBeenCalledWith(
      CheckpointStage.GATE_PASS,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1' }),
      actor,
    );
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('verifies the checkpoint in the transaction and hands the evaluation to readiness', async () => {
    const s = setup();

    const result = await s.service.issue('visit-1', dto, actor);

    expect(s.checkpoints.verifyInTx).toHaveBeenCalledWith(
      s.tx,
      CheckpointStage.GATE_PASS,
      expect.objectContaining({ icdId: 'site-1', containerVisitId: 'visit-1' }),
      actor,
    );
    expect(s.readiness.evaluateReadiness).toHaveBeenCalledWith('visit-1', actor, 'ISSUE', s.tx, {
      checkpointEvaluation: evaluation,
    });
    expect(s.tx.gatePass.create).toHaveBeenCalledTimes(1);
    expect(result.qrToken).toBe('signed-qr');
  });

  it('skips verifyInTx when the visit is not IN_YARD and keeps the readiness rejection', async () => {
    const s = setup(ContainerVisitStatus.AUTHORIZED);
    s.readiness.evaluateReadiness.mockResolvedValueOnce({
      isReady: false,
      blockers: ['CONTAINER_NOT_IN_YARD'],
      details: {},
    });

    await expect(s.service.issue('visit-1', dto, actor)).rejects.toBeInstanceOf(BadRequestException);
    expect(s.checkpoints.verifyInTx).not.toHaveBeenCalled();
    expect(s.readiness.evaluateReadiness).toHaveBeenCalledWith('visit-1', actor, 'ISSUE', s.tx, {});
  });
});
```

Trong `gate-pass-qr.service.spec.ts`, thay lời gọi constructor bằng:

```ts
  const service = new GatePassService(
    prisma as unknown as Dependencies[0],
    {} as Dependencies[1],
    {} as Dependencies[2],
    {} as Dependencies[3],
    tokens as unknown as Dependencies[4],
    {} as Dependencies[5],
  );
```

- [ ] **Step 3: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/gate-pass/services`

Expected:
- `gate-pass-readiness.service.spec.ts` FAIL với `TS2554: Expected 2-4 arguments, but got 5.` (lời gọi `evaluateReadiness` có `options`) và `TS2339: Property 'checkpoints' does not exist`.
- `gate-pass-issue.service.spec.ts` và `gate-pass-qr.service.spec.ts` FAIL với `TS2493: Tuple type '[...]' of length '5' has no element at index '5'.`

- [ ] **Step 4: Viết code**

`src/modules/gate-pass/constants/gate-pass-blocker-codes.constants.ts` — thay toàn bộ bằng:

```ts
export const GATE_PASS_BLOCKER_CODES = {
  CONTAINER_NOT_IN_YARD: 'CONTAINER_NOT_IN_YARD',
  NO_YARD_POSITION: 'NO_YARD_POSITION',
  NO_BILLING: 'NO_BILLING',
  BILLING_INCOMPLETE: 'BILLING_INCOMPLETE',
  BILLING_CONFIGURATION_MISSING: 'BILLING_CONFIGURATION_MISSING',
  UNBILLED_SERVICES: 'UNBILLED_SERVICES',
  ACTIVE_YARD_OPERATION: 'ACTIVE_YARD_OPERATION',
  INSPECTION_HOLD: 'INSPECTION_HOLD',
  OPERATIONAL_HOLD: 'OPERATIONAL_HOLD',
  // Chốt kiểm soát GATE_PASS (luồng ContPark) — trùng chuỗi với CHECKPOINT_CODES
  REPAIR_PENDING: 'REPAIR_PENDING',
  RELEASE_ORDER_MISSING: 'RELEASE_ORDER_MISSING',
  OUTBOUND_APPOINTMENT_MISSING: 'OUTBOUND_APPOINTMENT_MISSING',
} as const;

export type GatePassBlockerCode =
  (typeof GATE_PASS_BLOCKER_CODES)[keyof typeof GATE_PASS_BLOCKER_CODES];
```

`src/modules/gate-pass/services/gate-pass-readiness.service.ts` — thay toàn bộ bằng:

```ts
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import { CheckpointStage, ContainerVisitStatus, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { BillingReadinessService } from '../../billing/services/billing-readiness.service';
import { OperationalHoldReadService } from '../../operational-holds/services/operational-hold-read.service';
import { CHECKPOINT_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointEvaluation, CheckpointResult } from '../../workflow/types/checkpoint.types';
import { YardReadinessService } from '../../yard/services/yard-readiness.service';
import {
  GATE_PASS_BLOCKER_CODES,
  GatePassBlockerCode,
} from '../constants/gate-pass-blocker-codes.constants';
import { GATE_PASS_ERROR_CODES } from '../constants/gate-pass-error-codes.constants';

export type GatePassReadinessMode = 'ISSUE' | 'GATE_OUT';

export interface GatePassReadinessOptions {
  /** Kết quả chốt GATE_PASS mà caller đã có (vd. từ `verifyInTx`); có thì không đánh giá lại. */
  checkpointEvaluation?: CheckpointEvaluation;
}

/** Chốt GATE_PASS không đạt → blocker tương ứng của readiness. */
const CHECKPOINT_BLOCKERS: Partial<Record<string, GatePassBlockerCode>> = {
  [CHECKPOINT_CODES.REPAIR_PENDING]: GATE_PASS_BLOCKER_CODES.REPAIR_PENDING,
  [CHECKPOINT_CODES.RELEASE_ORDER_MISSING]: GATE_PASS_BLOCKER_CODES.RELEASE_ORDER_MISSING,
  [CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING]: GATE_PASS_BLOCKER_CODES.OUTBOUND_APPOINTMENT_MISSING,
};

export interface GatePassReadinessResult {
  containerVisitId: string;
  ready: boolean;
  isReady: boolean;
  blockers: GatePassBlockerCode[];
  details: {
    containerStatus: ContainerVisitStatus;
    yardLocation: { id: string; yardSlotId: string } | null;
    activeOperations: {
      movementCount: number;
      inspectionCount: number;
      bookingCount: number;
      hasActiveOperations: boolean;
    };
    inspectionHoldCount: number;
    activeHolds: {
      id: string;
      holdType: string;
      reason: string;
      placedAt: Date;
    }[];
    billing: {
      hasNoOrders: boolean;
      pendingOrders: {
        id?: string;
        orderNumber?: string;
        status: string;
      }[];
      unpaidInvoices: {
        id?: string;
        invoiceNo?: string;
        status: string;
        totalAmount?: number;
        paidAmount?: number;
        outstandingAmount?: number;
      }[];
      unbilledServicesCount: number;
      billingConfigMissing: boolean;
    };
    /** Kết quả chốt GATE_PASS (chỉ mode ISSUE); rỗng nếu không đánh giá. */
    checkpoints: CheckpointResult[];
  };
}

@Injectable()
export class GatePassReadinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly yardReadinessService: YardReadinessService,
    private readonly operationalHoldReadService: OperationalHoldReadService,
    private readonly billingReadinessService: BillingReadinessService,
    @Optional() private readonly checkpointService?: CheckpointService,
  ) {}

  async checkWithDb(
    tx: Prisma.TransactionClient,
    visitId: string,
    icdId: string,
    mode: GatePassReadinessMode = 'GATE_OUT',
  ): Promise<GatePassReadinessResult> {
    const actor: AuthenticatedUser = {
      id: 'system',
      sessionId: 'system-session',
      icdId,
      name: 'System',
      email: 'system@icd.local',
      roleCodes: [],
      permissionCodes: [],
      consigneeId: null,
    };
    return this.evaluateReadiness(visitId, actor, mode, tx);
  }

  async evaluateReadiness(
    visitId: string,
    actor: AuthenticatedUser,
    mode: GatePassReadinessMode = 'ISSUE',
    clientTx?: Prisma.TransactionClient,
    options: GatePassReadinessOptions = {},
  ): Promise<GatePassReadinessResult> {
    const db = clientTx ?? this.prisma;

    const visit = await db.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId: actor.icdId,
      },
      select: {
        id: true,
        state: true,
      },
    });

    if (!visit) {
      throw new NotFoundException({
        code: GATE_PASS_ERROR_CODES.CONTAINER_VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    const [yardData, activeHolds, billingData] = await Promise.all([
      this.yardReadinessService.checkWithDb(db, visit.id),
      this.operationalHoldReadService.findActiveWithDb(db, visit.id),
      this.billingReadinessService.checkWithDb(db as Prisma.TransactionClient, visit.id, actor),
    ]);

    const blockers: GatePassBlockerCode[] = [];

    // 1. Container state blocker
    if (mode === 'ISSUE') {
      if (visit.state !== ContainerVisitStatus.IN_YARD) {
        blockers.push(GATE_PASS_BLOCKER_CODES.CONTAINER_NOT_IN_YARD);
      }
    } else if (mode === 'GATE_OUT') {
      if (visit.state !== ContainerVisitStatus.GATE_PASS_ISSUED) {
        blockers.push(GATE_PASS_BLOCKER_CODES.CONTAINER_NOT_IN_YARD);
      }
    }

    // 2. Yard Position blocker
    if (!yardData.currentLocation) {
      blockers.push(GATE_PASS_BLOCKER_CODES.NO_YARD_POSITION);
    }

    // 3. Yard Active Operations blocker
    if (yardData.activeOperations.hasActiveOperations) {
      blockers.push(GATE_PASS_BLOCKER_CODES.ACTIVE_YARD_OPERATION);
    }

    // 4. Inspection Hold blocker
    if (yardData.inspectionHoldCount > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.INSPECTION_HOLD);
    }

    // 5. Operational Hold blocker
    if (activeHolds.length > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.OPERATIONAL_HOLD);
    }

    // 6. Billing blockers
    if (billingData.hasNoOrders) {
      blockers.push(GATE_PASS_BLOCKER_CODES.NO_BILLING);
    }

    if (billingData.pendingOrders.length > 0 || billingData.unpaidInvoices.length > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.BILLING_INCOMPLETE);
    }

    if (billingData.billingConfigMissing) {
      blockers.push(GATE_PASS_BLOCKER_CODES.BILLING_CONFIGURATION_MISSING);
    }

    if (billingData.unbilledServicesCount > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.UNBILLED_SERVICES);
    }

    // 7. Chốt kiểm soát GATE_PASS (luồng ContPark) — chỉ khi phát hành
    const checkpoints =
      mode === 'ISSUE'
        ? await this.evaluateCheckpoints(db as Prisma.TransactionClient, visit.id, actor, options)
        : [];
    for (const result of checkpoints) {
      const blocker = result.status === 'FAIL' ? CHECKPOINT_BLOCKERS[result.code] : undefined;
      if (blocker) blockers.push(blocker);
    }

    const uniqueBlockers = Array.from(new Set(blockers));
    const isReady = uniqueBlockers.length === 0;
    const canReadBilling = actor.permissionCodes.some(permission =>
      permission === PERMISSION_CODES.BILLING_READ || permission === PERMISSION_CODES.BILLING_MANAGE,
    );
    // Project only the response: billing rules above always use the full evaluator result.
    const billingDetails = canReadBilling ? billingData : {
      hasNoOrders: billingData.hasNoOrders,
      pendingOrders: billingData.pendingOrders.map(order => ({ status: order.status })),
      unpaidInvoices: billingData.unpaidInvoices.map(invoice => ({ status: invoice.status })),
      unbilledServicesCount: billingData.unbilledServicesCount,
      billingConfigMissing: billingData.billingConfigMissing,
    };

    return {
      containerVisitId: visit.id,
      ready: isReady,
      isReady,
      blockers: uniqueBlockers,
      details: {
        containerStatus: visit.state,
        yardLocation: yardData.currentLocation,
        activeOperations: yardData.activeOperations,
        inspectionHoldCount: yardData.inspectionHoldCount,
        activeHolds,
        billing: billingDetails,
        checkpoints,
      },
    };
  }

  private async evaluateCheckpoints(
    db: Prisma.TransactionClient,
    visitId: string,
    actor: AuthenticatedUser,
    options: GatePassReadinessOptions,
  ): Promise<CheckpointResult[]> {
    if (options.checkpointEvaluation) return options.checkpointEvaluation.results;
    if (!this.checkpointService) return [];
    const evaluation = await this.checkpointService.evaluate(db, CheckpointStage.GATE_PASS, {
      icdId: actor.icdId,
      containerVisitId: visitId,
      now: new Date(),
    });
    return evaluation.results;
  }
}
```

`src/modules/gate-pass/services/gate-pass.service.ts`:

1. Thay dòng `import { ContainerVisitStatus, GatePassStatus, Prisma } from '../../../generated/prisma/client';` bằng:

```ts
import { CheckpointStage, ContainerVisitStatus, GatePassStatus, Prisma } from '../../../generated/prisma/client';
```

2. Sau dòng `import { GatePassTokenService } from './gate-pass-token.service';` thêm:

```ts
import { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointContext } from '../../workflow/types/checkpoint.types';
```

3. Thay constructor bằng:

```ts
  constructor(
    private readonly prisma: PrismaService,
    private readonly readinessService: GatePassReadinessService,
    private readonly transitionService: ContainerVisitTransitionService,
    private readonly eventService: ContainerEventService,
    private readonly gatePassTokenService: GatePassTokenService,
    private readonly checkpointService: CheckpointService,
  ) {}
```

4. Trong `issue`, ngay trước dòng `const { gatePassId, rawQrToken } = await this.prisma.$transaction(` thêm:

```ts
    const checkpointCtx: CheckpointContext = { icdId: actor.icdId, containerVisitId: visitId, now: new Date() };
    await this.checkpointService.assertPassable(CheckpointStage.GATE_PASS, checkpointCtx, actor);

```

5. Thay khối:

```ts
        // 2. Validate Gate Pass readiness
        const readiness = await this.readinessService.evaluateReadiness(
          visit.id,
          actor,
          'ISSUE',
          tx,
        );
```

bằng:

```ts
        // 2. Chốt GATE_PASS pha 2 (chỉ khi visit đủ điều kiện) + validate Gate Pass readiness
        const checkpointEvaluation =
          visit.state === ContainerVisitStatus.IN_YARD
            ? await this.checkpointService.verifyInTx(tx, CheckpointStage.GATE_PASS, checkpointCtx, actor)
            : undefined;
        const readiness = await this.readinessService.evaluateReadiness(
          visit.id,
          actor,
          'ISSUE',
          tx,
          checkpointEvaluation ? { checkpointEvaluation } : {},
        );
```

`src/modules/gate-pass/gate-pass.module.ts`:
- Thêm import `import { WorkflowModule } from '../workflow/workflow.module';`.
- Đổi dòng `imports` thành:

```ts
  imports: [PrismaModule, ContainersModule, YardModule, OperationalHoldsModule, BillingModule, WorkflowModule],
```

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/gate-pass/services/gate-pass-readiness.service.spec.ts src/modules/gate-pass/services/gate-pass-issue.service.spec.ts src/modules/gate-pass/services/gate-pass-qr.service.spec.ts`

Expected: `Test Suites: 3 passed, 3 total`, `Tests: 15 passed, 15 total`. Chi tiết:
- readiness: 6 cũ (gồm `it.each`) + 4 mới;
- issue: 3;
- qr: 2.

- [ ] **Step 6: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/gate-pass`
- `pnpm --filter @icd/api typecheck`

Expected: mọi suite của `gate-pass` PASS; typecheck exit 0.

File đã đổi:
- `gate-pass-blocker-codes.constants.ts`
- `gate-pass-readiness.service.ts` (+ spec)
- `gate-pass.service.ts`
- `gate-pass.module.ts`
- `gate-pass-qr.service.spec.ts`
- `gate-pass-issue.service.spec.ts` (mới)

---

## Task 15: Gate-out + EIR GATE_OUT + hoàn tất lịch hẹn OUT

**Files:**
- Modify: `src/modules/gate-out/dto/confirm-gate-out.dto.ts`
- Create: `src/modules/gate-out/dto/confirm-gate-out.dto.spec.ts`
- Modify: `src/modules/gate-out/services/gate-out.service.ts` (+ spec, viết lại toàn bộ)
- Modify: `src/modules/gate-out/gate-out.module.ts`

**Thiết kế**

*DTO*
- `ConfirmGateOutDto` thêm 4 trường tuỳ chọn: `conditionCode`, `sealStatus`, `sealNumber`, `overallNotes`.
- Validator giống `CreateEirDto`. Riêng `sealNumber` được trim.

*Trước transaction*
- Sau khi kiểm tra QR khớp visit, gọi `assertPassable(GATE_OUT, ctx, actor)` với `ctx = { icdId, containerVisitId, gatePassId: target.id, now }`.
- Pass không còn hợp lệ (hết hạn, đã dùng) thì `STAGE_ELIGIBLE_STATES` loại visit, không mở case nào. Transaction phía sau trả lỗi gate-pass như cũ.

*Trong transaction*
- Thứ tự khoá giữ nguyên: visit → gate pass. Sau đó là các bước kiểm tra trạng thái hiện có.
- Chỉ khi các bước đó qua mới gọi `verifyInTx(tx, GATE_OUT, ctx, actor)`. `verifyInTx` khoá lại visit (đã giữ, không sao) rồi mới tới case, nên vẫn đúng quy ước visit → case.
- Sau `exitByGateOut` và khớp Release Order:
  - `eirService.createInTx(tx, { eirType: GATE_OUT, ... })`. `conditionCode` và `sealStatus` để trống thì `createInTx` mặc định là `SOUND` / `NOT_APPLICABLE`.
  - Nếu `evaluation.matchedAppointmentId` có giá trị thì `truckAppointmentService.completeInTx(tx, id)`.
- Response thêm `eirRecordId`.
- Readiness ở mode `GATE_OUT` không đánh giá lại chốt GATE_PASS (Task 14), nên override đã tiêu thụ lúc phát hành pass không chặn ra cổng.

- [ ] **Step 1: Viết test DTO (đang fail)**

```ts
// src/modules/gate-out/dto/confirm-gate-out.dto.spec.ts
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ConfirmGateOutDto } from './confirm-gate-out.dto';

describe('ConfirmGateOutDto EIR GATE_OUT fields', () => {
  const base = { visitId: '7f8c2a7e-4b5d-4c1e-9a3f-2d6b8e1f0a11', qrToken: 'q'.repeat(32) };

  it('accepts the optional EIR fields and trims the seal number', async () => {
    const dto = plainToInstance(ConfirmGateOutDto, {
      ...base,
      conditionCode: 'MINOR_DAMAGE',
      sealStatus: 'INTACT',
      sealNumber: '  SEAL-001  ',
      overallNotes: 'Trầy nhẹ cửa sau',
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.sealNumber).toBe('SEAL-001');
  });

  it('rejects an unknown condition code', async () => {
    const dto = plainToInstance(ConfirmGateOutDto, { ...base, conditionCode: 'BROKEN' });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(['conditionCode']);
  });
});
```

- [ ] **Step 2: Viết lại spec `gate-out.service.spec.ts` (đang fail)**

Thay toàn bộ file. Hai test cũ được giữ nguyên ý (email consignee/agent, từ chối pass hết hạn mà không ghi gì) và chuyển sang helper `setup()`. Thêm 4 test mới.

```ts
// src/modules/gate-out/services/gate-out.service.spec.ts
import { ConflictException } from '@nestjs/common';
import {
  CheckpointStage,
  ContainerConditionCode,
  ContainerVisitStatus,
  EirType,
  GatePassStatus,
  SealStatus,
} from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { CheckpointEvaluation } from '../../workflow/types/checkpoint.types';
import { GateOutService } from './gate-out.service';

type Dependencies = ConstructorParameters<typeof GateOutService>;

const actor = { id: 'staff', icdId: 'site' } as never;

function setup(options: { expiresAt?: Date; matchedAppointmentId?: string | null } = {}) {
  const tx = { releaseOrderItem: { findMany: jest.fn().mockResolvedValue([]) } };
  const prisma = { $transaction: jest.fn(async (cb: (client: object) => unknown) => cb(tx)) };
  const lookup = {
    findTargetByQrTokenOrThrow: jest.fn().mockResolvedValue({ id: 'pass', containerVisitId: 'visit' }),
  };
  const gatePasses = {
    lockAndGetOrThrow: jest.fn().mockResolvedValue({
      id: 'pass',
      code: 'GP',
      status: GatePassStatus.ACTIVE,
      expiresAt: options.expiresAt ?? new Date('2100-01-01'),
      vehiclePlate: '51C-12345',
      receiverName: 'Tài xế',
    }),
    markUsed: jest.fn(),
    markExpired: jest.fn(),
  };
  const containers = {
    lockForGateOut: jest.fn().mockResolvedValue({
      id: 'visit',
      state: ContainerVisitStatus.GATE_PASS_ISSUED,
      container: { containerNumber: 'CONT' },
      consignee: null,
      houseBl: {
        consignee: { email: 'customer@example.com' },
        clearingAgent: { active: true, email: 'agent@example.com' },
      },
    }),
    exitByGateOut: jest.fn(),
    restoreInYardAfterGatePassClosed: jest.fn(),
  };
  const readiness = { checkWithDb: jest.fn().mockResolvedValue({ ready: true, blockers: [] }) };
  const yard = { closeCurrentLocation: jest.fn() };
  const events = { record: jest.fn() };
  const edi = { enqueueCodecoGateOut: jest.fn() };
  const notifications = { triggerGateOutNotification: jest.fn() };
  const releaseOrders = { matchContainerToItem: jest.fn() };
  const evaluation: CheckpointEvaluation = {
    stage: CheckpointStage.GATE_OUT,
    results: [],
    matchedAppointmentId: options.matchedAppointmentId ?? null,
  };
  const checkpoints = {
    assertPassable: jest.fn().mockResolvedValue(undefined),
    verifyInTx: jest.fn().mockResolvedValue(evaluation),
  };
  const eir = { createInTx: jest.fn().mockResolvedValue({ id: 'eir-out-1' }) };
  const appointments = { completeInTx: jest.fn().mockResolvedValue(undefined) };
  const service = new GateOutService(
    prisma as unknown as Dependencies[0],
    lookup as unknown as Dependencies[1],
    gatePasses as unknown as Dependencies[2],
    containers as unknown as Dependencies[3],
    readiness as unknown as Dependencies[4],
    yard as unknown as Dependencies[5],
    events as unknown as Dependencies[6],
    edi as unknown as Dependencies[7],
    notifications as unknown as Dependencies[8],
    releaseOrders as unknown as Dependencies[9],
    checkpoints as unknown as Dependencies[10],
    eir as unknown as Dependencies[11],
    appointments as unknown as Dependencies[12],
  );
  return { tx, prisma, gatePasses, containers, events, notifications, checkpoints, eir, appointments, service };
}

describe('GateOutService', () => {
  it('queues the consignee email alongside the gate event inside the gate-out transaction', async () => {
    const s = setup();

    await s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor);

    expect(s.notifications.triggerGateOutNotification).toHaveBeenCalledWith({
      icdId: 'site',
      containerVisitId: 'visit',
      containerNo: 'CONT',
      userId: 'staff',
      consigneeEmail: 'customer@example.com',
      agentEmail: 'agent@example.com',
    }, s.tx);
  });

  it('rejects expired passes without attempting writes that would be rolled back', async () => {
    const s = setup({ expiresAt: new Date(0) });

    await expect(
      s.service.confirmGateOut({ visitId: 'visit', qrToken: 'qr' }, actor),
    ).rejects.toMatchObject({ response: { code: 'GATE_PASS_EXPIRED' } });
    expect(s.gatePasses.markExpired).not.toHaveBeenCalled();
    expect(s.containers.restoreInYardAfterGatePassClosed).not.toHaveBeenCalled();
    expect(s.events.record).not.toHaveBeenCalled();
    expect(s.checkpoints.verifyInTx).not.toHaveBeenCalled();
    expect(s.eir.createInTx).not.toHaveBeenCalled();
  });

  it('runs the GATE_OUT checkpoint before opening the transaction', async () => {
    const s = setup();
    s.checkpoints.assertPassable.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );

    await expect(
      s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(s.checkpoints.assertPassable).toHaveBeenCalledWith(
      CheckpointStage.GATE_OUT,
      expect.objectContaining({ icdId: 'site', containerVisitId: 'visit', gatePassId: 'pass' }),
      actor,
    );
    expect(s.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('re-verifies the checkpoint in the transaction before any write', async () => {
    const s = setup();
    s.checkpoints.verifyInTx.mockRejectedValueOnce(
      new ConflictException({ code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED }),
    );

    await expect(
      s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(s.checkpoints.verifyInTx).toHaveBeenCalledWith(
      s.tx,
      CheckpointStage.GATE_OUT,
      expect.objectContaining({ icdId: 'site', containerVisitId: 'visit', gatePassId: 'pass' }),
      actor,
    );
    expect(s.gatePasses.markUsed).not.toHaveBeenCalled();
    expect(s.eir.createInTx).not.toHaveBeenCalled();
  });

  it('creates the GATE_OUT EIR in the transaction and completes the matched OUT appointment', async () => {
    const s = setup({ matchedAppointmentId: 'appt-out-1' });

    const result = await s.service.confirmGateOut(
      {
        visitId: 'visit',
        qrToken: 'token',
        conditionCode: ContainerConditionCode.MINOR_DAMAGE,
        sealStatus: SealStatus.INTACT,
        sealNumber: 'SEAL-001',
        overallNotes: 'Trầy nhẹ cửa sau',
      },
      actor,
    );

    expect(s.eir.createInTx).toHaveBeenCalledWith(s.tx, {
      siteId: 'site',
      containerVisitId: 'visit',
      eirType: EirType.GATE_OUT,
      actorId: 'staff',
      conditionCode: ContainerConditionCode.MINOR_DAMAGE,
      sealStatus: SealStatus.INTACT,
      sealNumber: 'SEAL-001',
      overallNotes: 'Trầy nhẹ cửa sau',
    });
    expect(s.appointments.completeInTx).toHaveBeenCalledWith(s.tx, 'appt-out-1');
    expect(result.eirRecordId).toBe('eir-out-1');
    expect(result.status).toBe(ContainerVisitStatus.EXITED);
  });

  it('lets createInTx apply EIR defaults and skips appointment completion when none matched', async () => {
    const s = setup();

    await s.service.confirmGateOut({ visitId: 'visit', qrToken: 'token' }, actor);

    expect(s.eir.createInTx).toHaveBeenCalledWith(s.tx, {
      siteId: 'site',
      containerVisitId: 'visit',
      eirType: EirType.GATE_OUT,
      actorId: 'staff',
      conditionCode: undefined,
      sealStatus: undefined,
      sealNumber: null,
      overallNotes: null,
    });
    expect(s.appointments.completeInTx).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/gate-out`

Expected:
- `confirm-gate-out.dto.spec.ts` FAIL với `TS2339: Property 'sealNumber' does not exist on type 'ConfirmGateOutDto'`.
- `gate-out.service.spec.ts` FAIL với `TS2493: Tuple type '[...]' of length '10' has no element at index '10'`, `TS2353: Object literal may only specify known properties, and 'conditionCode' does not exist in type 'ConfirmGateOutDto'` và `TS2339: Property 'eirRecordId' does not exist`.

- [ ] **Step 4: Viết code**

`src/modules/gate-out/dto/confirm-gate-out.dto.ts` — thay toàn bộ bằng:

```ts
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ContainerConditionCode, SealStatus } from '../../../generated/prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ConfirmGateOutDto {
  @IsUUID()
  visitId!: string;

  /**
   * Mobile gửi lại chính QR token đã scan.
   *
   * Backend dùng QR token để lookup Gate Pass và cross-check visitId.
   */
  @Transform(trim)
  @IsString()
  @MinLength(20)
  @MaxLength(512)
  qrToken!: string;

  /** EIR GATE_OUT: tình trạng container lúc ra cổng (bỏ trống = `SOUND`). */
  @IsOptional()
  @IsEnum(ContainerConditionCode)
  conditionCode?: ContainerConditionCode;

  /** EIR GATE_OUT: tình trạng seal (bỏ trống = `NOT_APPLICABLE`). */
  @IsOptional()
  @IsEnum(SealStatus)
  sealStatus?: SealStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  sealNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  overallNotes?: string;
}
```

`src/modules/gate-out/services/gate-out.service.ts` — thay toàn bộ bằng:

```ts
import { ConflictException, Injectable } from '@nestjs/common';
import { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import {
  CheckpointStage,
  ContainerVisitStatus,
  EirType,
  GatePassStatus,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
} from '../../../generated/prisma/client';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../../containers/services/container-visit-transition.service';
import { EirService } from '../../eir/services/eir.service';
import { GATE_PASS_ERROR_CODES } from '../../gate-pass/constants/gate-pass-error-codes.constants';
import { GatePassLookupService } from '../../gate-pass/services/gate-pass-lookup.service';
import { GatePassReadinessService } from '../../gate-pass/services/gate-pass-readiness.service';
import { GatePassTransitionService } from '../../gate-pass/services/gate-pass-transition.service';
import { YardLocationService } from '../../yard/services/yard-location.service';
import { EdiOutboxService } from '../../edi/services/edi-outbox.service';
import { NotificationTriggerService } from '../../notifications/services/notification-trigger.service';
import { ReleaseOrderService } from '../../release-orders/services/release-order.service';
import { TruckAppointmentService } from '../../truck-appointments/services/truck-appointment.service';
import { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointContext } from '../../workflow/types/checkpoint.types';
import { GATE_OUT_ERROR_CODES } from '../constants/gate-out-error-codes.constants';
import { ConfirmGateOutDto } from '../dto/confirm-gate-out.dto';

@Injectable()
export class GateOutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lookupService: GatePassLookupService,
    private readonly gatePassTransitionService: GatePassTransitionService,
    private readonly containerTransitionService: ContainerVisitTransitionService,
    private readonly readinessService: GatePassReadinessService,
    private readonly yardLocationService: YardLocationService,
    private readonly eventService: ContainerEventService,
    private readonly ediOutboxService: EdiOutboxService,
    private readonly notificationTriggerService: NotificationTriggerService,
    private readonly releaseOrderService: ReleaseOrderService,
    private readonly checkpointService: CheckpointService,
    private readonly eirService: EirService,
    private readonly truckAppointmentService: TruckAppointmentService,
  ) {}

  async confirmGateOut(dto: ConfirmGateOutDto, actor: AuthenticatedUser) {
    const target = await this.lookupService.findTargetByQrTokenOrThrow(dto.qrToken, actor.icdId);

    if (target.containerVisitId !== dto.visitId) {
      throw new ConflictException({
        code: 'GATE_PASS_VISIT_MISMATCH',
        message: 'Phiếu ra cổng không thuộc Container Visit này.',
      });
    }

    // Chốt GATE_OUT pha 1: mở Trouble Case (commit riêng) rồi 409 nếu không đạt.
    const checkpointCtx: CheckpointContext = {
      icdId: actor.icdId,
      containerVisitId: target.containerVisitId,
      gatePassId: target.id,
      now: new Date(),
    };
    await this.checkpointService.assertPassable(CheckpointStage.GATE_OUT, checkpointCtx, actor);

    return this.prisma.$transaction(async (tx) => {
      // 1. Lock ContainerVisit first
      const visit = await this.containerTransitionService.lockForGateOut(
        tx,
        target.containerVisitId,
        actor.icdId,
      );

      // 2. Lock GatePass next
      const gatePass = await this.gatePassTransitionService.lockAndGetOrThrow(
        tx,
        target.id,
        target.containerVisitId,
        actor.icdId,
      );

      const now = new Date();

      // 3. Expiration Check
      if (gatePass.status === GatePassStatus.ACTIVE && gatePass.expiresAt <= now) {
        // Reject without writes: throwing rolls back this transaction.
        // Issuing a replacement reconciles expiry and visit state atomically.
        throw new ConflictException({
          code: GATE_PASS_ERROR_CODES.EXPIRED,
          message: 'Phiếu ra cổng đã hết hạn.',
        });
      }

      // 4. Status validations
      if (gatePass.status === GatePassStatus.USED) {
        throw new ConflictException({
          code: GATE_PASS_ERROR_CODES.ALREADY_USED,
          message: 'Phiếu ra cổng đã được sử dụng.',
        });
      }

      if (gatePass.status !== GatePassStatus.ACTIVE) {
        throw new ConflictException({
          code: GATE_PASS_ERROR_CODES.INVALID_STATE,
          message: 'Trạng thái Phiếu ra cổng không hợp lệ.',
        });
      }

      if (visit.state !== ContainerVisitStatus.GATE_PASS_ISSUED) {
        throw new ConflictException({
          code: GATE_OUT_ERROR_CODES.CONTAINER_INVALID_STATE,
          message: 'Container Visit không ở trạng thái GATE_PASS_ISSUED.',
        });
      }

      // 4b. Chốt GATE_OUT pha 2: kiểm tra lại dưới khoá, tiêu thụ override, đóng case của stage.
      const checkpointEvaluation = await this.checkpointService.verifyInTx(
        tx,
        CheckpointStage.GATE_OUT,
        checkpointCtx,
        actor,
      );

      // 5. Re-check readiness blockers at point of gate-out
      const readiness = await this.readinessService.checkWithDb(
        tx,
        visit.id,
        actor.icdId,
        'GATE_OUT',
      );

      if (!readiness.ready || readiness.blockers.length > 0) {
        throw new ConflictException({
          code: GATE_OUT_ERROR_CODES.NOT_READY,
          message: 'Container chưa đủ điều kiện ra cổng.',
          blockers: readiness.blockers,
        });
      }

      // 6. State transitions
      await this.gatePassTransitionService.markUsed(tx, gatePass.id, now);
      await this.containerTransitionService.exitByGateOut(tx, {
        visitId: visit.id,
        icdId: actor.icdId,
        gateOutAt: now,
      });

      // 6b. Match release order items for this container
      const matchingItems = await tx.releaseOrderItem.findMany({
        where: {
          // Only authorized release orders can be fulfilled by a gate-out.
          releaseOrder: { siteId: actor.icdId, status: ReleaseOrderStatus.AUTHORIZED },
          status: ReleaseOrderItemStatus.PENDING,
          containerNumber: visit.container.containerNumber,
        },
        select: { releaseOrderId: true },
      });
      for (const releaseOrderId of new Set(matchingItems.map((i) => i.releaseOrderId))) {
        await this.releaseOrderService.matchContainerToItem(
          releaseOrderId,
          visit.id,
          tx,
          visit.container.containerNumber,
        );
      }

      // 6c. EIR GATE_OUT (luồng ContPark) — cùng transaction với việc ra cổng
      const eir = await this.eirService.createInTx(tx, {
        siteId: actor.icdId,
        containerVisitId: visit.id,
        eirType: EirType.GATE_OUT,
        actorId: actor.id,
        conditionCode: dto.conditionCode,
        sealStatus: dto.sealStatus,
        sealNumber: dto.sealNumber ?? null,
        overallNotes: dto.overallNotes ?? null,
      });

      // 6d. Lịch hẹn OUT đã khớp ở chốt → COMPLETED
      if (checkpointEvaluation.matchedAppointmentId) {
        await this.truckAppointmentService.completeInTx(tx, checkpointEvaluation.matchedAppointmentId);
      }

      // 7. Close active Yard Location Log; current location is derived from this log.
      await this.yardLocationService.closeCurrentLocation(tx, visit.id, now);

      // 8. Record GATE_OUT event
      await this.eventService.record(tx, {
        containerVisitId: visit.id,
        eventType: CONTAINER_EVENT_TYPES.GATE_OUT,
        fromState: ContainerVisitStatus.GATE_PASS_ISSUED,
        toState: ContainerVisitStatus.EXITED,
        actorUserId: actor.id,
        referenceType: 'GATE_PASS',
        referenceId: gatePass.id,
        metadataJson: {
          gatePassCode: gatePass.code,
          gateOutAt: now.toISOString(),
          vehiclePlate: gatePass.vehiclePlate,
          receiverName: gatePass.receiverName,
        },
        note: `Container ${visit.container.containerNumber} đã Gate-out với phiếu ${gatePass.code}`,
      });

      // 9. Enqueue CODECO Gate-out message in outbox
      await this.ediOutboxService.enqueueCodecoGateOut(visit.id, actor.icdId, tx);

      await this.notificationTriggerService.triggerGateOutNotification({
        icdId: actor.icdId,
        containerVisitId: visit.id,
        containerNo: visit.container.containerNumber,
        userId: actor.id,
        consigneeEmail: (visit.consignee ?? visit.houseBl?.consignee)?.email?.trim() || undefined,
        agentEmail: visit.houseBl?.clearingAgent?.active &&
          (!visit.consigneeId || visit.consigneeId === visit.houseBl.consigneeId)
          ? visit.houseBl.clearingAgent.email ?? undefined : undefined,
      }, tx);

      return {
        containerVisitId: visit.id,
        containerNumber: visit.container.containerNumber,
        gatePassId: gatePass.id,
        gatePassCode: gatePass.code,
        gateOutAt: now.toISOString(),
        status: ContainerVisitStatus.EXITED,
        eirRecordId: eir.id,
      };
    });

  }
}
```

`src/modules/gate-out/gate-out.module.ts` — thay toàn bộ bằng:

```ts
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ContainersModule } from '../containers/containers.module';
import { EirModule } from '../eir/eir.module';
import { GatePassModule } from '../gate-pass/gate-pass.module';
import { YardModule } from '../yard/yard.module';
import { EdiModule } from '../edi/edi.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReleaseOrdersModule } from '../release-orders/release-orders.module';
import { TruckAppointmentsModule } from '../truck-appointments/truck-appointments.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { GateOutController } from './gate-out.controller';
import { GateOutService } from './services/gate-out.service';

@Module({
  imports: [
    PrismaModule,
    ContainersModule,
    GatePassModule,
    YardModule,
    EdiModule,
    NotificationsModule,
    ReleaseOrdersModule,
    EirModule,
    TruckAppointmentsModule,
    WorkflowModule,
  ],
  controllers: [GateOutController],
  providers: [GateOutService],
  exports: [GateOutService],
})
export class GateOutModule {}
```

> `EirModule` và `TruckAppointmentsModule` chỉ import `PrismaModule`, nên không tạo vòng phụ thuộc module.

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/gate-out`

Expected: `Test Suites: 2 passed, 2 total`, `Tests: 8 passed, 8 total` (DTO 2 + service 6).

- [ ] **Step 6: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/gate-out src/modules/gate-pass`
- `pnpm --filter @icd/api typecheck`

Expected:
- Mọi suite của `gate-out` và `gate-pass` PASS. `gate-pass.controller.spec.ts` vẫn PASS vì chỉ đọc metadata của `GateOutController.prototype.confirmGateOut`.
- Typecheck exit 0.

File đã đổi:
- `gate-out/dto/confirm-gate-out.dto.ts`
- `gate-out/dto/confirm-gate-out.dto.spec.ts` (mới)
- `gate-out/services/gate-out.service.ts` (+ spec)
- `gate-out/gate-out.module.ts`

---

## Task 16: Release operational hold → đóng case `OPERATIONAL_HOLD`

**Files:**
- Modify: `src/modules/operational-holds/services/operational-hold.service.ts`, `src/modules/operational-holds/operational-holds.module.ts`
- Create: `src/modules/operational-holds/services/operational-hold.service.spec.ts`

**Thiết kế**
- Case `OPERATIONAL_HOLD` không override được và không recheck qua được khi hold còn `ACTIVE`. Vì vậy cách duy nhất để đóng nó là gỡ hold.
- Trong transaction `release`, sau khi chuyển hold sang `RELEASED` và ghi event:
  1. Khoá visit (`FOR UPDATE`).
  2. Đếm hold `ACTIVE` còn lại của visit.
  3. Nếu còn 0: `resolveInTx(tx, { containerVisitId, codes: [OPERATIONAL_HOLD] }, actor.id)` (mọi stage), rồi `syncTroubleGate(tx, visitId, actor.id)`. Visit tự rời Trouble Gate nếu không còn case `OPEN` nào khác.
- Thứ tự khoá: hold → visit → case.
  - `create` khoá visit rồi chỉ **chèn** hold mới, không khoá hold có sẵn.
  - Gate-in và readiness chỉ đếm hold (đọc không khoá).
  - Vì vậy không có vòng chờ khoá.
- `WorkflowModule` không import `OperationalHoldsModule`, nên `OperationalHoldsModule` import `WorkflowModule` không tạo vòng.

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/operational-holds/services/operational-hold.service.spec.ts
import { ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import { OperationalHoldStatus } from '../../../generated/prisma/client';
import type { ContainerEventService } from '../../containers/services/container-event.service';
import { CHECKPOINT_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { TroubleCaseService } from '../../workflow/services/trouble-case.service';
import type { ReleaseOperationalHoldDto } from '../dto/release-operational-hold.dto';
import { OperationalHoldService } from './operational-hold.service';

const actor = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;
const dto = { releaseReason: 'Đã nộp đủ phí lưu bãi' } as ReleaseOperationalHoldDto;

function setup(options: { remainingActive?: number; status?: OperationalHoldStatus } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    operationalHold: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'hold-1',
        containerVisitId: 'visit-1',
        status: options.status ?? OperationalHoldStatus.ACTIVE,
      }),
      update: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(options.remainingActive ?? 0),
    },
  };
  const prisma = {
    $transaction: jest.fn(async (cb: (client: unknown) => unknown) => cb(tx)),
    operationalHold: { findFirst: jest.fn().mockResolvedValue({ id: 'hold-1' }) },
  };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const troubleCases = {
    resolveInTx: jest.fn().mockResolvedValue(1),
    syncTroubleGate: jest.fn().mockResolvedValue(false),
  };
  const service = new OperationalHoldService(
    prisma as unknown as PrismaService,
    events as unknown as ContainerEventService,
    troubleCases as unknown as TroubleCaseService,
  );
  return { tx, troubleCases, service };
}

describe('OperationalHoldService.release — ContPark Trouble Case', () => {
  it('closes the OPERATIONAL_HOLD cases and syncs the Trouble Gate when the last hold is released', async () => {
    const s = setup({ remainingActive: 0 });

    await s.service.release('hold-1', dto, actor);

    expect(s.tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(s.tx.operationalHold.count).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: OperationalHoldStatus.ACTIVE },
    });
    expect(s.troubleCases.resolveInTx).toHaveBeenCalledWith(
      s.tx,
      { containerVisitId: 'visit-1', codes: [CHECKPOINT_CODES.OPERATIONAL_HOLD] },
      'user-1',
    );
    expect(s.troubleCases.syncTroubleGate).toHaveBeenCalledWith(s.tx, 'visit-1', 'user-1');
    const updateOrder = s.tx.operationalHold.update.mock.invocationCallOrder[0] ?? 0;
    const resolveOrder = s.troubleCases.resolveInTx.mock.invocationCallOrder[0] ?? 0;
    expect(updateOrder).toBeLessThan(resolveOrder);
  });

  it('keeps the cases open while another hold is still active', async () => {
    const s = setup({ remainingActive: 1 });

    await s.service.release('hold-1', dto, actor);

    expect(s.troubleCases.resolveInTx).not.toHaveBeenCalled();
    expect(s.troubleCases.syncTroubleGate).not.toHaveBeenCalled();
  });

  it('does not touch Trouble Cases when the hold was already released', async () => {
    const s = setup({ status: OperationalHoldStatus.RELEASED });

    await expect(s.service.release('hold-1', dto, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(s.tx.operationalHold.update).not.toHaveBeenCalled();
    expect(s.troubleCases.resolveInTx).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/operational-holds/services/operational-hold.service.spec.ts`

Expected: suite FAIL với `TS2554: Expected 2 arguments, but got 3.`

- [ ] **Step 3: Viết code**

`src/modules/operational-holds/services/operational-hold.service.ts`:

1. Sau dòng `import { ContainerEventService } from '../../containers/services/container-event.service';` thêm:

```ts
import { CHECKPOINT_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import { TroubleCaseService } from '../../workflow/services/trouble-case.service';
```

2. Thay constructor bằng:

```ts
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventService: ContainerEventService,
    private readonly troubleCaseService: TroubleCaseService,
  ) {}
```

3. Trong `release`, thay khối ghi event cuối transaction:

```ts
      await this.eventService.record(tx, {
        containerVisitId: hold.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.OPERATIONAL_HOLD_RELEASED,
        actorUserId: actor.id,
        referenceType: 'operational_hold',
        referenceId: hold.id,
        metadataJson: {
          releaseReason: dto.releaseReason,
          releasedAt: now.toISOString(),
        },
      });
    });
```

bằng:

```ts
      await this.eventService.record(tx, {
        containerVisitId: hold.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.OPERATIONAL_HOLD_RELEASED,
        actorUserId: actor.id,
        referenceType: 'operational_hold',
        referenceId: hold.id,
        metadataJson: {
          releaseReason: dto.releaseReason,
          releasedAt: now.toISOString(),
        },
      });

      // Luồng ContPark: gỡ hold ACTIVE cuối cùng → đóng case OPERATIONAL_HOLD (mọi stage) và đồng bộ Trouble Gate.
      // Thứ tự khoá hold → visit → case; không đường nào khoá visit rồi mới khoá một hold có sẵn.
      await tx.$queryRaw(
        Prisma.sql`
          SELECT id
          FROM container_visit
          WHERE id = ${hold.containerVisitId}
            AND icd_id = ${actor.icdId}
          FOR UPDATE
        `,
      );
      const remainingActiveHolds = await tx.operationalHold.count({
        where: { containerVisitId: hold.containerVisitId, status: OperationalHoldStatus.ACTIVE },
      });
      if (remainingActiveHolds === 0) {
        await this.troubleCaseService.resolveInTx(
          tx,
          { containerVisitId: hold.containerVisitId, codes: [CHECKPOINT_CODES.OPERATIONAL_HOLD] },
          actor.id,
        );
        await this.troubleCaseService.syncTroubleGate(tx, hold.containerVisitId, actor.id);
      }
    });
```

`src/modules/operational-holds/operational-holds.module.ts` — thay toàn bộ bằng:

```ts
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ContainersModule } from '../containers/containers.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { OperationalHoldsController } from './operational-holds.controller';
import { OperationalHoldReadService } from './services/operational-hold-read.service';
import { OperationalHoldService } from './services/operational-hold.service';

@Module({
  imports: [PrismaModule, ContainersModule, WorkflowModule],
  controllers: [OperationalHoldsController],
  providers: [OperationalHoldService, OperationalHoldReadService],
  exports: [OperationalHoldService, OperationalHoldReadService],
})
export class OperationalHoldsModule {}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/operational-holds/services/operational-hold.service.spec.ts`

Expected: `Tests: 3 passed, 3 total`.

- [ ] **Step 5: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/operational-holds src/modules/gate-pass`
- `pnpm --filter @icd/api typecheck`

Expected: mọi suite PASS; typecheck exit 0. `GatePassModule` vẫn import `OperationalHoldsModule` và `WorkflowModule` như ở Task 14; cả hai đều không import ngược `GatePassModule`.

File đã đổi:
- `operational-hold.service.ts`
- `operational-hold.service.spec.ts` (mới)
- `operational-holds.module.ts`

---

## Task 17: Trouble Gate — `openCases` + chặn clear khi còn case mở

**Files:**
- Modify: `src/modules/trouble-gate/services/trouble-gate.service.ts`, `src/modules/trouble-gate/trouble-gate.module.ts`
- Create: `src/modules/trouble-gate/services/trouble-gate.service.spec.ts`

**Thiết kế**
- `findAll`: lấy mọi case `OPEN` của các visit trong trang bằng **một** truy vấn `findOpenByVisitIds(this.prisma, ids)`. Gắn vào mỗi item `openCases: TroubleCaseDto[]` (rỗng nếu không có case).
- `clearTroubleGate`:
  - Khoá visit (`FOR UPDATE`) trước, theo quy ước visit → case.
  - Kiểm tra 404 và 400 `NOT_IN_TROUBLE_GATE` như cũ.
  - Nếu còn case `OPEN` thì trả 409 `TROUBLE_CASE_OPEN`, kèm thông điệp: "Container còn Trouble Case chưa xử lý; duyệt vượt hoặc kiểm tra lại trước khi rời Trouble Gate."
  - Visit cũ (đặt `troubleGateAt` trước luồng mới, không có case) vẫn clear tay được như trước.
- Phần ghi `containerVisit.update` và `containerEvent.create` giữ nguyên.

- [ ] **Step 1: Viết test (đang fail)**

```ts
// src/modules/trouble-gate/services/trouble-gate.service.spec.ts
import { ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import { TroubleCaseStatus } from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { TroubleCaseService } from '../../workflow/services/trouble-case.service';
import type { TroubleCaseDto } from '../../workflow/types/checkpoint.types';
import { TroubleGateService } from './trouble-gate.service';

const actor = { id: 'manager-1', icdId: 'icd-1' } as AuthenticatedUser;

describe('TroubleGateService.findAll', () => {
  it('attaches the open Trouble Cases of each visit with a single lookup', async () => {
    const openCase = { id: 'case-1', containerVisitId: 'visit-1' } as TroubleCaseDto;
    const prisma = {
      containerVisit: {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue([{ id: 'visit-1' }, { id: 'visit-2' }]),
      },
    };
    const troubleCases = {
      findOpenByVisitIds: jest.fn().mockResolvedValue(new Map([['visit-1', [openCase]]])),
    };
    const service = new TroubleGateService(
      prisma as unknown as PrismaService,
      troubleCases as unknown as TroubleCaseService,
    );

    const result = await service.findAll(actor);

    expect(troubleCases.findOpenByVisitIds).toHaveBeenCalledTimes(1);
    expect(troubleCases.findOpenByVisitIds).toHaveBeenCalledWith(prisma, ['visit-1', 'visit-2']);
    expect(result.data).toEqual([
      { id: 'visit-1', openCases: [openCase] },
      { id: 'visit-2', openCases: [] },
    ]);
  });
});

describe('TroubleGateService.clearTroubleGate', () => {
  function setup(openCount: number) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      containerVisit: {
        findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', troubleGateAt: new Date('2026-12-09T01:00:00Z') }),
        update: jest.fn().mockResolvedValue({ id: 'visit-1', troubleGateAt: null }),
      },
      troubleCase: { count: jest.fn().mockResolvedValue(openCount) },
      containerEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn(async (cb: (client: unknown) => unknown) => cb(tx)) };
    const service = new TroubleGateService(prisma as unknown as PrismaService, {} as TroubleCaseService);
    return { tx, service };
  }

  it('refuses to clear while a Trouble Case is still open', async () => {
    const s = setup(2);

    const promise = s.service.clearTroubleGate('visit-1', actor);

    await expect(promise).rejects.toBeInstanceOf(ConflictException);
    await expect(promise).rejects.toMatchObject({
      response: { code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_OPEN },
    });
    expect(s.tx.troubleCase.count).toHaveBeenCalledWith({
      where: { containerVisitId: 'visit-1', status: TroubleCaseStatus.OPEN },
    });
    expect(s.tx.containerVisit.update).not.toHaveBeenCalled();
    expect(s.tx.containerEvent.create).not.toHaveBeenCalled();
  });

  it('locks the visit and clears it when no Trouble Case is open', async () => {
    const s = setup(0);

    const result = await s.service.clearTroubleGate('visit-1', actor);

    const lockOrder = s.tx.$queryRaw.mock.invocationCallOrder[0] ?? 0;
    const readOrder = s.tx.containerVisit.findFirst.mock.invocationCallOrder[0] ?? 0;
    expect(lockOrder).toBeGreaterThan(0);
    expect(lockOrder).toBeLessThan(readOrder);
    expect(s.tx.containerVisit.update).toHaveBeenCalledWith({
      where: { id: 'visit-1' },
      data: { troubleGateAt: null },
    });
    expect(result).toEqual({ id: 'visit-1', troubleGateAt: null });
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/trouble-gate/services/trouble-gate.service.spec.ts`

Expected: suite FAIL với `TS2554: Expected 1 arguments, but got 2.`

- [ ] **Step 3: Viết code**

`src/modules/trouble-gate/services/trouble-gate.service.ts` — thay toàn bộ bằng:

```ts
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { PrismaService } from '../../../database/prisma.service';
import { Prisma, TroubleCaseStatus } from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import { TroubleCaseService } from '../../workflow/services/trouble-case.service';

export interface QueryTroubleGateParams {
  page?: number;
  pageSize?: number;
}

@Injectable()
export class TroubleGateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly troubleCaseService: TroubleCaseService,
  ) {}

  async findAll(actor: AuthenticatedUser, params: QueryTroubleGateParams = {}) {
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 50;
    const skip = (page - 1) * pageSize;

    const where = {
      icdId: actor.icdId,
      troubleGateAt: { not: null },
    };

    const [total, items] = await Promise.all([
      this.prisma.containerVisit.count({ where }),
      this.prisma.containerVisit.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { troubleGateAt: 'desc' },
        include: {
          container: true,
          truckVisitLinks: { include: { truckVisit: { include: { transporter: true } } } },
          operationalHolds: {
            where: { status: 'ACTIVE' },
            select: { holdType: true },
          },
        },
      }),
    ]);

    // Luồng ContPark: gắn Trouble Case OPEN của từng visit (một truy vấn cho cả trang).
    const openCasesByVisit = await this.troubleCaseService.findOpenByVisitIds(
      this.prisma,
      items.map((item) => item.id),
    );

    return {
      data: items.map((item) => ({ ...item, openCases: openCasesByVisit.get(item.id) ?? [] })),
      meta: getPaginationMeta(page, pageSize, total),
    };
  }

  async setPriorityFlag(visitId: string, priorityFlag: boolean, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: visitId, icdId: actor.icdId },
    });

    if (!visit) {
      throw new NotFoundException({
        code: 'CONTAINER_VISIT_NOT_FOUND',
        message: 'Không tìm thấy lượt container.',
      });
    }

    return this.prisma.containerVisit.update({
      where: { id: visitId },
      data: { priorityFlag },
    });
  }

  async clearTroubleGate(visitId: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      // Khoá visit trước (quy ước visit → case) để không lệch với override/recheck chạy song song.
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM container_visit WHERE id = ${visitId} AND icd_id = ${actor.icdId} FOR UPDATE`,
      );

      const visit = await tx.containerVisit.findFirst({
        where: { id: visitId, icdId: actor.icdId },
      });

      if (!visit) {
        throw new NotFoundException({
          code: 'CONTAINER_VISIT_NOT_FOUND',
          message: 'Không tìm thấy lượt container.',
        });
      }

      if (!visit.troubleGateAt) {
        throw new BadRequestException({
          code: 'NOT_IN_TROUBLE_GATE',
          message: 'Container không đang trong trạng thái Trouble Gate.',
        });
      }

      const openCaseCount = await tx.troubleCase.count({
        where: { containerVisitId: visitId, status: TroubleCaseStatus.OPEN },
      });
      if (openCaseCount > 0) {
        throw new ConflictException({
          code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_OPEN,
          message: 'Container còn Trouble Case chưa xử lý; duyệt vượt hoặc kiểm tra lại trước khi rời Trouble Gate.',
          openCaseCount,
        });
      }

      const updated = await tx.containerVisit.update({
        where: { id: visitId },
        data: { troubleGateAt: null },
      });

      await tx.containerEvent.create({
        data: {
          visitId,
          eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_CLEARED,
          actorId: actor.id,
        },
      });

      return updated;
    });
  }
}
```

`src/modules/trouble-gate/trouble-gate.module.ts` — thay toàn bộ bằng:

```ts
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { TroubleGateController } from './trouble-gate.controller';
import { TroubleGateService } from './services/trouble-gate.service';

@Module({
  imports: [PrismaModule, WorkflowModule],
  controllers: [TroubleGateController],
  providers: [TroubleGateService],
  exports: [TroubleGateService],
})
export class TroubleGateModule {}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/trouble-gate/services/trouble-gate.service.spec.ts`

Expected: `Tests: 3 passed, 3 total`.

- [ ] **Step 5: Checkpoint**

Run:
- `pnpm --filter @icd/api test -- src/modules/trouble-gate`
- `pnpm --filter @icd/api typecheck`

Expected: PASS; typecheck exit 0. `this.prisma` (`PrismaService`) gán được cho `WorkflowDb` (`Prisma.TransactionClient`) vì `TransactionClient` là `Omit` của client.

File đã đổi:
- `trouble-gate.service.ts`
- `trouble-gate.service.spec.ts` (mới)
- `trouble-gate.module.ts`

---

## Task 18: Kiểm tra tổng

**Files:** không tạo hay sửa file nào. Task này chỉ chạy kiểm tra trên toàn bộ thay đổi của Task 1–17.

- [ ] **Step 1: Rà lại mọi chỗ gọi constructor đã đổi**

Run (chỉ đọc, cwd = main checkout):

```bash
grep -rnE "new (GateInService|GatePassService|GatePassReadinessService|GateOutService|OperationalHoldService|TroubleGateService|EirService|TruckAppointmentService|SettingService)\(" apps/api/src apps/api/test
```

Expected: chỉ có 7 file, đều đã được plan này cập nhật:
- `gate-pass/services/gate-pass-readiness.service.spec.ts` (Task 14)
- `gate-pass/services/gate-pass-qr.service.spec.ts` (Task 14)
- `gate-in/gate-in.service.spec.ts` (Task 13)
- `eir/services/eir.service.spec.ts` (Task 12)
- `truck-appointments/services/truck-appointment.service.spec.ts` (Task 11)
- `gate-out/services/gate-out.service.spec.ts` (Task 15)
- `settings/setting.service.spec.ts` (Task 2)

Hai suite mới `operational-hold.service.spec.ts` (Task 16) và `trouble-gate.service.spec.ts` (Task 17) cũng nằm trong kết quả nếu grep chạy sau Task 16–17. Nếu có file nào khác, thêm các tham số constructor mới theo đúng thứ tự trong task tương ứng, dùng `{} as never` cho tham số không dùng tới.

- [ ] **Step 2: Chạy toàn bộ unit test API**

Run: `pnpm --filter @icd/api test`

Expected:
- Dòng `Test Suites:` và dòng `Tests:` đều **không** có chữ `failed`.
- 15 suite mới đều PASS, tổng 85 test:

| Suite | Test |
|---|---|
| `src/modules/workflow/` (10 suite: `workflow-prisma-contract`, `workflow-shared-constants`, `constants/checkpoint-codes.constants`, `utils/plate.util`, `services/workflow-settings.service`, `services/appointment-matcher`, `services/trouble-case.service`, `services/checkpoint.service`, `controllers/trouble-case.controller`, `workflow.module`) | 69 |
| `src/modules/settings/operational-settings.spec.ts` | 5 |
| `src/modules/gate-pass/services/gate-pass-issue.service.spec.ts` | 3 |
| `src/modules/gate-out/dto/confirm-gate-out.dto.spec.ts` | 2 |
| `src/modules/operational-holds/services/operational-hold.service.spec.ts` | 3 |
| `src/modules/trouble-gate/services/trouble-gate.service.spec.ts` | 3 |

- Các suite đã sửa cũng PASS:
  - `setting.service.spec.ts`: 5
  - `truck-appointment.service.spec.ts`: 16
  - `eir.service.spec.ts`: 8
  - `gate-in.service.spec.ts`: 11
  - `gate-out.service.spec.ts`: 6
  - `gate-pass-readiness.service.spec.ts` + `gate-pass-qr.service.spec.ts`: 12 (cùng `gate-pass-issue` là 15, như Task 14)

Nếu một suite ngoài danh sách trên FAIL, đọc thông báo lỗi trước khi sửa:
- Lỗi `TS2554 Expected N arguments` → quay lại Step 1.
- Lỗi khác → xem stack trace. Nếu nó không đi qua file nào trong bảng **File Structure**, đó là lỗi có sẵn từ trước: ghi vào báo cáo, không sửa trong plan này.

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @icd/api typecheck`

Expected: exit 0, không có dòng `error TS`.

- [ ] **Step 4: Build**

Run: `pnpm --filter @icd/api build`

Expected: exit 0; có file `apps/api/dist/modules/workflow/workflow.module.js`.

- [ ] **Step 5: Boot DI toàn ứng dụng**

Cần MySQL dev đang chạy và migration Task 1 đã áp dụng. Lệnh không in nội dung `.env`.

Run (cwd = `apps/api`):

```bash
API_PORT=3999 node -e "const {NestFactory}=require('@nestjs/core');const {AppModule}=require('./dist/app.module');NestFactory.createApplicationContext(AppModule,{logger:['error','warn']}).then(async a=>{console.log('DI_OK');await a.close();process.exit(0)}).catch(e=>{console.error(e);process.exit(1)})"
```

Expected: in ra `DI_OK`, exit 0.

Khi thất bại:
- `Nest can't resolve dependencies of the <X>` → module chứa `<X>` thiếu import (`WorkflowModule`, `EirModule` hoặc `TruckAppointmentsModule`). So lại phần module của Task 13–17.
- `A circular dependency between modules` → một trong `WorkflowModule`, `EirModule`, `TruckAppointmentsModule` đang import ngược module gate. Plan này không thêm import như vậy; kiểm tra thay đổi ngoài plan.
- Lỗi kết nối DB → không phải lỗi DI. Bật MySQL dev rồi chạy lại.

- [ ] **Step 6: Ghi chú phạm vi e2e**

Plan 01 **không** chạy `pnpm --filter @icd/api test:e2e`:
- `test/core-lifecycle.e2e-spec.ts` và `test/core-lifecycle-failures.e2e-spec.ts` đi qua gate-in → gate pass → gate-out mà không tạo lịch hẹn hay Release Order theo luồng mới. Chúng sẽ gặp 409 `CHECKPOINT_FAILED` khi `ENFORCED_SINCE` có giá trị và các cờ `REQUIRE_*` bật.
- Plan 02 cập nhật các e2e này cùng seed. Vì vậy không gộp plan 01 riêng lẻ khi chưa có plan 02.

- [ ] **Step 7: Checkpoint tổng**

Run (chỉ đọc): `git status --short apps/api`

Expected: đúng các file trong bảng **File Structure**, không thừa không thiếu:

Mới (`??`):
- `prisma/migrations/<timestamp>_contpark_workflow_checkpoints/`
- `src/modules/workflow/` (toàn bộ thư mục)
- `src/modules/settings/operational-settings.spec.ts`
- `src/modules/gate-pass/services/gate-pass-issue.service.spec.ts`
- `src/modules/gate-out/dto/confirm-gate-out.dto.spec.ts`
- `src/modules/operational-holds/services/operational-hold.service.spec.ts`
- `src/modules/trouble-gate/services/trouble-gate.service.spec.ts`

Đã sửa (`M`):
- `prisma/schema.prisma`
- `prisma/seed/data/permissions.data.ts`, `prisma/seed/data/role-permissions.data.ts`
- `src/app.module.ts`
- `src/common/constants/permission-codes.constants.ts`
- `src/modules/audit/audit.constants.ts`
- `src/modules/containers/constants/container-event-types.constants.ts`
- `src/modules/settings/operational-settings.ts`, `setting.service.ts`, `setting.service.spec.ts`
- `src/modules/truck-appointments/services/truck-appointment.service.ts`, `truck-appointment.service.spec.ts`
- `src/modules/eir/services/eir.service.ts`, `eir.service.spec.ts`
- `src/modules/gate-in/gate-in.service.ts`, `gate-in.module.ts`, `gate-in.service.spec.ts`
- `src/modules/gate-pass/constants/gate-pass-blocker-codes.constants.ts`, `services/gate-pass-readiness.service.ts`, `services/gate-pass-readiness.service.spec.ts`, `services/gate-pass.service.ts`, `services/gate-pass-qr.service.spec.ts`, `gate-pass.module.ts`
- `src/modules/gate-out/services/gate-out.service.ts`, `gate-out.service.spec.ts`, `dto/confirm-gate-out.dto.ts`, `gate-out.module.ts`
- `src/modules/operational-holds/services/operational-hold.service.ts`, `operational-holds.module.ts`
- `src/modules/trouble-gate/services/trouble-gate.service.ts`, `trouble-gate.module.ts`

`src/generated/prisma/` cũng thay đổi do `prisma:generate`; đây là mã sinh, không cần review.

Không commit (addendum X-1). Báo cáo cho người điều phối: kết quả Step 2–5 và danh sách trên.

---

## Lệch hợp đồng

So với index §3. Không đổi hay đổi tên bất kỳ mục nào trong index; các điểm dưới đây là **bổ sung** hoặc **làm rõ hành vi** mà index chưa nói.

**1. Export bổ sung trong module `workflow`** (plan 02 dùng được, không bắt buộc):
- `constants/checkpoint-codes.constants.ts`: `STAGE_CHECKPOINT_CODES`.
- `types/checkpoint.types.ts`: `WorkflowDb` (= `Prisma.TransactionClient`), `CheckpointFailure`, `TroubleCaseDto` (đúng dạng index §3.5).
- `services/appointment-matcher.ts`: `APPOINTMENT_LOOKUP_HORIZON_MS`, `releaseItemFilter`.
- `services/trouble-case.service.ts`: `TROUBLE_CASE_DTO_SELECT`, `OpenTroubleCaseInput`, `ResolveTroubleCaseFilter`.
- `services/checkpoint.service.ts`: `STAGE_ELIGIBLE_STATES`, `STAGE_LABELS`.
- `eir/services/eir.service.ts`: `CreateEirInTxInput`.
- `gate-pass/services/gate-pass-readiness.service.ts`: `GatePassReadinessOptions`.

**2. Kiểu trả về index chưa ghi:**
- `CheckpointService.verifyInTx(...)` trả `Promise<CheckpointEvaluation>` để caller lấy `matchedAppointmentId`.
- `TroubleCaseService.syncTroubleGate(tx, visitId, actorId)` trả `Promise<boolean>` (có đổi `troubleGateAt` hay không). Hàm có chốt chặn: còn hold ACTIVE thì không xoá `troubleGateAt`.
- `TroubleCaseService.resolveInTx(tx, idOrFilter, actorId)` nhận id hoặc filter `{ containerVisitId, stage?, codes?, statuses? }`, trả số case đã đóng.
- `TroubleCaseService.findOpenByVisitIds(db, ids)` trả `Map<string, TroubleCaseDto[]>`.

**3. Readiness (`gate-pass`):**
- Thêm 3 blocker code trùng tên mã chốt: `REPAIR_PENDING`, `RELEASE_ORDER_MISSING`, `OUTBOUND_APPOINTMENT_MISSING`.
- `GatePassReadinessService`: constructor thêm tham số thứ 5 `@Optional() checkpointService`. `evaluateReadiness` thêm tham số cuối `options: GatePassReadinessOptions = {}`.
- Chỉ đánh giá chốt ở mode `ISSUE`; mode `GATE_OUT` bỏ qua, để case đã duyệt vượt và tiêu thụ lúc phát hành không chặn lại ở cổng ra.
- Response readiness thêm `details.checkpoints`.

**4. HTTP:**
- Response confirm gate-out thêm `eirRecordId`. Index ghi "—", nên client cũ không vỡ.
- `override` và `recheck` trả 200 (Nest mặc định 201 cho POST; controller đặt `@HttpCode(200)`).
- `recheck` một case đã đóng → 409 `TROUBLE_CASE_CLOSED`.
- 409 `TROUBLE_CASE_OPEN` của clear-trouble-gate kèm `openCaseCount`.

**5. Hành vi đối chiếu lịch hẹn và setting:**
- Lịch hẹn được tìm trong một khoảng nhìn trước/sau (horizon) quanh `now`. Lịch OUT đã qua cửa sổ + grace trả `OUT_OF_WINDOW`, không phải `MISSING`.
- `matchOutbound` coi lịch `CHECKED_IN` là hợp lệ (xe đã vào cổng để lấy hàng).
- Reset setting kiểu datetime trả về `''` (không đặt mốc). `ENFORCED_SINCE` lưu dạng ISO UTC.
- Hàng EXPORT được tính PASS cho `RELEASE_ORDER_MISSING`.

**6. Điều kiện và chốt chặn:**
- Visit đang có Gate Pass còn hiệu lực không thuộc diện chốt GATE_PASS (tránh mở case khi phát hành lại).
- `markCheckedInInTx` chỉ gắn `truckVisitId` khi lịch chưa có truck visit và truck visit đó chưa thuộc lịch khác. Cột này `@unique`, nên gắn trùng sẽ ném P2002 và làm hỏng cả transaction gate-in.

**7. Xử lý case:**
- Gate-in khi container đang bị giữ hàng: mở case `OPERATIONAL_HOLD` (không duyệt vượt được) và để `syncTroubleGate` đặt `troubleGateAt`, thay vì đặt `troubleGateAt` trực tiếp như trước.
- Release hold cuối cùng đóng case `OPERATIONAL_HOLD` ở **mọi** stage của visit đó.

---

## Self-review

**1. Phủ spec** (`docs/superpowers/specs/2026-12-09-contpark-workflow-design.md`):

| Mục spec | Task |
|---|---|
| §3.1–3.3 Schema (enum, `TroubleCase`, `TruckAppointment.direction/releaseOrderId`) + dữ liệu migration | 1 |
| §3.4 Quy trình migrate (review SQL, không reset) | 1 |
| §4 Setting vận hành có kiểu (7 key) | 2, 5 |
| §5, §5.1–5.2 Mã chốt, quy tắc khớp lịch hẹn | 4, 6, 8 |
| §6.1–6.3 `evaluate` / `assertPassable` / `verifyInTx` | 8, 9 |
| §6.4 Móc vào Gate-in, Gate Pass, Gate-out | 13, 14, 15 |
| §7.1–7.3 Mở case, duyệt vượt, kiểm tra lại | 7, 10 |
| §7.4 Giữ hàng khi gate-in; release hold đóng case | 13, 16 |
| §7.5 Clear Trouble Gate bị chặn | 17 |
| §7.6 Event mới | 3 |
| §9 EIR GATE_OUT | 12, 15 |
| §10 API: quyền + endpoint `trouble-cases`, `openCases` của `GET /trouble-gate` | 3, 10, 17 |
| §11 Mã lỗi (`CHECKPOINT_FAILED`, `CHECKPOINT_NOT_OVERRIDABLE`, `TROUBLE_CASE_*`) | 4, 9, 10, 17 |
| §15.1–15.2 Unit test mới + cập nhật spec hiện có | 1–17, 18 |

Ngoài phạm vi plan 01, thuộc plan 02:
- Tự sinh Work Instruction.
- Hoàn tất lịch hẹn IN qua truck visit (`completeByTruckVisitInTx`).
- `RELEASE_ORDER_IN_USE`.
- Endpoint stage (`workflow-stage`), seed demo, cập nhật e2e.

**2. Quét placeholder:**

Run (chỉ đọc): `grep -nE "TODO|TBD|FIXME|implement later|tương tự task" docs/superpowers/plans/2026-12-09-contpark-workflow-01-api-core.md`

Expected: đúng một dòng, là chính dòng chứa lệnh grep này (đã chạy khi viết plan). `<timestamp>` trong tên thư mục migration do Prisma sinh lúc chạy `migrate dev`, không phải placeholder. `<đường-dẫn-spec>` ở mục 0 là cú pháp lệnh mẫu.

**3. Nhất quán tên và kiểu với index §3:**
- Tên file trong `modules/workflow/` khớp §3.3.
- `CHECKPOINT_CODES` (6 mã), `NON_OVERRIDABLE_CODES`, `WORKFLOW_ERROR_CODES` (5 mã) khớp nguyên văn.
- `CheckpointContext`, `CheckpointStatus`, `CheckpointResult`, `CheckpointEvaluation`, `WorkflowSettings`, `AppointmentMatch`, `TroubleCaseDto` khớp từng trường.
- Chữ ký `CheckpointService.evaluate(db, stage, ctx)`, `.assertPassable(stage, ctx, actor)`, `.verifyInTx(tx, stage, ctx, actor)` khớp.
- `TruckAppointmentService.markCheckedInInTx(tx, appointmentId, truckVisitId)`, `.completeInTx(tx, appointmentId)` khớp.
- `EirService.createInTx(tx, input)` khớp.
- `PERMISSION_CODES.TROUBLE_GATE_OVERRIDE = 'trouble_gate.override'` khớp. 3 event `TROUBLE_CASE_OPENED` / `_OVERRIDDEN` / `_RESOLVED` khớp.
- Body 409 `{ code, message, details: { stage, failures[] } }`, với `troubleCaseId: string | null`, khớp §3.5.
- Endpoint `POST trouble-cases/:id/override` và `POST trouble-cases/:id/recheck` khớp.
- `GET /trouble-gate` có `openCases: TroubleCaseDto[]`. Body gate-out có thêm 4 trường tuỳ chọn.

**4. Câu hỏi còn mở:**
- Spec §10 yêu cầu quyền `container.update` cho recheck. Seed hiện tại chỉ gán quyền đó cho OPERATOR, YARD_STAFF và ADMIN, không có MANAGER. Guard là ALL-of, nên MANAGER duyệt vượt được nhưng không kiểm tra lại được. Cần quyết định: gán thêm `container.update` cho MANAGER trong seed (plan 02), hay giữ nguyên vì recheck là việc của nhân viên hiện trường.
