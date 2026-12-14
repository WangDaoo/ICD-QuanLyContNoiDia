# Thiết kế: Luồng công việc kiểu ContPark (chốt chặn bắt buộc + giao diện theo module)

> Ngày: 2026-12-09
> Nhánh đích: feat/logistics-interface-refresh (main checkout). File được soạn trong worktree `bypass-auth-login-bb9019` vì hook phiên chặn ghi vào main; khi triển khai cần chép sang main.
> Mục đích: Đưa các module kiểu ContPark đã có (hẹn giờ xe, M&R, Release Order, Work Instruction, EIR) vào luồng lõi gate-in → bãi → gate pass → gate-out thành **chốt chặn bắt buộc**, và tổ chức lại web theo module như ContPark.
> Trạng thái: Thiết kế đã duyệt (Phần 1–4). File để untracked, chưa commit.

---

## 1. Mục tiêu & phạm vi

### 1.1 Mục tiêu

- **(A) Chốt chặn bắt buộc** trong luồng lõi:
  1. Xe phải có lịch hẹn trước khi gate-in. Áp dụng cả chiều vào (IN) và chiều ra (OUT).
  2. Container hỏng nặng phải sửa xong mới được cấp Gate Pass.
  3. Container IMPORT/STORAGE phải có Release Order đã duyệt trước khi cấp Gate Pass.
  4. Work Instruction được tự sinh và tự đóng theo từng bước.
  5. Gate-out tự lập EIR GATE_OUT.
- **Ngoại lệ:** chốt chặn không đạt thì mở một Trouble Case, hiển thị ở Trouble Gate. MANAGER/ADMIN được duyệt vượt, bắt buộc ghi lý do, có audit.
- **(C) Giao diện web theo module:** thanh module ngang, bên dưới là dải tab con. Thay cho Sidebar hiện tại.

### 1.2 Ngoài phạm vi

- Tái cấu trúc điều hướng mobile. Mobile chỉ thêm màn hình bị chặn và checklist.
- Duyệt báo giá sửa chữa qua customer portal.
- Thay đổi CODECO. Gate-out hiện đã enqueue CODECO; giữ nguyên.
- EDI booking/pre-advice.
- Thay đổi tính cước.
- TTL cho override.
- Duyệt vượt trên mobile.

---

## 2. Luồng end-to-end

| # | Bước | Chốt chặn / tự động hoá |
|---|---|---|
| 1 | Đặt hẹn vào: `TruckAppointment` với `direction=IN`, kèm biển số, slot và container nếu có | — |
| 2 | Gate-in (`GateInService.gateIn`) | Checkpoint `GATE_IN`: `APPOINTMENT_MISSING`, `APPOINTMENT_OUT_OF_WINDOW`. Đạt thì appointment → `CHECKED_IN` và gắn `truckVisitId` |
| 3 | Gate-in thành công | Tự sinh WI `MOVE` (vào bãi). EIR GATE_IN tạo như hiện tại. Nếu `conditionCode ∈ {MAJOR_DAMAGE, NOT_SUITABLE_FOR_USE}`: `repairStatus=PENDING`, tạo `RepairEstimate` DRAFT và WI `SURVEY` |
| 4 | Xếp bãi (`YardAssignmentService.assign`) | Đóng WI `MOVE` vào |
| 5 | Lập và submit báo giá | Đóng WI `SURVEY` |
| 6 | Duyệt báo giá | Tạo WO (đã có), tự sinh WI `REPAIR` |
| 7 | WO start, rồi complete | `repairStatus` IN_PROGRESS, rồi COMPLETED (đã có). Complete thì đóng WI `REPAIR` |
| 8 | Release Order `AUTHORIZED` | Chỉ cần cho IMPORT/STORAGE |
| 9 | Đặt hẹn ra: `direction=OUT` | IMPORT/STORAGE kèm `releaseOrderId`. EXPORT khớp theo `containerNumber` |
| 10 | Cấp Gate Pass (`GatePassService.issue`) | Checkpoint `GATE_PASS`: `REPAIR_PENDING`, `RELEASE_ORDER_MISSING`, `OUTBOUND_APPOINTMENT_MISSING`, cộng các blocker hiện có (billing, hold). Cấp xong tự sinh WI `MOVE` ra |
| 11 | Gate-out (`GateOutService.confirmGateOut`) | Checkpoint `GATE_OUT`: `APPOINTMENT_MISSING`, `APPOINTMENT_OUT_OF_WINDOW` (chỉ hẹn OUT). Trong tx: EIR GATE_OUT (mới), khớp RO item → `MATCHED` (đã có; RO → `FULFILLED` khi hết item), visit → `EXITED`, đóng WI `MOVE` ra, appointment OUT → `COMPLETED` |

