# Thiết kế: Module Cổng dạng bảng dày kiểu ContPark

> Ngày: 2026-12-12
> Nhánh đích: main checkout (`D:\Project\Đồ Án 4 +Mobile\icd-management`). Spec soạn trong worktree `bypass-auth-login-bb9019`; mỗi đợt xuất patch rồi áp vào main khi người dùng đồng ý.
> Trạng thái: thiết kế đã duyệt 5 phần. Phần 1 là khung chung và điều hướng, Phần 2 là Chuyến xe, Phần 3 là Lịch hẹn và Xuất cổng, Phần 4 là EIR và Cổng sự cố, Phần 5 là lỗi, kiểm thử, demo và chia đợt. File để untracked, không commit.
> Bản quyền: chỉ dựng lại **bố cục và luồng thao tác** suy ra từ ảnh công khai của ContPark. Đó là bảng dày, dòng lọc dưới tiêu đề, tab trạng thái có số đếm, nút thao tác cuối dòng, dòng tô màu theo trạng thái, và gate-in là bước xác nhận nhanh cho xe đã hẹn. Không dùng mã, hình ảnh, logo hay bảng màu của ContPark. Màu lấy từ Tailwind đang dùng trong app.
> Spec liên quan: `2026-12-09-contpark-workflow-design.md` (luồng hẹn giờ, Trouble Gate, duyệt vượt).

---

## 1. Mục tiêu & phạm vi

### 1.1 Mục tiêu

1. Năm tab của module Cổng dùng **chung một khung bảng**. Khung gồm tab trạng thái có số đếm, bảng dày có dòng lọc dưới tiêu đề, sắp xếp theo cột, màu dòng theo trạng thái, cột thao tác bên phải, phân trang thật và xuất CSV.
2. Lọc, phân trang và đếm theo trạng thái làm **ở server**. Web không tải toàn bộ danh sách về để lọc.
3. Gộp **Nhập cổng** vào **Chuyến xe**. Gate-in là thao tác trên dòng xe đã đến, mở trong drawer.
4. Không đổi schema Prisma, không migration, không seed lại.

### 1.2 Ngoài phạm vi

- App mobile. Các endpoint chỉ được **thêm** tham số; response cũ vẫn giữ `data` và `meta`, nên mobile không bị ảnh hưởng.
- Trang Bãi và lưới `YardInventoryGrid` giữ nguyên. Không tách các helper riêng của nó ra dùng chung.
- Phân quyền theo chủ hàng/đại lý. Guard hiện tại vẫn chặn tài khoản ngoài như cũ.
- Lưu bộ lọc (`SavedFilterBar`) cho các bảng mới.
- In hàng loạt, xuất Excel, và gửi EIR qua email.
- Điều phối làn cổng hàng loạt. Nút giả hiện có sẽ bị bỏ (§7.2).

### 1.3 Chia đợt

| Đợt | Nội dung | Patch |
|---|---|---|
| 1 | Khung bảng chung (§3); API + giao diện **Chuyến xe** gộp gate-in (§4); alias `gate-in`; CSV | `docs/superpowers/patches/2026-12-12-gate-phase-1.patch` |
| 2 | **Lịch hẹn cổng** (§5); **Xuất cổng** gồm `GET /gate-passes` mới (§6) | `...-gate-phase-2.patch` |
| 3 | **Biên bản EIR** (§7.1); **Cổng sự cố** (§7.2) | `...-gate-phase-3.patch` |

Mỗi đợt có plan riêng, kiểm thử riêng, patch riêng và buổi demo riêng (§9).

---

## 2. Điều hướng

### 2.1 Thanh tab của module Cổng

Thứ tự hiển thị: **Lịch hẹn cổng · Chuyến xe ra/vào · Biên bản EIR · Cổng sự cố · Xuất cổng**.

- File: `apps/web/src/navigation-modules.ts`.
- `MODULES` của nhóm gate vẫn chứa `gate-in` để route còn sống. `gate-in` được thêm vào `HIDDEN_TABS` (cùng chỗ với `admin`), nên không hiện trên thanh tab.
- `TAB_LABELS` giữ nguyên nhãn.

### 2.2 Alias `/app/gate-in`

- `/app/gate-in?visitId=<containerVisitId>` render `TruckVisitsView` với prop `gateInVisitId`:
  - Bảng dùng `view: 'gate-in'` (khoá URL và sessionStorage riêng). App giữ mọi view đã mở ở trạng thái mounted, và `ViewQueryContext.view` chỉ trùng với tab đang mở, nên bảng phải mang đúng tên route alias thì mới đọc/ghi được URL.
  - Tab trạng thái = trạng thái của chuyến xe đầu tiên trong `eligibleTruckVisits` của context (`ARRIVED` hoặc `IN_PROGRESS`; không có chuyến nào thì `ARRIVED`).
  - Bộ lọc `containerNumber` = số container của visit đó (lấy từ `GET /containers/:visitId/gate-in-context`). Tab và bộ lọc được đặt trong **một** lần ghi URL (`patchState`).
  - Drawer gate-in tự mở khi dòng của chuyến xe đó xuất hiện trong kết quả bảng (API context đã chỉ trả chuyến ARRIVED/IN_PROGRESS). Mỗi `visitId` chỉ tự mở một lần.
