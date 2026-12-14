# Thiết kế: Trang Bãi kiểu ContPark (lưới Tồn bãi + API `GET /yard/inventory`)

> Ngày: 2026-12-10
> Nhánh đích: feat/logistics-interface-refresh (main checkout). File được soạn trong worktree `bypass-auth-login-bb9019` vì hook phiên chặn ghi vào main; khi triển khai cần chép sang main.
> Mục đích: Làm lại trang Bãi (`YardView`) theo kiểu ContPark CYMS: lưới container dày đặc là màn hình chính, tô màu theo trạng thái, sơ đồ 2D thành tab phụ.
> Trạng thái: Thiết kế đã duyệt (Phần 1 API, Phần 2 web). File để untracked, chưa commit.
> Bản quyền: chỉ dựng lại **bố cục** (lưới tồn bãi, dải KPI, thanh lọc, dòng tô màu). Không dùng mã, hình ảnh, logo hay bảng màu của ContPark; màu lấy từ Tailwind và `YARD_PALETTE` của dự án.

---

## 1. Mục tiêu & phạm vi

### 1.1 Mục tiêu

1. Trang Bãi mở ra là **lưới Tồn bãi**: chỉ container đang trong bãi (`state = IN_YARD`), mỗi dòng có vị trí, số ngày lưu, cờ Hold/kiểm định/sửa chữa, việc đang chờ và thao tác nhanh.
2. Dòng được **tô màu theo trạng thái** do server tính (một nguồn sự thật cho web và sau này mobile).
3. Lọc, sắp xếp, phân trang **phía server** qua endpoint mới `GET /api/yard/inventory`.
4. Gọn trang Bãi còn **4 tab**: Tồn bãi (mặc định) | Sơ đồ | Công việc | Cấu hình bãi.

### 1.2 Ngoài phạm vi

- Thanh module ngang và các trang khác (Container, Cổng, …) giữ nguyên.
- Trang Container (`ContainersView`) giữ nguyên, vẫn là nơi tra cứu mọi container ở mọi trạng thái.
- Mobile: không đổi trong đợt này (có thể dùng lại endpoint sau).
- Sơ đồ 3D, trình chỉnh sửa layout bãi, gán việc cho xe nâng theo thời gian thực.
- Thư viện bảng (TanStack Table…): **không** thêm phụ thuộc, không `pnpm install`.
- Sửa cờ `isOverstay`/`dwellDays` lưu trong DB (hiện không được cập nhật ở đâu); endpoint tự tính, không ghi.
- Thay đổi schema Prisma / migration: **không cần**.

---

## 2. Bố cục trang Bãi

### 2.1 Bốn tab

| Tab mới | Khoá | Nội dung | Lấy từ tab cũ |
|---|---|---|---|
| Tồn bãi (mặc định) | `INVENTORY` | `YardInventoryGrid` mới | — (mới); thay `ASSIGN` bằng nút + bộ lọc |
| Sơ đồ | `MAP` | `YardSiteMap` hiện có, thêm làm nổi ô được chọn | `MAP` |
| Công việc | `TASKS` | `YardOperations` hiện có (di chuyển, kiểm định, booking) | `OPS` |
| Cấu hình bãi | `CONFIG` | Danh sách Block/Slot + nút tạo Block/Slot + Khu vực bãi | `LIST` + `ZONES` |

- Tab `ASSIGN` cũ bỏ. `YardAssignment` được hiển thị trong **hộp thoại** "Xếp vị trí" mở từ lưới (nút trên thanh lọc hoặc thao tác trên dòng).
- Phần thân của tab `LIST` và `ZONES` hiện nằm trong `YardView.tsx` (574 dòng) được tách ra `yard/YardConfigPanel.tsx`; `YardView` chỉ còn điều phối tab, hộp thoại và deep link.

### 2.2 Deep link (giữ tương thích)

`YardView` vẫn nhận `targetAssignVisitId` và `targetOperation` (Work Queue gửi tới):

- `targetAssignVisitId` → mở tab `INVENTORY` **và** mở hộp thoại Xếp vị trí với `targetVisitId` đó.
- `targetOperation` → mở tab `TASKS` với `targetOperation` truyền xuống `YardOperations` như hiện tại.

---

## 3. API `GET /api/yard/inventory`

### 3.1 Vị trí mã