Hai điểm vòng đời cần lưu ý:
- **Appointment IN → `COMPLETED`** khi truck visit hoàn tất. Điểm móc là `TruckVisitTransitionService.complete` / `completeIfAllContainersGateIn`.
- **Huỷ Gate Pass** (`GatePassService.cancel`) huỷ WI `MOVE` ra đang mở.

---

## 3. Mô hình dữ liệu & migration

Migration tên `contpark_workflow_checkpoints`.

### 3.1 `TruckAppointment` (bổ sung)

- `direction AppointmentDirection @default(IN)`, với enum mới `AppointmentDirection { IN OUT }`.
- `releaseOrderId String?`, quan hệ tới `ReleaseOrder`, có index.
- Index `(siteId, direction, status, slotStart)`.

### 3.2 `TroubleCase` (model mới)

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | String @id | |
| siteId | String | |
| containerVisitId | String | **Bắt buộc** |
| truckVisitId | String? | |
| stage | `CheckpointStage` | enum mới `GATE_IN`, `GATE_PASS`, `GATE_OUT` |
| checkpointCode | String | Mã ở mục 5 |
| overridable | Boolean | Chụp tại lúc mở case |
| detailJson | Json? | Dữ liệu chẩn đoán: biển số, slot, RO… |
| status | `TroubleCaseStatus` | enum mới `OPEN`, `OVERRIDDEN`, `RESOLVED` |
| openedAt, openedById | DateTime, String | |
| overriddenAt, overriddenById, overrideReason | nullable | |
| resolvedAt, resolvedById | nullable | `resolvedById` null nghĩa là hệ thống tự resolve |

- Index `(containerVisitId, status)` và `(siteId, status, openedAt)`.
- **Bất biến:** mỗi bộ `(containerVisitId, stage, checkpointCode)` có tối đa **một** case ở trạng thái `OPEN` hoặc `OVERRIDDEN`. Service đảm bảo điều này bằng cách khoá dòng visit (`SELECT … FOR UPDATE`), không dùng unique constraint.

### 3.3 Dữ liệu migration

- Thêm 7 key `IcdSetting` cho mỗi site (mục 4).
- `WORKFLOW_ENFORCED_SINCE` nhận `NOW(3)` tại thời điểm migrate.

### 3.4 Quy trình migrate

1. `prisma migrate dev --create-only`.
2. Review file SQL.
3. `prisma migrate deploy`.

**Không bao giờ** dùng `migrate reset`.

---

## 4. Cấu hình (`IcdSetting`, key UPPER_SNAKE)