- Không tìm thấy chuyến xe phù hợp: bảng vẫn hiện tab Đã đến, kèm thông báo "Container chưa gắn với chuyến xe đã đến cổng."
- Quyền vào route vẫn là `gate_in.create` (`services/permissions.ts`). Thao tác gate-in trong bảng Chuyến xe cũng đòi `gate_in.create`.
- Work-queue GATE_IN (`navigation.ts:87`) vẫn điều hướng tới `gate-in`, không cần sửa.
- `GateInView.tsx` không còn được route nào dùng thì **xoá**. Phần form được viết lại trong `GateInDrawer` (§4.4).

### 2.3 Sửa route EIR

`App.tsx` đang truyền `activeContextId` (một UUID) vào `targetContainerNumber`. Đợt 3 đổi `EirView` sang đọc `?containerNumber=` qua `useTableQuery`. Mọi link tới EIR (Chuyến xe, Xuất cổng, thanh tra container) truyền số container chứ không truyền visitId.

---

## 3. Khung bảng chung (đợt 1)

Thư mục mới: `apps/web/src/components/data-table/`. Mỗi file làm một việc.

| File | Trách nhiệm |
|---|---|
| `table-query.ts` | Hàm thuần: định nghĩa `TableConfig`, `parseTableQuery`, `serializeTableQuery`, `toApiParams`. Không import React. |
| `useTableQuery.ts` | Hook nối `table-query.ts` với URL (`ViewQueryContext`) và với hàm tải trang. |
| `StatusTabs.tsx` | Tab trạng thái có số đếm. |
| `DenseTable.tsx` | Bảng: tiêu đề dính, dòng lọc, sort, màu dòng, cột thao tác, trạng thái tải/lỗi/rỗng. |
| `TablePager.tsx` | Chọn 20/50/100 dòng mỗi trang, chuyển trang, hiện tổng. |
| `RowDrawer.tsx` | Panel bên phải, dùng `ModalOverlay` để khoá nền và đóng bằng Esc. |
| `ConfirmDialog.tsx` | Hộp xác nhận, có thể kèm ô bắt buộc nhập lý do. Thay `window.confirm` và `window.prompt`. |
| `TableNotice.tsx` | Dải thông báo thành công/lỗi trên đầu bảng, tự ẩn sau 6 giây, có thể chứa link. App chưa có toast nên dùng dải này. |
| `csv.ts` | Hàm thuần `toCsv(columns, rows)` và `exportAllPages(fetchPage, max)`. |
| `row-tone.ts` | Bảng tra trạng thái → lớp Tailwind cho nền dòng. |

### 3.1 `TableConfig`

```ts
export interface TableConfig {
  view: string;                       // trùng tên tab app, vd 'truck-visits'
  statuses: readonly string[];        // giá trị hợp lệ của tab trạng thái
  defaultStatus: string;              // tab mở mặc định; '' = Tất cả
  filterKeys: readonly string[];      // khoá lọc hợp lệ, cũng là tên tham số API
  sortKeys: readonly string[];        // phải trùng whitelist sortBy của API
  defaultSort: { sortBy: string; sortOrder: 'asc' | 'desc' };
  statusParam?: string;               // tên tham số API cho tab, mặc định 'status' (EIR dùng 'eirType')
}

export interface TableQueryState {
  status: string;
  filters: Record<string, string>;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  page: number;
  pageSize: 20 | 50 | 100;
}
```

### 3.2 Luật đọc/ghi URL (`table-query.ts`)

- Tham số URL dùng đúng tên khoá: `status`, `page`, `pageSize`, `sortBy`, `sortOrder` và từng khoá lọc.
- Ghi URL chỉ ghi giá trị **khác mặc định**. Bảng ở trạng thái mặc định thì URL sạch.
- Giá trị không hợp lệ quay về mặc định, không báo lỗi:
  - `status` không nằm trong `statuses`,
  - `page` < 1 hoặc không phải số nguyên,
  - `pageSize` khác 20/50/100,
  - `sortBy` không có trong `sortKeys`,
  - khoá lọc lạ,
  - giá trị lọc dài quá 50 ký tự hoặc có ký tự điều khiển.
- Đổi tab, đổi bộ lọc hoặc đổi sort đều đưa `page` về 1.
- `toApiParams` trả `{ [statusParam]: status, ...filters (bỏ rỗng, đã trim), sortBy, sortOrder, page, pageSize }`.
- Tham số URL không thuộc bảng (như `visitId` của alias gate-in) được giữ nguyên khi ghi.

### 3.3 `useTableQuery`