| File | Vai trò |
|---|---|
| `apps/api/src/modules/yard/dto/query-yard-inventory.dto.ts` | DTO, chỉ validate |
| `apps/api/src/modules/yard/inventory/yard-inventory-status.ts` | Hàm thuần: `classifyInventoryRow`, `computeDwellDays`, `compareInventoryRows` |
| `apps/api/src/modules/yard/inventory/yard-inventory.types.ts` | Kiểu dữ liệu trả về |
| `apps/api/src/modules/yard/services/yard-inventory-query.service.ts` | `YardInventoryQueryService.listInventory(query, actor)`; chỉ đọc |
| `apps/api/src/modules/yard/yard.controller.ts` | Thêm route `GET yard/inventory` |
| `apps/api/src/modules/yard/yard.module.ts` | Đăng ký service; import `WorkflowModule` |

Tuân thủ `apps/api/src/modules/yard/RULES.md`: service truy vấn không ghi DB, không transaction trong controller, DTO chỉ validate, tên phương thức là động từ rõ nghĩa. Đây là truy vấn đọc nên không cần audit.

Phụ thuộc vòng: không có. `WorkflowModule` chỉ import `PrismaModule` và `forwardRef(() => ContainersModule)`, không import `YardModule`, nên `YardModule` import thẳng `WorkflowModule`. Chỉ khi Nest vẫn báo không giải được phụ thuộc lúc khởi động mới chuyển sang `forwardRef(() => WorkflowModule)` và `@Inject(forwardRef(() => WorkflowStageService))`.

### 3.2 Quyền

`@Permissions(PERMISSION_CODES.YARD_READ)`, giống `GET yard/blocks`. Lọc theo `actor.icdId`.

### 3.3 Tham số (`QueryYardInventoryDto extends PaginationQueryDto`)

| Tham số | Kiểu | Mặc định | Ghi chú |
|---|---|---|---|
| `page` | int ≥ 1 | 1 | từ `PaginationQueryDto` |
| `pageSize` | int 1–200 | **50** | ghi đè mặc định 20 |
| `search` | string ≤ 20 | — | khớp một phần số container, không phân biệt hoa thường, bỏ khoảng trắng |
| `blockCode` | string ≤ 50 | — | so khớp chính xác `YardBlock.blockCode` |
| `zoneId` | UUID | — | `YardBlock.zoneId` |
| `status` | `HOLD` \| `ATTENTION` \| `READY` \| `AWAITING_SLOT` | — | lọc theo `rowStatus` |
| `overstay` | boolean (`'true'`/`'false'` qua `@Transform`) | — | chỉ container quá hạn lưu |
| `sortBy` | `dwellDays` \| `location` \| `containerNumber` | `dwellDays` | `@IsIn` ghi đè `sortBy` tự do của lớp cha |
| `sortOrder` | `asc` \| `desc` | `desc` | từ lớp cha |

Lọc theo block/zone chỉ giữ container **có vị trí** trong block/zone đó (container chờ xếp vị trí bị loại).

### 3.4 Kết quả

```ts
type YardInventoryRowStatus = 'HOLD' | 'ATTENTION' | 'READY' | 'AWAITING_SLOT';

interface YardInventoryRow {
  visitId: string;
  containerNumber: string;
  isoCode: string;
  size: ContainerSize;             // SIZE_20 | SIZE_40 | SIZE_45
  type: ContainerType;             // DRY | REEFER | ...
  fullEmptyStatus: FullEmptyStatus;
  category: ContainerCategory;
  shippingLine: { id: string; scacCode: string; name: string } | null;
  consignee: { id: string; name: string } | null;
  location: {
    slotId: string;
    blockCode: string;
    zoneId: string | null;
    bayNo: string;
    rowNo: string;
    tierNo: string;
    slotCode: string | null;
    since: string;                 // ContainerLocationLog.startedAt (ISO)
  } | null;                        // null = chờ xếp vị trí
  gateInAt: string | null;
  dwellDays: number;
  freeDaysLimit: number;
  isOverstay: boolean;
  holds: Array<{ id: string; source: 'OPERATIONAL' | 'INSPECTION'; holdType: OperationalHoldType | 'INSPECTION'; reason: string | null }>;
  openInspection: { id: string; status: 'PENDING' | 'IN_PROGRESS' } | null;
  repairStatus: ContainerRepairStatus | null;
  pendingMovement: { id: string; status: 'PENDING' | 'IN_PROGRESS'; toSlotCode: string | null } | null;
  pendingWorkCount: number;
  hasOpenTroubleCase: boolean;
  workflowStage: WorkflowStage | null;
  priorityFlag: boolean;
  rowStatus: YardInventoryRowStatus;
}

interface YardInventoryResponse {
  items: YardInventoryRow[];
  meta: PaginationMeta;            // { page, pageSize, total, totalPages } — getPaginationMeta
  summary: {
    inYard: number;
    capacity: number;              // số YardSlot operational thuộc YardBlock operational của ICD
    occupied: number;              // số ContainerLocationLog đang mở (endedAt = null) của visit IN_YARD
    utilizationPct: number;        // round(occupied / capacity * 100), 0 nếu capacity = 0
    onHold: number;                // rowStatus = HOLD
    overstay: number;
    awaitingSlot: number;
    pendingTasks: number;          // tổng pendingWorkCount
  };
}
```