| Key | Kiểu | Mặc định | Tác dụng |
|---|---|---|---|
| `WORKFLOW_REQUIRE_APPOINTMENT_IN` | boolean | true | Bật chốt hẹn ở GATE_IN |
| `WORKFLOW_REQUIRE_APPOINTMENT_OUT` | boolean | true | Bật chốt hẹn OUT ở GATE_PASS và GATE_OUT |
| `WORKFLOW_REQUIRE_REPAIR` | boolean | true | Bật `REPAIR_PENDING` |
| `WORKFLOW_REQUIRE_RELEASE_ORDER` | boolean | true | Bật `RELEASE_ORDER_MISSING` |
| `WORKFLOW_AUTO_WORK_INSTRUCTIONS` | boolean | true | Bật tự sinh/tự đóng WI |
| `APPOINTMENT_GRACE_MINUTES` | integer | 60 | Biên dung sai trước `slotStart` và sau `slotEnd` |
| `WORKFLOW_ENFORCED_SINCE` | datetime | thời điểm migrate | Visit có `createdAt` trước mốc này được miễn mọi chốt |

Thay đổi code đi kèm:
- `operational-settings.ts`: thêm trường `type: 'integer' | 'boolean' | 'datetime'` và các helper `settingBoolean`, `settingDate`.
- `SettingService.update`: validate theo `type`.
- `SettingsView` (web): thêm nhóm **"Luồng ContPark"**, boolean hiển thị bằng toggle.

---

## 5. Mã chốt chặn

Một checkpoint bị tắt bởi setting, hoặc thuộc visit được miễn, thì được tính là `SKIPPED`.

| Stage | Code | Điều kiện **không đạt** | Duyệt vượt? |
|---|---|---|---|
| GATE_IN | `APPOINTMENT_MISSING` | Không có appointment IN nào khớp (xem dưới) | Có |
| GATE_IN | `APPOINTMENT_OUT_OF_WINDOW` | Có appointment khớp biển số và container, nhưng `now` nằm ngoài `[slotStart − grace, slotEnd + grace]` | Có |
| GATE_IN | `OPERATIONAL_HOLD` | Có hold ACTIVE. **Không chặn gate-in** và **không** do `evaluate` sinh ra; case được mở trong tx gate-in, xem 7.4 | **Không** |
| GATE_PASS | `REPAIR_PENDING` | `repairStatus ∈ {PENDING, IN_PROGRESS}` | Có |
| GATE_PASS | `RELEASE_ORDER_MISSING` | Chỉ xét **IMPORT/STORAGE**: không có `ReleaseOrderItem` PENDING nào khớp visit, thuộc RO `AUTHORIZED` của site, còn hạn (`validUntil` null hoặc ≥ now) | Có |
| GATE_PASS | `OUTBOUND_APPOINTMENT_MISSING` | Không có appointment OUT còn hiệu lực cho container | Có |
| GATE_OUT | `APPOINTMENT_MISSING` | Không có appointment OUT khớp container và biển số Gate Pass | Có |
| GATE_OUT | `APPOINTMENT_OUT_OF_WINDOW` | Có appointment OUT khớp nhưng `now` ngoài cửa sổ grace | Có |

**Không phải checkpoint:**
- Billing và hold tại GATE_PASS vẫn là blocker readiness hiện có. Không được duyệt vượt.
- Work Instruction không bao giờ chặn luồng.

### 5.1 Quy tắc khớp

- **Chuẩn hoá biển số:** viết hoa, bỏ khoảng trắng, `-` và `.`.
- **Appointment IN (GATE_IN):**
  - Khớp khi `siteId` trùng, `direction=IN`, `status ∈ {BOOKED, CONFIRMED}`, biển số chuẩn hoá trùng `TruckVisit.vehiclePlate`, và `containerNumber` của appointment là null hoặc trùng số container.
  - Appointment ở trạng thái `CHECKED_IN` có `truckVisitId` trùng truck visit hiện tại cũng tính là khớp. Trường hợp này là xe chở 2 container.
- **Appointment OUT (GATE_PASS):**
  - Điều kiện chung: `direction=OUT`, `status ∈ {BOOKED, CONFIRMED, CHECKED_IN}`, `slotEnd + grace ≥ now`. `CHECKED_IN` là xe đã vào cổng để lấy hàng.
  - Khớp nếu `containerNumber` trùng, **hoặc** `releaseOrderId` trỏ tới RO có item PENDING khớp visit.
  - Ở bước này không xét biển số.