```ts
function useTableQuery<Row>(
  config: TableConfig,
  fetchPage: (params: Record<string, string | number>) => Promise<TablePage<Row>>,
): {
  state: TableQueryState;
  setStatus(s: string): void;
  setFilter(key: string, value: string): void;   // áp ngay; ô text của DenseTable tự debounce 300ms trước khi gọi
  patchState(patch: Partial<TableQueryState>): void; // đổi nhiều khoá trong một lần ghi URL; page về 1 nếu patch không có page
  setSort(key: string): void;                    // cùng cột thì đảo chiều, khác cột thì 'asc'
  setPage(p: number): void;
  setPageSize(n: 20 | 50 | 100): void;
  rows: Row[];
  meta: TableMeta | null;
  loading: boolean;
  error: TableError | null;
  reload(): void;
}

interface TablePage<Row> { data: Row[]; meta: TableMeta }
interface TableMeta { page: number; pageSize: number; total: number; totalPages: number; statusCounts: Record<string, number> }
type TableError = { kind: 'forbidden' } | { kind: 'failed'; message: string };
```

- Đọc và ghi URL qua `ViewQueryContext`, gom **mọi khoá trong một lần `replaceSearch`**. Không gọi `useViewQueryState` nhiều lần, vì các lần gọi sẽ ghi đè `search` của nhau.
- Lưu chuỗi query của bảng vào `sessionStorage` với khoá `icd:view:<userId>:<view>:table`. Khi URL không có tham số nào của bảng thì khôi phục từ đây. `clearViewState` đã xoá theo tiền tố này nên không cần sửa.
- Mỗi lần tải tăng một số thứ tự request. Response về mà số thứ tự không còn là mới nhất thì bỏ qua.
- Ánh xạ lỗi:
  - HTTP 403 thành `{kind:'forbidden'}`.
  - Lỗi khác thành `{kind:'failed', message}`, `message` lấy từ body server nếu có, không thì là "Không tải được dữ liệu."
- `reload()` tải lại với state hiện tại. Mọi thao tác ghi thành công trên dòng đều gọi hàm này.

### 3.4 `DenseTable`

```ts
interface Column<Row> {
  key: string;
  header: string;
  render(row: Row): React.ReactNode;
  csv?(row: Row): string;                         // không có thì cột không vào CSV
  sortKey?: string;                               // có thì tiêu đề bấm được, kèm aria-sort
  filter?: { type: 'text'; placeholder?: string; uppercase?: boolean }
         | { type: 'select'; options: { value: string; label: string }[] };
  width?: string;                                 // lớp Tailwind, vd 'w-32'
}

interface DenseTableProps<Row> {
  columns: Column<Row>[];
  rows: Row[];
  rowKey(row: Row): string;
  rowTone?(row: Row): string;                     // lớp nền từ row-tone.ts
  actions?(row: Row): React.ReactNode;            // render cột Thao tác bên phải
  query: ReturnType<typeof useTableQuery<Row>>;   // đọc filter/sort, gọi setter
  emptyText: string;
}
```

Quy định hiển thị:
- Chữ 13px, padding dòng `py-1.5`, tiêu đề `sticky top-0`.
- Dòng lọc nằm ngay dưới tiêu đề. Cột không có `filter` để trống ô.
- Các trạng thái của bảng:
  - **Tải lần đầu:** 8 dòng khung xám.
  - **Tải lại:** giữ các dòng cũ, làm mờ 50%.
  - **Lỗi `forbidden`:** hiện "Bạn không có quyền xem mục này."
  - **Lỗi `failed`:** hiện thông báo kèm nút **Thử lại**.
  - **Rỗng:** hiện `emptyText`. Nếu đang có bộ lọc thì thêm nút **Xoá bộ lọc**.
- Cột Thao tác dính bên phải (`sticky right-0`). Nút nhỏ dạng chữ; mỗi dòng có tối đa 3 nút, thao tác thứ 4 trở đi gom vào menu "⋯".

### 3.5 Màu dòng (`row-tone.ts`)

Một bảng tra cho mọi tab. Chỉ tô nền nhạt, chữ giữ màu mặc định.

| Nhóm | Lớp | Dùng cho |
|---|---|---|
| neutral | `bg-white` | SCHEDULED, BOOKED |
| waiting | `bg-amber-50` | ARRIVED, CONFIRMED |
| active | `bg-sky-50` | IN_PROGRESS, CHECKED_IN, ACTIVE (phiếu ra cổng) |
| done | `bg-emerald-50` | COMPLETED, USED |
| muted | `bg-slate-50 text-slate-500` | CANCELLED, EXPIRED |
| alert | `bg-rose-50` | EIR có hư hỏng, Trouble Gate còn case mở |

### 3.6 CSV (`csv.ts`)

- Nút **Xuất CSV** nằm trên đầu bảng, cùng hàng với nút tạo mới.
- `exportAllPages` gọi lại `fetchPage` với bộ lọc và sort hiện tại, `pageSize=200`, lần lượt từng trang, dừng khi đủ `total` hoặc chạm **2.000 dòng**.
- Nếu `total` > 2.000 thì dải thông báo báo: "Chỉ xuất 2.000 dòng đầu, hãy lọc hẹp hơn."
- Định dạng file:
  - UTF-8 có BOM, để Excel đọc đúng tiếng Việt.
  - Dấu phân cách là `,`. Ô chứa `,`, `"` hoặc xuống dòng thì bọc trong `"` và nhân đôi `"`.
  - Ô bắt đầu bằng `=`, `+`, `-` hoặc `@` được thêm `'` ở đầu để chặn chèn công thức.