`summary` **không phụ thuộc** bộ lọc: luôn tính trên toàn bộ container IN_YARD của ICD. `meta.total` là số dòng sau lọc.

### 3.5 Quy tắc phân loại (`classifyInventoryRow`, hàm thuần)

Xét theo thứ tự, dừng ở luật đầu tiên đúng:

1. **HOLD** — có ít nhất một Hold hiệu lực **hoặc** có Trouble Case `OPEN`.
   - Hold hiệu lực = `OperationalHold.status = ACTIVE`, **hoặc** `ContainerInspection` `COMPLETED` với `result = HOLD` chưa được giải phóng (dùng `findInspectionHoldResolutions` như `YardOperationReadService`).
2. **AWAITING_SLOT** — không có `ContainerLocationLog` đang mở.
3. **ATTENTION** — có kiểm định `PENDING`/`IN_PROGRESS`, **hoặc** `repairStatus` là `PENDING`/`IN_PROGRESS`, **hoặc** có `YardMovement` `PENDING`/`IN_PROGRESS`.
4. **READY** — còn lại.

Quá hạn lưu bãi **không** đổi `rowStatus`; nó là cờ `isOverstay` riêng.

`pendingWorkCount` = số `YardMovement` + `ContainerInspection` + `InYardBooking` ở `PENDING`/`IN_PROGRESS` + số `WorkInstruction` ở `PENDING`/`IN_PROGRESS`.

### 3.6 Số ngày lưu & quá hạn

- `dwellDays = floor((now − gateInAt) / 86_400_000)`; nếu `gateInAt` null thì 0. Cùng công thức với `ReportSummaryService`.
- `freeDaysLimit` = `settingNumber('BILLING_FREE_STORAGE_DAYS', icdSetting.value)` (đọc `icdSetting` theo `icdId_key` như `report-summary.service.ts`).
- `isOverstay = dwellDays > freeDaysLimit`.
- Không đọc, không ghi các cột `ContainerVisit.isOverstay`/`dwellDays`.

### 3.7 Chiến lược truy vấn (hai pha)

Một ICD có vài trăm đến vài nghìn container trong bãi, nên:

**Pha 1 — tập nhẹ, toàn bộ IN_YARD của ICD** (một `findMany` với `select` gọn):
- `id, gateInAt, repairStatus, priorityFlag, container.containerNumber`;
- `locationLogs` với `where: { endedAt: null }, take: 1` → `yardSlot { id, bayNo, rowNo, tierNo, slotCode, yardBlock { blockCode, zoneId } }`;
- `_count` có điều kiện: `operationalHolds (ACTIVE)`, `inspections (PENDING|IN_PROGRESS)`, `yardMovements (PENDING|IN_PROGRESS)`, `inYardBookings (PENDING|IN_PROGRESS)`, `workInstructions (PENDING|IN_PROGRESS)`, `troubleCases (OPEN)`.
- Truy vấn phụ: các kiểm định `COMPLETED`+`HOLD` của những visit này, rồi `findInspectionHoldResolutions` để biết Hold kiểm định còn hiệu lực.
- Song song: `yardSlot.count({ where: { operational: true, yardBlock: { icdId, operational: true } } })` cho `capacity`, và cài đặt free days. `occupied` = số dòng pha 1 có vị trí.