- **Appointment OUT (GATE_OUT):** khớp như GATE_PASS. Thêm điều kiện: nếu cả appointment và `GatePass.vehiclePlate` đều có biển số thì hai biển số chuẩn hoá phải trùng. Kiểm tra cửa sổ thời gian như GATE_IN.
- **RO item khớp visit:** `containerVisitId = visit.id`, hoặc `containerNumber` trùng số container.

### 5.2 Ràng buộc liên quan

- `ReleaseOrderService.cancel`: nếu RO có item khớp với visit đang có Gate Pass ACTIVE thì từ chối, trả **409 `RELEASE_ORDER_IN_USE`**. Lý do: GATE_OUT không kiểm tra lại RO.
- Gate Pass hết hạn và được cấp lại thì checkpoint GATE_PASS chạy lại. Override cũ đã bị tiêu thụ, nên cần duyệt vượt mới.

---

## 6. `CheckpointService` (module mới `modules/workflow/`)

```ts
type CheckpointContext = { icdId: string; containerVisitId: string; truckVisitId?: string; gatePassId?: string; now: Date };
type CheckpointResult = { stage: CheckpointStage; code: string; status: 'PASS' | 'FAIL' | 'OVERRIDDEN' | 'SKIPPED'; message: string; overridable: boolean; troubleCaseId?: string };
```

### 6.1 `evaluate(db, stage, ctx) → CheckpointResult[]`

- Chỉ đọc. Dùng được với `PrismaService` hoặc `tx`.
- Đọc setting, mốc `WORKFLOW_ENFORCED_SINCE` và case OVERRIDDEN đang chờ. Mỗi checkpoint của stage trả về một kết quả.
- Readiness, endpoint workflow và stage chip đều dùng hàm này.

### 6.2 `assertPassable(stage, ctx, actor)` — pha 1, tx riêng, chạy **trước** tx chính

1. Khoá dòng visit (`FOR UPDATE`).
2. Gọi `evaluate`.
3. Với mỗi `FAIL`: tìm case OPEN cùng `(visit, stage, code)`. Chưa có thì tạo case OPEN mới, ghi event `TROUBLE_CASE_OPENED`.
4. Case OPEN của stage này mà checkpoint giờ `PASS`/`SKIPPED` thì chuyển sang `RESOLVED`, với `resolvedById=null` và event `TROUBLE_CASE_RESOLVED`.
5. Đồng bộ `troubleGateAt`: có ít nhất một case `OPEN` thì set (giữ giá trị cũ nếu đã có), không còn case `OPEN` nào thì clear. Case `OVERRIDDEN` không giữ `troubleGateAt`.
6. **Commit.** Nếu còn `FAIL` thì ném **409 `CHECKPOINT_FAILED`**.

Pha 1 nằm ngoài tx chính để case không bị rollback khi bị chặn.

### 6.3 `verifyInTx(tx, stage, ctx, actor)` — pha 2, trong tx chính

- Đánh giá lại trong tx chính. Còn `FAIL` (do race) thì ném 409, rollback tx chính.
- Mỗi checkpoint `OVERRIDDEN` thì **tiêu thụ** case: chuyển sang `RESOLVED` với `resolvedById=actor`, ghi event `TROUBLE_CASE_RESOLVED`.

### 6.4 Điểm móc

| Service | Pha 1 | Pha 2 |
|---|---|---|
| `GateInService.gateIn` | `assertPassable(GATE_IN)` | `verifyInTx`. Appointment → `CHECKED_IN` và gắn `truckVisitId` |
| `GatePassService.issue` | `assertPassable(GATE_PASS)`, sau đó mới chạy readiness hiện có | `verifyInTx` |
| `GateOutService.confirmGateOut` | `assertPassable(GATE_OUT)` | `verifyInTx`. Appointment OUT → `COMPLETED` |