- Tên file: `<view>-<yyyyMMdd-HHmm>.csv`.
- `ExportButton` với `path="/truck-visits/export"` (route không tồn tại) bị bỏ khỏi `TruckVisitsView`.

### 3.7 Quy ước API danh sách

Áp dụng cho mọi endpoint danh sách được sửa hoặc thêm trong spec này:

- Response: `{ data, meta: { page, pageSize, total, totalPages, statusCounts } }`. Ba trường đầu và `totalPages` lấy từ `getPaginationMeta`; `statusCounts` là trường thêm mới.
- `statusCounts` đếm theo **đúng bộ lọc hiện tại nhưng bỏ điều kiện trạng thái**. Ví dụ đang lọc biển số `51C` thì mỗi tab cho biết có bao nhiêu xe `51C` ở trạng thái đó.
  - Tính bằng `groupBy` trên cột trạng thái, cùng `where` đã bỏ điều kiện status, trong cùng `Promise.all` với `count` và `findMany`.
  - Trạng thái không có bản ghi vẫn có mặt với giá trị `0`.
  - Có thêm khoá `ALL` bằng tổng các trạng thái.
- Lọc chữ:
  - Dùng `contains` sau khi trim. MySQL dùng collation mặc định `utf8mb4_0900_ai_ci`, nên không phân biệt hoa thường.
  - DTO dùng `@MaxLength(50)`.
  - Chuỗi rỗng sau khi trim coi như không lọc.
- `sortBy`:
  - Khai báo bằng `@IsIn([...])` trên DTO của từng endpoint. Giá trị ngoài danh sách bị trả 400 theo luồng validation sẵn có.
  - Không truyền `sortBy` thì dùng thứ tự mặc định hiện tại của endpoint.
  - Luôn thêm `id` làm khoá phụ để phân trang ổn định.
- Mọi truy vấn vẫn giới hạn theo `actor.icdId` hoặc `siteId` như hiện tại.
- Không đổi Prisma schema, không thêm index.

---

## 4. Tab Chuyến xe ra/vào, gộp gate-in (đợt 1)

### 4.1 API `GET /gate/truck-visits`

Quyền vẫn là `truck_visit.read`. Thêm tham số vào DTO query hiện có; `search` giữ nguyên hành vi cũ.

| Tham số | Điều kiện Prisma |
|---|---|
| `visitCode` | `visitCode contains` |
| `plate` | `OR [vehiclePlate contains, trailerPlate contains]` |
| `driver` | `OR [driverName contains, driverPhone contains]` |
| `containerNumber` | `containers.some.containerVisit.container.containerNumber contains` |
| `gateLane` | `gateLane contains` |
| `status`, `visitType`, `transporterId` | như cũ |
| `sortBy` | `createdAt` (mặc định, desc), `appointmentAt`, `arrivedAt`, `visitCode`, `vehiclePlate` |

- Các nhóm `OR` gom vào `AND: [...]` để không đè nhau, kể cả `OR` của `search`.
- `statusCounts` nhóm theo `TruckVisitStatus`: SCHEDULED, ARRIVED, IN_PROGRESS, COMPLETED, CANCELLED.
- Include vẫn dùng `TRUCK_VISIT_LIST_INCLUDE`.

### 4.2 Giao diện

- File `TruckVisitsView.tsx` viết lại trên khung §3. Nó tải dữ liệu qua `services/api/truck-visits.service.ts` (file mới), không còn đọc `truckVisits` của AppContext.
  - DashboardView và AppContext vẫn dùng `truckVisits` như cũ.
  - Chỉ **đọc danh sách** đi qua service mới.
  - **Thao tác ghi** giữ đúng đường mà view cũ đang dùng:
    - `arriveTruckVisit`, `cancelTruckVisit`, `createTruckVisit` của AppContext. Hàm `command` bên trong đã kiểm quyền ghi, gắn khoá idempotency và refresh dữ liệu chung, nên Dashboard không lệch.
    - Gate-in qua `gateInContainer` của AppContext, như `GateInView` đang làm. Hàm này được sửa một chỗ: khi payload có `truckVisitId` thì gửi thẳng `POST /containers/:visitId/gate-in`, không tra `containerVisits`/`truckVisits` của AppContext nữa, vì chuyến xe trong bảng server có thể không nằm trong dữ liệu chung. `gateInService.getContext` của `services/api/gate-in.service.ts` chỉ dùng để **đọc** context.
  - Ghi xong thì bảng `reload()`.