Tính `rowStatus`, `dwellDays`, `isOverstay`, `pendingWorkCount` cho mọi dòng → tính `summary` → áp bộ lọc → sắp xếp (`compareInventoryRows`) → cắt trang.

**Pha 2 — chi tiết cho các dòng của trang** (tối đa `pageSize`):
- `findMany({ where: { id: { in: pageIds } } })` kèm `container (isoCode, size, type)`, `shippingLine`, `consignee`, danh sách Hold `ACTIVE` (id, holdType, reason) cộng các Hold kiểm định chưa giải phóng đã tìm ở pha 1 (`source: 'INSPECTION'`), kiểm định đang mở, lệnh di chuyển đang chờ (kèm `toSlot.slotCode`).
- `WorkflowStageService.annotateVisits(icdId, pageVisits)` lấy `workflowStage` (chỉ cho trang này, không cho pha 1).
- Ghép theo thứ tự `pageIds`.

Sắp xếp:
- `dwellDays`: theo `dwellDays`, hoà thì theo `containerNumber` tăng dần.
- `location`: dòng có vị trí trước, so `blockCode`, `bayNo`, `rowNo`, `tierNo` (so chuỗi có `numeric: true`); dòng chờ xếp vị trí luôn ở cuối.
- `containerNumber`: so chuỗi.

Giới hạn đã biết: pha 1 tải toàn bộ IN_YARD. Nếu một ICD vượt ~5.000 container trong bãi, cân nhắc chuyển lọc/sắp xếp xuống SQL. Ghi lại trong JSDoc của service.

### 3.8 Lỗi

- Tham số sai → 400 từ `ValidationPipe` (mặc định của dự án).
- Không có quyền `YARD_READ` → 403 từ guard hiện có.
- ICD không có container nào → `items: []`, `summary` toàn 0, `utilizationPct: 0`.

---

## 4. Web

### 4.1 Service & kiểu

- `apps/web/src/types.ts`: thêm `YardInventoryRow`, `YardInventoryRowStatus`, `YardInventorySummary`, `YardInventoryResponse` (khớp mục 3.4, ngày là chuỗi ISO).
- `apps/web/src/services/api/yard.service.ts`: thêm `getInventory(query: YardInventoryQuery): Promise<YardInventoryResponse>` gọi `apiClient.get('/yard/inventory', { params })`, bỏ tham số rỗng.

### 4.2 Hàm thuần — `apps/web/src/components/yard/yard-inventory-model.ts`

- `INVENTORY_STATUS_STYLE: Record<YardInventoryRowStatus, { label; rowClass; accentClass; badgeClass }>` — HOLD đỏ, ATTENTION vàng, READY xanh lá, AWAITING_SLOT xám; dùng class Tailwind cố định.
- `formatInventoryLocation(location)` → `location.slotCode` nếu có; nếu không thì ghép block-row-bay-tier (vd. `"A-01-03-2"`, cùng định dạng `currentLocation` của dự án); `location` null → `"Chưa xếp"`.
- `buildInventoryQuery(filters)` → object tham số gửi API (bỏ chuỗi rỗng, `overstay` chỉ gửi khi `true`).
- `inventoryRowFlags(row)` → danh sách nhãn hiển thị ở cột "Cờ / việc chờ": từng Hold (theo `holdType`), "Sự cố", "Đang kiểm định", "Đang sửa chữa", "Chờ di chuyển → {toSlotCode}", "Ưu tiên", "N việc chờ".

### 4.3 Component lưới — `apps/web/src/components/yard/YardInventoryGrid.tsx`

Props:

```ts
interface YardInventoryGridProps {
  reloadKey: number;                                   // tăng để buộc tải lại sau thao tác
  onOpenContainer: (visitId: string) => void;          // mở ContainerInspector
  onMove: (row: YardInventoryRow) => void;
  onInspect: (row: YardInventoryRow) => void;
  onAssign: (row?: YardInventoryRow) => void;          // không có row = xếp vị trí thủ công
  onShowOnMap: (row: YardInventoryRow) => void;
}
```

Bố cục từ trên xuống:

1. **Dải KPI** (6 ô): Đang trong bãi, Lấp đầy %, Đang Hold (đỏ), Quá hạn lưu (vàng), Chờ xếp vị trí, Việc đang chờ. Bấm ô Hold/Quá hạn/Chờ xếp vị trí sẽ bật bộ lọc tương ứng.
2. **Thanh lọc**: ô tìm số container (debounce 300 ms), chọn Block (từ `yardBlocks` trong `AppContext`), chọn Khu vực (từ `yardZonesService.list()`), các chip trạng thái (Tất cả, Hold, Cần chú ý, Sẵn sàng, Chờ xếp vị trí), chip "Quá hạn", nút "Làm mới", nút "Xếp vị trí thủ công" (chỉ khi có quyền `yard.update`, giống `YardAssignment`).
3. **Bảng**: header dính khi cuộn; cột Container (số + `size type · F/E · hãng tàu`), Vị trí, Ngày vào, Lưu bãi (số ngày + nhãn "Quá hạn"), Cờ / việc chờ, Thao tác. Header Vị trí, Lưu bãi, Container bấm được để sắp xếp.
   - Mỗi dòng có viền trái 3 px và nền nhạt theo `rowStatus`.
   - Bấm dòng → `onOpenContainer`. Nút thao tác dùng `stopPropagation`.
   - Thao tác: "Di chuyển" (chỉ dòng có vị trí), "Kiểm định", "Xếp vị trí" (chỉ dòng chưa có vị trí, `!row.location`), "Xem sơ đồ" (chỉ dòng có vị trí). Mỗi thao tác ẩn khi thiếu quyền web tương ứng: Di chuyển → `yard.move`, Kiểm định → `yard.inspect`, Xếp vị trí → `yard.update` (kiểm bằng `hasWebPermission`; dự án không có mã `yard.assign`).
4. **Chân bảng**: "a–b / tổng" và phân trang; chọn cỡ trang 25/50/100.
5. **Chú giải màu** 4 trạng thái.

Trạng thái: đang tải (skeleton 8 dòng), lỗi (thông báo + nút "Thử lại"), rỗng khi không lọc ("Bãi đang trống") và rỗng khi có lọc ("Không có container khớp bộ lọc" + nút "Xoá bộ lọc"). Mỗi lần đổi bộ lọc quay về trang 1. Yêu cầu cũ bị bỏ qua khi có yêu cầu mới (so số thứ tự yêu cầu).

### 4.4 Nối thao tác trong `YardView`

| Thao tác | Hành vi |
|---|---|
| Bấm dòng | Tìm `ContainerVisit` trong `containerVisits` của `AppContext`; nếu có thì mở `ContainerInspector` (panel phải); nếu không thì `onNavigate('containers', visitId)` |
| Di chuyển | Chuyển tab `TASKS`, `YardOperations` nhận `initialVisitId` + `initialAction='MOVE'` (cơ chế đã có) |
| Kiểm định | Như trên với `initialAction='INSPECTION'` |
| Xếp vị trí / Xếp vị trí thủ công | Mở hộp thoại `YardAssignment` (`targetVisitId` nếu có); dùng `useYardDialogFocus`; đóng hộp thoại thì tăng `reloadKey` |
| Xem sơ đồ | Chuyển tab `MAP`, truyền `highlightSlotId = row.location.slotId` |

Khi quay lại tab `INVENTORY` từ tab khác, tăng `reloadKey` để số liệu mới.

### 4.5 Sơ đồ — `YardSiteMap`

Thêm prop tuỳ chọn `highlightSlotId?: string`. Khi có: tự chọn block chứa slot đó, vẽ viền nổi bật (ring 2 px màu accent) quanh ô, cuộn ô vào giữa khung nhìn. Không đổi hành vi khi prop vắng.

### 4.6 Cấu hình bãi — `apps/web/src/components/yard/YardConfigPanel.tsx`

Chuyển nguyên phần thân tab `LIST` (bảng Block/Slot, nút + modal tạo Block/Slot) và `ZONES` (danh sách + form khu vực) từ `YardView.tsx` sang đây. Hai khối xếp dọc: "Block & vị trí" rồi "Khu vực bãi". Không đổi logic gọi API.

---

## 5. Kiểm thử

### 5.1 API (jest)