- `GatePassReadinessService` mode `ISSUE` thêm blocker cho mỗi checkpoint GATE_PASS ở trạng thái `FAIL`, kèm `overridable` và `troubleCaseId`. Checkpoint `OVERRIDDEN` không tạo blocker.
- Mode `GATE_OUT` không thêm blocker workflow.

---

## 7. TroubleCase & duyệt vượt

### 7.1 `TroubleCaseService` (`modules/workflow/`)

- `openInTx(tx, input)`.
- `resolveInTx(tx, caseId | filter, actor?)`.
- `override(id, reason, actor)`.
- `recheck(id, actor)`.
- `syncTroubleGate(tx, visitId)`.

### 7.2 Duyệt vượt: `POST /trouble-cases/:id/override { reason }`

- **Permission mới:** `trouble_gate.override`, gán cho MANAGER và ADMIN qua seed.
- **Validate:**
  - `reason` sau khi trim dài ≥ 10 ký tự.
  - Case phải `OPEN`, nếu không trả 409 `TROUBLE_CASE_CLOSED`.
  - Case phải `overridable`, nếu không trả 422 `CHECKPOINT_NOT_OVERRIDABLE`.
- **Kết quả:**
  - Case → `OVERRIDDEN`, ghi `overriddenAt/ById/Reason`.
  - `AuditService.record` với action `TROUBLE_CASE_OVERRIDE`, có `reason`.
  - Event `TROUBLE_CASE_OVERRIDDEN`.
  - `syncTroubleGate`.
- **Dùng một lần:** override chỉ có hiệu lực cho lần thực hiện thành công kế tiếp của stage đó (6.3).

### 7.3 Kiểm tra lại: `POST /trouble-cases/:id/recheck`

- Permission `container.update`.
- Chạy `evaluate` cho stage của case. Đạt thì case → `RESOLVED`, sau đó `syncTroubleGate`.
- Trả về case sau cập nhật. Endpoint này không ném 409.

### 7.4 `OPERATIONAL_HOLD` tại gate-in — giữ hành vi hiện tại

- Gate-in vẫn đi tiếp. Thay cho việc set `troubleGateAt` trực tiếp, mã ở `gate-in.service.ts` (khối A-8) gọi `troubleCaseService.openInTx` với code `OPERATIONAL_HOLD` (không overridable), sau đó `syncTroubleGate`.
- Event `TROUBLE_GATE_REDIRECT` hiện có giữ nguyên.
- Khi hold được giải phóng: `OperationalHoldService` gọi `troubleCaseService.resolveInTx` cho case `OPERATIONAL_HOLD` của visit, nếu visit không còn hold ACTIVE nào.

### 7.5 `PUT /containers/:visitId/clear-trouble-gate` (đã có)

- Nếu visit còn case `OPEN` thì trả **409 `TROUBLE_CASE_OPEN`**.
- Không còn case OPEN thì giữ hành vi cũ.

### 7.6 Event mới (`CONTAINER_EVENT_TYPES`)

- `TROUBLE_CASE_OPENED`
- `TROUBLE_CASE_OVERRIDDEN`
- `TROUBLE_CASE_RESOLVED`

(Thay cho tên tạm `CHECKPOINT_OVERRIDDEN` trong bản trình bày.)

---

## 8. Work Instruction tự sinh

Tất cả đều nằm sau `WORKFLOW_AUTO_WORK_INSTRUCTIONS`. Bên ngoài chỉ gọi qua `WorkInstructionService`, không ghi thẳng Prisma (theo RULES.md: không bypass ownership).

### 8.1 API của `WorkInstructionService`

- `openSystemInstruction(tx, { siteId, containerVisitId, wiType, notes, actorId })`:
  - Idempotent: nếu đã có WI cùng visit và `wiType` đang `PENDING`/`IN_PROGRESS` thì trả lại WI đó.
  - `createdById = actorId`, là người thực hiện hành động gốc.
  - Ghi event `WORK_INSTRUCTION_CREATED`.