- Tab: **Đã hẹn** (SCHEDULED) · **Đã đến** (ARRIVED, mặc định) · **Đang xử lý** (IN_PROGRESS) · **Hoàn tất** · **Đã huỷ** · **Tất cả**.
- Cột và bộ lọc:

  | Cột | Bộ lọc | Sort |
  |---|---|---|
  | Mã chuyến | text `visitCode` | `visitCode` |
  | Loại (Vào/Ra) | select `visitType` | — |
  | Biển số (dòng 2: rơ-moóc) | text `plate`, in hoa | `vehiclePlate` |
  | Tài xế (dòng 2: SĐT) | text `driver` | — |
  | Hãng VC | select `transporterId` (danh mục hãng VC) | — |
  | Container (tối đa 2 số, sau đó "+n") | text `containerNumber`, in hoa | — |
  | Làn | text `gateLane` | — |
  | Giờ hẹn / Giờ đến | — | `appointmentAt`, `arrivedAt` |
  | Thao tác | — | — |

- Màu dòng theo §3.5.

### 4.3 Thao tác trên dòng

Nút chỉ hiện khi người dùng có quyền (`hasWebPermission`) **và** trạng thái cho phép. Logic quyết định nút nào hiện đặt trong hàm thuần `truckVisitActions(row, user)` để test riêng.

| Trạng thái | Loại | Nút | Quyền | Hành động |
|---|---|---|---|---|
| SCHEDULED | mọi | **Đã đến** | `truck_visit.arrive` | `ConfirmDialog` có ô làn cổng tuỳ chọn, gọi `POST /:id/arrive` |
| SCHEDULED | mọi | **Huỷ** | `truck_visit.cancel` | `ConfirmDialog` bắt nhập lý do, gọi `POST /:id/cancel` |
| ARRIVED, IN_PROGRESS | GATE_IN | **Gate-in** | `gate_in.create` | Mở `GateInDrawer` |
| ARRIVED, IN_PROGRESS | GATE_OUT | **Xuất cổng** | `gate_pass.use` | Điều hướng tới `/app/gate-pass?containerNumber=<số container đầu tiên>`. `NavigationContext` thêm trường `containerNumber`. Đợt 1 `GatePassView` chưa đọc tham số này; đợt 2 đọc qua `useTableQuery`. |
| mọi | mọi | **Xem** | `truck_visit.read` | Drawer chi tiết chỉ đọc: thông tin xe, danh sách container, link EIR theo số container |

- Thành công: `TableNotice` báo thành công rồi gọi `reload()`.
- Lỗi: `TableNotice` hiện thông báo của server.

### 4.4 `GateInDrawer`

- Khi mở, gọi `GET /containers/:visitId/gate-in-context` cho từng container của chuyến xe, theo `sequenceNo`.
- Mỗi container là một khối gồm:
  - Số container, cỡ, chủ hàng, số vận đơn.
  - Seal và trọng lượng khai báo (đọc từ context).
  - Ô **Seal thực tế**, điền sẵn seal khai báo.
  - Ô **Trọng lượng thực tế**, điền sẵn trọng lượng khai báo nếu có.
  - Ô **Ghi chú**. Ô này **bắt buộc** khi seal thực tế khác seal khai báo. Giữ luật của `GateInView` cũ: so sánh sau khi trim, không phân biệt hoa thường.
  - Nút **Xác nhận**, gọi `gateInContainer({ visitId, truckVisitId, actualSeal, actualWeightKg, vehiclePlate, driverName, conditionNotes })` như `GateInView` đang gửi, với `truckVisitId` là chuyến xe của drawer.
  - Container đã có `reception`: khối hiện "Đã nhận lúc …" và không có nút.
- Lỗi checkpoint (`CheckpointFailure`): hiện `CheckpointFailureBanner` ngay trong khối, giữ hành vi **Thử lại** dùng lại payload cũ (`retryable-command`).
- Gate-in thành công:
  - Khối chuyển sang "Đã nhận".
  - `TableNotice` báo "Đã gate-in <số container>" kèm link **Xếp vị trí bãi**, mở tab `yard` với container đó.
  - Bảng `reload()`.
- Đóng drawer khi còn khối đã sửa mà chưa gửi: hỏi lại bằng `ConfirmDialog`.

### 4.5 Nút đầu bảng

- **+ Tạo chuyến xe**: giữ form tạo hiện có, chuyển vào `RowDrawer`. Cần quyền `truck_visit.create`.
- **Xuất CSV**: theo §3.6.

---

## 5. Tab Lịch hẹn cổng (đợt 2)

### 5.1 API `GET /truck-appointments`

Quyền vẫn là `truck_appointment.manage`.

| Tham số | Điều kiện |
|---|---|
| `status`, `direction`, `transporterId`, `dateFrom`, `dateTo` | như cũ |
| `plate` | `plateNumber contains` |
| `containerNumber` | `containerNumber contains` |
| `sortBy` | `slotStart` (mặc định, **asc**), `createdAt`, `plateNumber` |

- `statusCounts` nhóm theo `AppointmentStatus`: BOOKED, CONFIRMED, CHECKED_IN, COMPLETED, CANCELLED.
- Include thêm `releaseOrder: { select: { id: true, referenceNumber: true, status: true } }`. Model `ReleaseOrder` không có cột mã riêng.
  - Cột "Lệnh giao" hiện `referenceNumber`.
  - `referenceNumber` null thì hiện 8 ký tự đầu của `id`, in hoa.