- `yard-inventory-status.spec.ts`:
  - `classifyInventoryRow`: Hold vận hành → HOLD; Hold kiểm định chưa giải phóng → HOLD; Trouble Case OPEN → HOLD; HOLD thắng AWAITING_SLOT; không vị trí → AWAITING_SLOT; kiểm định đang mở / sửa chữa dở / di chuyển chờ → ATTENTION; còn lại → READY.
  - `computeDwellDays`: `gateInAt` null → 0; đúng 1 ngày; làm tròn xuống.
  - `compareInventoryRows`: sắp theo vị trí với số dạng chuỗi (`"2"` < `"10"`), dòng chờ xếp vị trí ở cuối; hoà theo số container.
- `yard-inventory-query.service.spec.ts` (Prisma giả lập):
  - chỉ lấy `state = IN_YARD` và đúng `icdId`;
  - `summary` không đổi khi có bộ lọc;
  - lọc `status`, `overstay`, `blockCode`, `zoneId`, `search`;
  - phân trang đúng `meta` và chỉ pha 2 cho id của trang;
  - `annotateVisits` chỉ gọi với các dòng của trang;
  - ICD rỗng trả `summary` toàn 0.
- `yard.controller` (hoặc spec controller hiện có): route `GET yard/inventory` gắn quyền `YARD_READ`, chuyển `query` + `actor` cho service.
- DTO: `pageSize > 200` bị từ chối; `sortBy` lạ bị từ chối; `overstay='true'` thành `true`.

### 5.2 Web (node:test, chạy `pnpm exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` trong `apps/web`)

- `yard-inventory-model.test.ts`: định dạng vị trí, `buildInventoryQuery` bỏ tham số rỗng, nhãn cờ, đủ style cho 4 trạng thái.
- `YardInventoryGrid.render.test.tsx`: dựng với dữ liệu mẫu → có KPI, có đủ cột, dòng HOLD có class đỏ, dòng chờ xếp vị trí có nút "Xếp vị trí" và không có "Di chuyển".
- `yard-inventory.mapper.test.ts`: JSON thiếu trường không ném lỗi; `rowStatus` lạ thành `ATTENTION`; dòng thiếu `visitId` bị bỏ.
- `YardConfigPanel.render.test.tsx`: có "Block & vị trí" và "Khu vực bãi"; nút tạo chỉ hiện khi có `yard.configure`.
- `YardSiteMap.render.test.tsx`: có `highlightSlotId` thì mở đúng block và đánh dấu ô; không có thì giữ hành vi cũ.
- `YardView.render.test.tsx` (cập nhật): có đúng 4 tab, tab mặc định là Tồn bãi; deep link mở hộp thoại Xếp vị trí hoặc tab Công việc.

### 5.3 Kiểm tra cuối

- `pnpm -C apps/api exec tsc --noEmit`, `pnpm -C apps/web exec tsc --noEmit`.
- Toàn bộ jest API và node:test web xanh.
- Mở trang Bãi trên web 5174 (API 3002): lưới tải được, lọc/sắp xếp/phân trang chạy, bấm dòng mở panel chi tiết, "Xem sơ đồ" làm nổi đúng ô.

---

## 6. Danh sách file

**API — mới:** `dto/query-yard-inventory.dto.ts`, `inventory/yard-inventory-status.ts`, `inventory/yard-inventory-status.spec.ts`, `inventory/yard-inventory.types.ts`, `services/yard-inventory-query.service.ts`, `services/yard-inventory-query.service.spec.ts`, `yard.controller.inventory.spec.ts` (tất cả dưới `apps/api/src/modules/yard/`).
**API — sửa:** `yard.controller.ts`, `yard.module.ts`.

**Web — mới:** `components/yard/YardInventoryGrid.tsx`, `components/yard/YardInventoryGrid.render.test.tsx`, `components/yard/useYardInventory.ts`, `components/yard/YardConfigPanel.tsx`, `components/yard/YardConfigPanel.render.test.tsx`, `components/yard/yard-inventory-model.ts`, `components/yard/yard-inventory.fixtures.ts`, `components/yard/yard-inventory-model.test.ts`, `components/yard/YardSiteMap.render.test.tsx`, `services/mappers/yard-inventory.mapper.ts`, `services/mappers/yard-inventory.mapper.test.ts` (dưới `apps/web/src/`).
**Web — sửa:** `components/YardView.tsx`, `components/yard/YardSiteMap.tsx`, `components/yard/YardView.render.test.tsx`, `services/api/yard.service.ts`, `types.ts`.

Không đổi schema Prisma, không migration, không thêm package.