- `closeOpenInstructions(tx, visitId, wiType, actorId)`: các WI đang mở → `COMPLETED`.
- `cancelOpenInstructions(tx, visitId, wiType, actorId)`: các WI đang mở → `CANCELLED`.

### 8.2 Bảng sinh và đóng

| WI | Sinh tại | Đóng tại |
|---|---|---|
| `MOVE` vào | gate-in | `YardAssignmentService.assign` |
| `SURVEY` | gate-in khi hỏng nặng | submit `RepairEstimate` |
| `REPAIR` | duyệt `RepairEstimate` | `RepairWorkOrderService.complete` |
| `MOVE` ra | `GatePassService.issue` | gate-out. Huỷ khi `GatePassService.cancel` |

### 8.3 RepairEstimate DRAFT tại gate-in

- Tạo qua `RepairEstimateService`, thêm phương thức `createDraftInTx(tx, …)`.
- Ghi chú lấy từ EIR.
- Báo giá bị từ chối thì `repairStatus` vẫn là `PENDING`. Muốn xuất nguyên trạng thì phải duyệt vượt `REPAIR_PENDING`. Đây là quyết định có chủ đích của quản lý.

---

## 9. EIR GATE_OUT

- Thêm `EirService.createInTx(tx, input)`. Tách phần ghi `eirRecord` (và damages) của `createEir` ra để dùng lại.
- `ConfirmGateOutDto` thêm các trường tuỳ chọn `conditionCode`, `sealNumber`, `sealStatus`, `overallNotes`.
- `confirmGateOut` tạo EIR `GATE_OUT` trong tx. `conditionCode` mặc định là `SOUND`.

---

## 10. API

| Method & path | Quyền | Mô tả |
|---|---|---|
| `GET /trouble-gate` | `container.read` | Thêm `openCases[]` cho mỗi visit |
| `POST /trouble-cases/:id/override` | `trouble_gate.override` | Mục 7.2 |
| `POST /trouble-cases/:id/recheck` | `container.update` | Mục 7.3 |
| `GET /containers/:visitId/workflow` | `container.read` | `{ stage, checkpoints: CheckpointResult[] theo 3 stage, troubleCases, openWorkInstructions, appointments: {in, out}, releaseOrder }` |
| `GET /workflow/stage-summary` | `container.read` | `{ counts: Record<WorkflowStage, number>, openTroubleCases }` cho dashboard |
| `POST /truck-appointments` | `truck_appointment.manage` | Thêm `direction` (mặc định IN) và `releaseOrderId?` |
| `GET /truck-appointments` | (như cũ) | Thêm filter `direction` |
| Danh sách container visits | (như cũ) | Mỗi dòng thêm `workflowStage` và `hasOpenTroubleCase` |

### 10.1 Validate appointment OUT

- Phải có `containerNumber` hoặc `releaseOrderId`.
- `releaseOrderId` phải trỏ tới RO `AUTHORIZED` của site.
- Gửi `releaseOrderId` khi `direction=IN` thì trả 400.

### 10.2 Danh sách container visits

- Tính `workflowStage` theo lô. Mỗi trang chỉ thêm khoảng 3 query: RO item, appointment OUT, trouble case. Không có N+1.
- Web lọc theo stage ở phía client, vì `AppContext` đã giữ sẵn `containerVisits`.

### 10.3 Work queue

- Task type mới `TROUBLE_CASE` cho MANAGER/ADMIN, hiển thị "Duyệt sự cố".
- Mỗi case OPEN và overridable tạo một task.

---

## 11. Xử lý lỗi

Lỗi đi qua global filter hiện có, dạng `{ code, message, details? }`.