- `PaginationQueryDto` mặc định `sortOrder = 'desc'`. Riêng endpoint này, khi không truyền `sortBy` thì vẫn giữ `slotStart asc` như hiện tại. Web luôn gửi `sortBy=slotStart&sortOrder=asc` làm mặc định.

### 5.2 Giao diện (`GateSchedulingView.tsx` viết lại)

- Tab: **Chờ xác nhận** (BOOKED, mặc định) · **Đã xác nhận** · **Đã vào cổng** (CHECKED_IN) · **Hoàn tất** · **Đã huỷ** · **Tất cả**.
- Cột: Giờ hẹn (từ–đến, sort) · Chiều (select Vào/Ra) · Biển số (text `plate`) · Container (text `containerNumber`) · Hãng VC (select) · Lệnh giao · Chuyến xe · Người tạo · Thao tác.
- Lọc ngày: hai ô `dateFrom` và `dateTo` (kiểu `date`) đặt trên đầu bảng, cạnh nút tạo, vì dòng lọc chỉ chứa text/select.
- Thao tác:

  | Trạng thái | Nút | Hành động |
  |---|---|---|
  | BOOKED | **Xác nhận** | `PUT /:id/confirm` |
  | BOOKED, CONFIRMED | **Huỷ** | `ConfirmDialog`, `DELETE /:id` |
  | CONFIRMED | **Nhập cổng** | `PUT /:id/check-in` |
  | CHECKED_IN | **Mở chuyến xe** | Điều hướng `truck-visits` với `visitCode` của chuyến xe đã gắn |

- **+ Đặt lịch**: form tạo hiện có chuyển vào `RowDrawer`.

---

## 6. Tab Xuất cổng (đợt 2)

### 6.1 API mới `GET /gate-passes`

- Thêm vào `gate-pass.controller.ts`. Quyền: `container.read`, giống các GET gate-pass hiện có.
  - Guard quyền đòi **đủ tất cả** quyền khai báo (`requiredPermissions.every`), nên không khai báo nhiều quyền ở đây.
  - Tab web vẫn yêu cầu `gate_pass.create` hoặc `gate_pass.use` như cũ.
- Query DTO mới `QueryGatePassesDto extends PaginationQueryDto`:

  | Tham số | Điều kiện |
  |---|---|
  | `status` | `GatePassStatus` |
  | `code` | `code contains` |
  | `containerNumber` | `containerVisit.container.containerNumber contains` |
  | `vehiclePlate` | `vehiclePlate contains` |
  | `receiverName` | `receiverName contains` |
  | `issuedFrom`, `issuedTo` | `issuedAt gte/lte` (chuỗi ISO) |
  | `sortBy` | `issuedAt` (mặc định, desc), `expiresAt`, `usedAt`, `code` |

- Giới hạn site: `containerVisit.icdId = actor.icdId`.
- Include:
  - `containerVisit: { select: { id, container: { select: { containerNumber, size, type } } } }`
  - `issuedBy: { select: { id, name } }`
- **Không** trả `qrTokenHash`.
- `statusCounts` nhóm theo ACTIVE, USED, EXPIRED, CANCELLED.
- Phiếu ACTIVE đã quá `expiresAt` vẫn tính là ACTIVE, giống dữ liệu hiện tại. Riêng cột "Hết hạn" trên web tô đỏ khi `expiresAt` < hiện tại.

### 6.2 Giao diện (`GatePassView.tsx` viết lại)

- **Thanh quét QR** giữ trên đầu.
  - Quét thành công (`POST /gate-pass/scan`): đặt bộ lọc `code` bằng mã phiếu, tab Còn hiệu lực, rồi mở drawer chi tiết phiếu.
  - Quét lỗi: `TableNotice` báo lỗi.
- Tab: **Còn hiệu lực** (ACTIVE, mặc định) · **Đã dùng** · **Hết hạn** · **Đã huỷ** · **Tất cả**.
- Cột: Mã phiếu · Container · Biển số · Người nhận · Người cấp · Cấp lúc · Hết hạn · Dùng lúc · Thao tác.
- Thao tác:

  | Điều kiện | Nút | Quyền | Hành động |
  |---|---|---|---|
  | mọi | **Xem QR** | `gate_pass.create` | Drawer hiện ảnh QR (`GET /gate-passes/:id/qr`) và nút In |
  | ACTIVE, phiếu vừa được quét trong phiên này | **Xác nhận ra cổng** | `gate_pass.use` | `ConfirmDialog`, gọi `POST /gate-out` như luồng hiện tại |
  | ACTIVE | **Huỷ** | `gate_pass.create` | `ConfirmDialog` bắt nhập lý do, gọi `POST /gate-passes/:id/cancel` |

- **+ Cấp phiếu**: drawer chọn container theo số container (ô nhập, tra visit qua danh sách container sẵn có của AppContext). Sau đó gọi `GET /containers/:visitId/gate-pass/readiness`.
  - Đủ điều kiện thì hiện form cấp, gọi `POST /containers/:visitId/gate-pass`.
  - Chưa đủ thì hiện `ReadinessNotice`.
- Nhận `?containerNumber=` từ URL. Tab Chuyến xe dùng tham số này (§4.3).
- AppContext: `GatePassView` không còn đọc `gatePasses` của AppContext (danh sách gom từ `GET /containers/:visitId/gate-passes` theo từng visit).
  - Đoạn tải đó **giữ nguyên**, vì `ContainersView` vẫn dùng `gatePasses` (hạn phiếu, `CriticalDataNotice`).
  - Thao tác ghi (cấp, huỷ phiếu, ra cổng) giữ đúng đường mà `GatePassView` cũ đang dùng (hàm của AppContext hoặc `gate-pass.service.ts`), nên dữ liệu chung vẫn được refresh như trước. Ghi xong thì bảng `reload()`.
- Quy tắc này áp dụng giống nhau cho Lịch hẹn, EIR và Cổng sự cố: đọc danh sách qua service, ghi qua đường cũ.

---

## 7. Đợt 3

### 7.1 Biên bản EIR

**API `GET /eir`** (quyền `eir.read`)
- `containerNumber`: bỏ `@Matches(/^[A-Z]{4}[0-9]{7}$/)`, thay bằng `@MaxLength(11)` + `@Matches(/^[A-Z0-9]*$/i)`, rồi lọc bằng `contains` thay cho `equals`.
- `sortBy`: `createdAt` (mặc định, desc), `conditionCode`. Model `EirRecord` không có cột số biên bản.
- `statusCounts` nhóm theo `eirType` (GATE_IN, GATE_OUT, SURVEY) và cộng thêm `ALL`.
- Tham số tab là `eirType` (`TableConfig.statusParam = 'eirType'`).

**Giao diện (`EirView.tsx` viết lại)**
- Tab: **Tất cả** (mặc định) · **Gate-in** · **Gate-out** · **Giám định**.
- Cột:
  - Mã EIR: 8 ký tự đầu của `id`, in hoa.
  - Loại.
  - Container: text `containerNumber`, in hoa.
  - Tình trạng: select `conditionCode`, có sort. Các giá trị là SOUND, MINOR_DAMAGE, MAJOR_DAMAGE, NOT_SUITABLE_FOR_USE.
  - Seal: `sealNumber` kèm `sealStatus`.
  - Số hư hỏng: `_count.damages`.
  - Người lập.
  - Thời gian: có sort.
  - Thao tác.
- EIR không gắn trực tiếp với chuyến xe, nên bảng **không** có cột chuyến xe/biển số.
- Ngày `fromDate`/`toDate` đặt trên đầu bảng như §5.2.
- Dòng có `conditionCode` khác `SOUND` thì tô `alert`.
- Thao tác:
  - **Xem**: drawer chi tiết.
  - **In**: dùng lại bố cục in đang có của `EirView`.
- **+ Lập biên bản giám định**: cần quyền `eir.create`. Mở drawer có các trường của `CreateEirDto`, cố định `eirType = SURVEY`, gọi `POST /eir`.
- Sửa route theo §2.3.

### 7.2 Cổng sự cố

**API `GET /trouble-gate`** (quyền `container.read`)

Nền vẫn là `containerVisit` với `troubleGateAt != null`. Khi bấm Giải quyết, `troubleGateAt` bị gán null, nên danh sách **chỉ có container đang ở Trouble Gate** và không có tab "đã giải quyết".

| Tham số | Điều kiện |
|---|---|
| `status` | `STUCK`: `troubleCases.some { status: OPEN }`; `READY`: `troubleCases.none { status: OPEN }`; `PRIORITY`: `priorityFlag = true` |
| `containerNumber` | `container.containerNumber contains` |
| `plate` | `truckVisitLinks.some.truckVisit.vehiclePlate contains` |
| `checkpointCode` | `troubleCases.some { status: OPEN, checkpointCode contains }` |
| `sortBy` | `troubleGateAt` (mặc định, desc), `priorityFlag` |

- `statusCounts` gồm `STUCK`, `READY`, `PRIORITY` và `ALL`. Tính bằng 4 lệnh `count` song song, cùng bộ lọc nhưng bỏ `status`. `PRIORITY` có thể trùng với hai nhóm kia, nên `ALL` = `STUCK + READY`.
- Giữ nguyên include và phần gắn `openCases`.

**Giao diện (`TroubleGateView.tsx` viết lại)**
- Tab: **Đang vướng** (STUCK, mặc định) · **Chờ giải phóng** (READY) · **Ưu tiên** · **Tất cả**.
- Cột: Container · Chuyến xe/Biển số · Hãng VC · Lỗi kiểm tra (danh sách checkpoint của case mở) · Hold đang có · Vào sự cố lúc (sort) · Thời gian chờ (tính tại chỗ, dạng "2 giờ 15 phút") · Thao tác.
- Dòng có case mở tô `alert`, dòng còn lại để `neutral`.
- Thao tác: giữ đủ 4 nút hiện tại, cùng quyền và cùng API.
  - **Ưu tiên**: bật/tắt cờ.
  - **Kiểm tra lại**.
  - **Duyệt vượt**: `OverrideTroubleCaseDialog`, cần `trouble_gate.override`.
  - **Giải quyết**: chỉ hiện khi không còn case mở.