| HTTP | code | Khi nào |
|---|---|---|
| 409 | `CHECKPOINT_FAILED` | `details: { stage, failures: [{ code, message, overridable, troubleCaseId }] }` |
| 422 | `CHECKPOINT_NOT_OVERRIDABLE` | Duyệt vượt case không cho phép |
| 403 | (guard) | Không có `trouble_gate.override` |
| 409 | `TROUBLE_CASE_CLOSED` | Duyệt vượt case không còn OPEN |
| 409 | `TROUBLE_CASE_OPEN` | Clear trouble gate khi còn case OPEN |
| 409 | `RELEASE_ORDER_IN_USE` | Huỷ RO đang gắn với Gate Pass ACTIVE |
| 400 | (validation) | `reason` ngắn hơn 10 ký tự; dữ liệu appointment sai |

---

## 12. Giai đoạn container: `deriveWorkflowStage` (API)

Xét theo thứ tự, gặp điều kiện đầu tiên thì dừng:

| # | Điều kiện | Chip |
|---|---|---|
| 1 | `EXITED` | Đã ra |
| 2 | `CANCELLED` | (không hiện) |
| 3 | `GATE_PASS_ISSUED` | Đã release |
| 4 | `PENDING` / `AUTHORIZED` | Chờ hẹn |
| 5 | `IN_YARD` và `repairStatus=IN_PROGRESS` | Đang sửa |
| 6 | `IN_YARD` và `repairStatus=PENDING` | Hỏng |
| 7 | `IN_YARD` và mọi checkpoint GATE_PASS là `PASS`/`OVERRIDDEN`/`SKIPPED` (bỏ qua billing) | Sẵn sàng |
| 8 | Còn lại | Đã vào |

Nếu `hasOpenTroubleCase` thì chip có thêm chấm đỏ.

---

## 13. Giao diện web

### 13.1 Điều hướng theo module

- **`navigation-modules.ts`** (mới): `MODULES`, `moduleOf(tab)`. Kiểu `NavTabId` chuyển sang file này.
- **`ModuleBar.tsx`**: thanh module ngang dưới Header.
- **`ModuleTabs.tsx`**: dải tab con của module đang mở.
- `App.tsx` bỏ `Sidebar`.
- Màn hình hẹp (< `lg`): ModuleBar thu vào drawer, mở bằng nút menu ở Header.
- URL `/app/<tab>` giữ nguyên.
- Module bị ẩn khi user không truy cập được tab nào trong đó (`canAccessWebTab`).

| Module | Tab |
|---|---|
| Tổng quan | dashboard, work-queue, reports |
| Lệnh | manifests, release-orders, depot-orders, movement-orders |
| Cổng | gate-scheduling, truck-visits, gate-in, eir, trouble-gate, gate-pass |
| Bãi | yard, containers |
| M&R | repair |
| Tài chính | billing |
| EDI & Đối tác | edi, handovers, partner-clients, partner-api-logs, customer-portal |
| Quản trị | master-data, users-roles, settings, activity, admin |

### 13.2 Thành phần workflow

- **`WorkflowStageChip`**: chip giai đoạn và chấm đỏ. Dùng ở ContainersView và ContainerInspector.
- **DashboardView**: hàng KPI tile theo stage từ `/workflow/stage-summary`. Bấm tile để mở ContainersView đã lọc stage.
- **ContainerInspector**: khối **"Chốt chặn"** hiển thị checklist 3 stage từ `/containers/:visitId/workflow`, có nút "Kiểm tra lại".
- **TroubleGateView**:
  - Danh sách case OPEN.
  - Dialog duyệt vượt: lý do ≥ 10 ký tự. Chỉ hiện với `trouble_gate.override`.
  - Case không overridable hiện nhãn "Cần xử lý gốc".
- **`CheckpointFailureBanner`**:
  - GateInView và màn gate-out bắt 409 `CHECKPOINT_FAILED` rồi hiện danh sách lỗi.
  - Có link sang Trouble Gate.
  - Có nút "Thử lại" sau khi đã được duyệt vượt.
- **GateSchedulingView**: filter IN/OUT. Form có chọn `direction`; khi chọn OUT thì hiện chọn Release Order.
- **WorkQueueView**: nhóm "Duyệt sự cố" (task `TROUBLE_CASE`).
- **SettingsView**: nhóm "Luồng ContPark" (mục 4).

---

## 14. Mobile

- **Gate-in:** khi API trả 409 `CHECKPOINT_FAILED`, chuyển sang `GateInBlockedScreen` (mới). Màn hình liệt kê lỗi và báo đã gửi Trouble Gate. Không có duyệt vượt.
- **`ContainerDetailScreen`:** thêm chip giai đoạn và checklist chốt chặn, chỉ đọc.
- Không đổi cấu trúc `MainTabNavigator`.

---

## 15. Kiểm thử

### 15.1 Unit test (đặt cạnh service)

- `checkpoint.service.spec.ts`: mọi code, quy tắc khớp, grace, setting tắt, miễn theo `WORKFLOW_ENFORCED_SINCE`, `OVERRIDDEN` được tính là đạt.
- `trouble-case.service.spec.ts`: mở, tự resolve, override (403/422/409/reason), tiêu thụ, `syncTroubleGate`.
- `workflow-stage.spec.ts`: thứ tự ưu tiên ở mục 12.

### 15.2 Cập nhật spec hiện có

- gate-in
- gate-pass (service và readiness)
- gate-out (EIR GATE_OUT, appointment `COMPLETED`)
- repair (draft estimate, WI)
- truck-appointment (direction, `releaseOrderId`)
- work-instruction
- release-order (`RELEASE_ORDER_IN_USE`)
- setting (kiểu boolean/datetime)

### 15.3 E2E

- **`test/core-lifecycle.e2e-spec.ts`:** chạy hết luồng mới. Hẹn IN → gate-in hỏng → báo giá → WO → RO → hẹn OUT → gate pass → gate-out, rồi kiểm tra EIR, WI, RO `FULFILLED` và appointment `COMPLETED`.
- **`test/contpark-workflow.e2e-spec.ts`** (mới): các đường lỗi.
  - Thiếu hẹn → 409 → case OPEN.
  - Override bởi OPERATOR → 403. Override bởi MANAGER → thử lại thành công → case `RESOLVED`.
  - Hold → không overridable.
  - EXPORT không cần RO.
  - Visit tạo trước `WORKFLOW_ENFORCED_SINCE` → được miễn.

### 15.4 Seed

- Thêm appointment IN/OUT mẫu và một RO `AUTHORIZED` cho container demo, cạnh `seedVietnameseContainers`.
- Permission `trouble_gate.override` gán cho MANAGER/ADMIN.

---

## 16. Thứ tự triển khai

1. Schema + migration + settings có kiểu
2. `CheckpointService` + `TroubleCaseService`
3. Gắn vào gate-in, gate-pass (và readiness), gate-out (cùng EIR GATE_OUT)
4. Tự động hoá WI và draft estimate
5. Endpoint, stage, work queue, `RELEASE_ORDER_IN_USE`
6. Web: điều hướng theo module
7. Web: UI workflow (chip, KPI, Chốt chặn, override, banner, appointment, settings)
8. Mobile
9. Seed + e2e

---

## 17. Ràng buộc môi trường (theo addendum X-1)

- Main checkout có nhiều thay đổi chưa commit. **Không** chạy `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore`; không tạo worktree. File này để untracked.
- Không chạy `pnpm install`.
- Không `prisma migrate reset` hay force-reset. Chỉ dùng `migrate dev --create-only` → review → `migrate deploy`.
- DB thật là MySQL cổng 3309 lấy từ `.env` gốc. Không in secrets trong `.env`.
- Code triển khai phải nằm trên main checkout (nhánh `feat/logistics-interface-refresh`), vì worktree này đang ở commit cũ `e65c911`. Cần quyết định cách làm việc trên main trước khi bắt đầu viết plan.