- **Bỏ** cột checkbox và nút "Điều phối cổng" hàng loạt. Nút này hiện chỉ đổi state trên màn hình, không gọi API.
- Bỏ giới hạn 50 dòng đầu, dùng phân trang thật.

---

## 8. Xử lý lỗi

| Tình huống | Hành vi |
|---|---|
| Tải bảng bị 403 | Khung bảng hiện "Bạn không có quyền xem mục này." |
| Tải bảng lỗi mạng / 5xx | Khung bảng hiện thông báo + nút **Thử lại** |
| Response cũ về sau response mới | Bỏ qua (§3.3) |
| Tham số URL sai | Quay về mặc định (§3.2) |
| `sortBy` ngoài whitelist gửi thẳng tới API | 400 theo validation có sẵn; web không bao giờ gửi giá trị như vậy |
| Thao tác trên dòng lỗi | `TableNotice` đỏ với thông báo tiếng Việt của server; dòng giữ nguyên |
| Gate-in vướng checkpoint | `CheckpointFailureBanner` trong khối container của drawer, có **Thử lại** và link Cổng sự cố |
| Thao tác thành công nhưng trạng thái dòng đã đổi ở máy khác | Server trả lỗi nghiệp vụ, hiện thông báo, `reload()` |

---

## 9. Kiểm thử, dữ liệu demo, quy trình

### 9.1 API (Jest, mock Prisma theo kiểu các spec sẵn có)

Với mỗi endpoint sửa hoặc thêm:
- Mỗi tham số lọc mới tạo đúng `where`, kể cả khi `OR` của `search` và `plate` cùng có mặt (§4.1).
- `statusCounts` gọi `groupBy`/`count` với `where` **không có** status; trạng thái vắng mặt trả `0`; `ALL` đúng tổng.
- `sortBy` hợp lệ cho ra đúng `orderBy` kèm `id`; không truyền thì dùng thứ tự mặc định.
- Luôn có điều kiện site.

Riêng `GET /gate-passes`:
- Controller spec kiểm metadata `@Permissions(CONTAINER_READ)`.
- Service spec kiểm response không chứa `qrTokenHash`.

Riêng `GET /eir`: DTO chấp nhận số container một phần và từ chối ký tự lạ.

### 9.2 Web (node:test qua tsx)

- **Hàm thuần:**
  - `table-query.ts`: đọc và ghi URL, rơi về mặc định, giữ tham số lạ, đổi bộ lọc thì về trang 1.
  - `csv.ts`: escape, BOM, chặn công thức, giới hạn 2.000 dòng.
  - `row-tone.ts`.
  - `truckVisitActions` và các hàm chọn nút tương ứng ở đợt 2 và 3.
- **Render (`renderToStaticMarkup`):**
  - `StatusTabs` hiện số đếm và đánh dấu tab đang chọn (`aria-selected`).
  - `DenseTable` hiện dòng lọc, `aria-sort`, trạng thái rỗng/lỗi/forbidden.
- Mỗi đợt chạy hết test web và test API của các module bị sửa.

### 9.3 Typecheck

- `pnpm --filter @icd/api typecheck` và `pnpm --filter @icd/web typecheck` phải sạch.
- Ngoại lệ: lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`. Lỗi này ghi nhận riêng, không tính vào đợt.

### 9.4 Dữ liệu demo

Các bảng cổng hiện trống. Mỗi đợt có một script trong `D:\tmp\gate-demo\`:
- Đăng nhập bằng tài khoản admin lấy từ `.env`, không in ra.
- Gọi **API thật** theo đúng luồng nghiệp vụ, không ghi thẳng vào DB.

| Đợt | Dữ liệu tạo |
|---|---|
| 1 | Chuyến xe ở đủ 5 trạng thái, có cả loại Vào và Ra, ít nhất 1 chuyến ARRIVED gắn container chưa gate-in |
| 2 | Lịch hẹn ở BOOKED/CONFIRMED/CHECKED_IN; vài phiếu ra cổng ACTIVE và 1 phiếu CANCELLED |
| 3 | 1 EIR giám định; 1 container vướng Trouble Gate có case mở |

Script chỉ chạy khi người dùng đồng ý. Nếu API từ chối vì thiếu dữ liệu nền (container, lệnh giao…), script dừng và báo rõ bước bị thiếu, không tự chèn dữ liệu.

### 9.5 Quy trình mỗi đợt

1. Viết plan đợt (`docs/superpowers/plans/2026-12-12-gate-phase-N.md`).
2. Triển khai trong worktree, chạy §9.1–§9.3.
3. Xuất patch `docs/superpowers/patches/2026-12-12-gate-phase-N.patch`.
4. Người dùng đồng ý thì áp vào main, chạy lại test và typecheck ở main.
5. Chạy script demo (nếu được đồng ý), mở web main cổng 5174 và tự đăng nhập để người dùng xem.

Không commit, không migration, không seed lại.
