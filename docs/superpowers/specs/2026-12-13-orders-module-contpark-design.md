# Thiết kế: Module Lệnh dạng bảng dày kiểu ContPark

> Ngày: 2026-12-13
> Nhánh đích: main checkout (`D:\Project\Đồ Án 4 +Mobile\icd-management`). Spec soạn trong worktree `bypass-auth-login-bb9019`. Mỗi đợt xuất patch, rồi áp vào main khi người dùng đồng ý.
> Trạng thái: thiết kế đã duyệt cả 6 phần:
> - Phần 1: phạm vi, chia đợt, khung bảng, API, điều hướng.
> - Phần 2: Lệnh di chuyển.
> - Phần 3: Lệnh xuất hàng.
> - Phần 4: Lệnh kho depot.
> - Phần 5: Manifest.
> - Phần 6: lỗi, kiểm thử, demo, quy trình.
>
> File để untracked, không commit.
> Bản quyền: chỉ dựng lại **bố cục và luồng thao tác** theo kiểu ContPark: bảng dày, dòng lọc dưới tiêu đề, tab trạng thái có số đếm, nút thao tác cuối dòng, dòng tô màu theo trạng thái, form tạo trong panel bên phải. Repo không có ảnh ContPark cho phần Lệnh, nên bố cục suy ra từ spec Cổng. Không dùng mã, hình ảnh, logo hay bảng màu của ContPark.
> Spec liên quan:
> - `2026-12-12-gate-module-contpark-design.md` (spec Cổng). Spec này dùng lại khung bảng và quy ước API của spec đó.
> - `docs/superpowers/plans/2026-12-12-gate-phase-1.md`. Đây là nguồn chuẩn cho kiểu dữ liệu của khung bảng **đã triển khai**. Chỗ nào khác với spec Cổng thì theo plan và mã hiện có.

---

## 1. Mục tiêu & phạm vi

### 1.1 Mục tiêu

1. Bốn tab của module Lệnh dùng **chung khung bảng** của module Cổng (`apps/web/src/components/data-table/*`, `useTableQuery`). Khung được dùng lại, không thiết kế lại. Mỗi bảng có:
   - tab trạng thái có số đếm;
   - dòng lọc dưới tiêu đề;
   - sắp xếp theo cột và màu dòng;
   - cột thao tác bên phải;
   - phân trang thật và xuất CSV.
2. Lọc, phân trang và đếm theo trạng thái làm **ở server**. Có hai nhóm thay đổi:
   - Bốn endpoint danh sách được **mở rộng tại chỗ**: thêm tham số lọc, thêm `sortBy` theo whitelist, thêm `meta.statusCounts`.
   - `data` giữ nguyên hình dạng.
3. Mở tab nào cũng thấy ngay **việc cần làm**: lệnh nháp chờ duyệt, lệnh xuất hàng chờ duyệt, lệnh depot đang chạy, manifest nháp.
4. Bỏ `window.prompt`/`window.confirm` và các hộp màu hổ phách/thẻ rời. Form tạo mở trong `RowDrawer`.
5. Sửa lỗi hiển thị UUID thay cho tên ở hai chỗ:
   - Lệnh xuất hàng đọc `consigneeName`, nhưng API trả `consignee { id, name }`.
   - Lệnh depot đọc `shippingLineName`, nhưng API trả `shippingLine { id, name }`.
6. Không đổi schema Prisma, không migration, không seed lại.

### 1.2 Ngoài phạm vi

- App mobile. Response cũ vẫn giữ `data` và `meta`, chỉ **thêm** trường, nên mobile không bị ảnh hưởng.
- Thay đổi schema, index, migration.
- Job tự chuyển trạng thái hết hạn (EXPIRED). "Quá hạn" chỉ là nhãn trên dòng (§3.4).
- Thay đổi luật nghiệp vụ của API (điều kiện tạo, duyệt, huỷ, kích hoạt). API chỉ thêm tham số đọc.
- Lọc theo khoảng ngày trên đầu bảng. Manifest vẫn giữ `etaFrom`/`etaTo` ở API, nhưng web không dùng.
- Luồng hoàn tất lệnh depot và luồng gắn container vào lệnh depot (§10).
- Mã, ảnh, logo, bảng màu của ContPark.

### 1.3 Chia đợt

| Đợt | Nội dung | Patch |
|---|---|---|
| 1 | Bổ sung nhỏ cho khung bảng (§3.2–§3.4); `lib/iso6346.ts`; **Lệnh di chuyển** (§4); **Lệnh xuất hàng** gồm form tạo (§5) | `docs/superpowers/patches/2026-12-13-orders-phase-1.patch` |
| 2 | **Lệnh kho depot** gồm form tạo (§6) | `...-orders-phase-2.patch` |
| 3 | **Manifest** gồm drawer chi tiết có cây MBL→HBL và form tạo (§7) | `...-orders-phase-3.patch` |

- Đợt 1 làm trước vì Lệnh di chuyển và Lệnh xuất hàng nối thẳng vào Cổng: tạo chuyến xe và gate-out.
- Mỗi đợt có plan riêng, kiểm thử riêng, patch riêng và buổi demo riêng (§9).

---

## 2. Điều hướng

### 2.1 Thanh tab của module Lệnh

Giữ nguyên thứ tự và nhãn trong `apps/web/src/navigation-modules.ts`:

**Manifest · Lệnh xuất hàng · Lệnh kho depot · Lệnh di chuyển**

Không thêm hay ẩn tab nào.

### 2.2 Container → Lệnh di chuyển

`ContainersView` đang gọi `onNavigate('movement-orders', visitId)`. `App.tsx` truyền giá trị này vào `MovementOrdersView` qua `targetVisitId`.

- Bảng tìm `containerNumber` của visit trong `containerVisits` của AppContext.
- Sau đó gọi **một** lần `patchState({ status: '', filters: { containerNumber } })`: tab Tất cả, lọc theo số container.
- Mỗi `targetVisitId` chỉ áp một lần.
- Không tìm thấy visit trong AppContext: bảng giữ trạng thái hiện tại, không báo lỗi.

### 2.3 Việc cần làm → Lệnh xuất hàng

Work-queue có `entityType = RELEASE_ORDER` đã điều hướng tới `release-orders` kèm `releaseOrderId` (`navigation.ts`). `App.tsx` truyền giá trị này vào `ReleaseOrdersView` qua `targetReleaseOrderId`.

- Bảng gọi `releaseOrdersService.findById(id)` rồi mở drawer **Xem** của lệnh đó. Bảng không đổi tab hay bộ lọc.
- Lỗi 404: `TableNotice` báo "Không tìm thấy lệnh xuất hàng."
- Mỗi id chỉ mở một lần.

---

## 3. Khung bảng: dùng lại và bổ sung

### 3.1 Dùng lại nguyên trạng

Các phần sau có từ Cổng đợt 1 và được dùng **không đổi**:
- `table-query.ts`, `useTableQuery.ts`, `StatusTabs.tsx`, `DenseTable.tsx`, `TablePager.tsx`, `RowDrawer.tsx`, `TableNotice.tsx`, `csv.ts`.
- `services/mappers/table-page.mapper.ts` (`mapTablePage`).
- API: `apps/api/src/common/utils/status-counts.util.ts` (`toStatusCounts`).

Kiểu dữ liệu dùng đúng như mã hiện có:
- `Column.filter` là `{ kind: 'text'; placeholder? }` hoặc `{ kind: 'select'; options }`.
- Thao tác trên dòng trả `RowActionItem[]` qua `rowActions`.
- Giới hạn: `PAGE_SIZES` 20/50/100, mặc định 50; lọc tối đa 50 ký tự; CSV tối đa 2.000 dòng.

Mỗi tab theo đúng mẫu của Chuyến xe:

| File | Trách nhiệm |
|---|---|
| `services/api/<tab>.service.ts` | Thêm hàm `fetch<Tab>Page(params: TableApiParams)`, gọi API rồi `mapTablePage(body, map<Tab>Row)` |
| `services/mappers/<tab>-row.mapper.ts` | Ánh xạ response sang `Row` phẳng, có tên chủ hàng/hãng tàu đã đọc từ object lồng |
| `components/<tab>/<tab>-actions.ts` | Hàm thuần `<tab>Actions(row, user)` quyết định nút nào hiện, dùng `hasWebPermission` |
| `components/<tab>/<tab>-table.tsx` | `TableConfig` và danh sách `Column` |
| `components/<tab>/<Tab>Detail.tsx` | Drawer **Xem**, chỉ đọc |
| `components/<tab>/<Tab>CreateForm.tsx` | Form tạo trong `RowDrawer`, có hàm kiểm tra thuần đi kèm |
| `components/<Tab>View.tsx` | Viết lại: ghép bảng, nút đầu bảng, drawer, `ConfirmDialog`, `TableNotice` |

Tên thư mục: `movement-orders/`, `release-orders/`, `depot-orders/`, `manifests/`.

### 3.2 `row-tone.ts`: chỉ thêm

Thêm vào `STATUS_TONE`. Không đổi các dòng đang có.

| Trạng thái | Nhóm |
|---|---|
| PENDING | waiting |
| AUTHORIZED | active |
| FULFILLED, SUBMITTED | done |

- DRAFT không cần khai báo vì mặc định đã là `neutral`.
- ACTIVE (đã là `active`), COMPLETED, CANCELLED và EXPIRED dùng lại dòng sẵn có.
- Dòng **quá hạn** (§3.4) được tô `alert` qua `rowTone` riêng của từng bảng. `row-tone.ts` không đổi gì cho trường hợp này.

### 3.3 `ConfirmDialog`: mở rộng nhỏ, chỉ thêm

`ConfirmDialogInput` thêm hai trường tuỳ chọn:

```ts
export interface ConfirmDialogInput {
  // ...các trường hiện có: label, required?, multiline?, maxLength?, initialValue?
  type?: 'text' | 'datetime-local';           // mặc định 'text'; bỏ qua khi multiline
  validate?: (value: string) => string | null; // trả thông báo lỗi để chặn xác nhận; null = hợp lệ
}
```

- Khi bấm xác nhận, hộp chạy kiểm tra `required` trước, rồi tới `validate`. Có lỗi thì hiện dưới ô nhập và **không** gọi `onConfirm`.
- Không truyền hai trường mới thì hành vi giữ nguyên như hiện tại.

### 3.4 Hàm thuần dùng chung (`apps/web/src/lib/`)

| File | Nội dung |
|---|---|
| `order-deadline.ts` | `isOverdue(status, deadline, now = Date.now())`. Trả true khi `deadline` có giá trị, `≤ now`, và `status` nằm trong danh sách trạng thái còn hiệu lực do bảng truyền vào. |
| `iso6346.ts` | `validateISO6346` chuyển nguyên từ `ManifestsView.tsx`. Ở đợt 1, `ManifestsView.tsx` re-export lại để không vỡ import. Đợt 3 bỏ re-export nếu không còn chỗ nào dùng. |

"Quá hạn" chỉ là nhãn hiển thị:
- Không đổi dữ liệu.
- Tab vẫn đếm theo trạng thái trong DB.
- Ở cột hạn, nhãn đỏ "Quá hạn" hiện cạnh ngày, và dòng được tô `alert`.

### 3.5 Quy ước API danh sách

Theo đúng §3.7 của spec Cổng:
- `meta.statusCounts` tính bằng `groupBy` cùng `where` nhưng bỏ điều kiện trạng thái, đặt trong cùng `Promise.all`, qua `toStatusCounts`. Có khoá `ALL`.
- Lọc chữ: trim, `contains`, `@MaxLength(50)`, chuỗi rỗng coi như không lọc.
- `sortBy`: `@IsIn([...])`, luôn thêm `id` làm khoá phụ. Không truyền thì giữ thứ tự hiện tại (`createdAt desc` ở cả 4 endpoint).
- Các nhóm `OR` gom vào `AND: [...]`, kể cả `OR` của `search` sẵn có.
- Giữ giới hạn `icdId`/`siteId` như hiện tại.

### 3.6 Đọc qua service, ghi qua đường cũ

- Bảng đọc danh sách qua `fetch<Tab>Page`. View không còn đọc danh sách lệnh của AppContext.
- AppContext vẫn giữ `movementOrders` và `manifests`, vì `ContainersView`, Dashboard và form tạo còn dùng.
- Thao tác ghi đi đúng đường view cũ đang dùng:
  - Lệnh di chuyển và Manifest: hàm của AppContext.
  - Lệnh xuất hàng và Lệnh depot: `releaseOrdersService` / `depotOrdersService`.
- Ghi thành công: `TableNotice` xanh, rồi bảng gọi `reload()`.
- Ghi lỗi: `TableNotice` đỏ với thông báo của server, rồi `reload()`.

---

## 4. Tab Lệnh di chuyển (đợt 1)

### 4.1 API `GET /movement-orders`

Quyền vẫn là `movement_order.read`. Thêm vào `QueryMovementOrdersDto`; `status`, `containerVisitId` và `search` giữ hành vi cũ.

| Tham số | Điều kiện Prisma |
|---|---|
| `containerNumber` | `containerVisit.container.containerNumber contains` |
| `manifestNo` | `containerVisit.houseBl.masterBl.manifest.manifestNo contains` |
| `hblNumber` | `containerVisit.houseBl.hblNumber contains` |
| `consigneeName` | `containerVisit.houseBl.consignee.name contains` |
| `sortBy` | `createdAt` (mặc định, desc), `expiresAt`, `authorizedAt` |

- `OR` của `search` và mọi điều kiện mới cùng nằm trong `AND: [...]`.
- `statusCounts` nhóm theo `MovementOrderStatus`: DRAFT, AUTHORIZED, EXPIRED, CANCELLED.
- Include vẫn dùng `MOVEMENT_ORDER_LIST_INCLUDE`.

### 4.2 Giao diện (`MovementOrdersView.tsx` viết lại)

- Bỏ:
  - hộp màu hổ phách "container đủ điều kiện";
  - ô hạn lệnh dùng chung cho cả trang;
  - `window.prompt`, `window.confirm` và `alert`.
- Tab: **Nháp** (DRAFT, mặc định) · **Đã duyệt** · **Hết hạn** · **Đã huỷ** · **Tất cả**.
- Cột và bộ lọc:

  | Cột | Bộ lọc | Sort |
  |---|---|---|
  | Mã lệnh (8 ký tự đầu của `id`, in hoa) | — | — |
  | Container | text `containerNumber` | — |
  | Manifest | text `manifestNo` | — |
  | HBL | text `hblNumber` | — |
  | Chủ hàng | text `consigneeName` | — |
  | Trạng thái | — | — |
  | Tạo lúc | — | `createdAt` |
  | Hết hạn (nhãn "Quá hạn") | — | `expiresAt` |
  | Duyệt bởi (dòng 2: giờ duyệt) | — | `authorizedAt` |
  | Thao tác | — | — |

- Ô lọc `containerNumber` in hoa giá trị trước khi gọi `setFilter`. Làm theo mẫu `normalizeTruckVisitFilter` trong `truck-visits-table.tsx`: hàm `normalizeMovementOrderFilter` đặt trong `movement-orders-table.tsx`.
- Dòng quá hạn: `isOverdue(status, expiresAt)` với DRAFT hoặc AUTHORIZED.

### 4.3 Thao tác trên dòng (`movementOrderActions(row, user)`)

| Trạng thái | Nút | Quyền | Hành động |
|---|---|---|---|
| DRAFT | **Duyệt** | `movement_order.authorize` | `ConfirmDialog` có ô **Hạn lệnh** (`type: 'datetime-local'`, bắt buộc). Mặc định là bây giờ + 24 giờ, giờ Việt Nam. `validate` chặn thời điểm không ở tương lai. Sau đó gọi `authorizeMovementOrder(id, vietnamDateTimeToIso(value))`. |
| DRAFT | **Huỷ** | `movement_order.cancel` | `ConfirmDialog` kiểu nguy hiểm, bắt nhập lý do (tối đa 255 ký tự), rồi gọi `cancelMovementOrder(id, reason)` |
| AUTHORIZED, chưa quá hạn | **Tạo chuyến xe** | `truck_visit.create` | `onNavigate('truck-visits', containerVisitId)`, như view cũ |
| mọi | **Xem** | `movement_order.read` | Drawer chỉ đọc: thông tin lệnh, container, manifest/MBL/HBL, chủ hàng, người tạo và người duyệt, lý do huỷ |

### 4.4 Nút đầu bảng

- **+ Tạo lệnh** (`movement_order.create`) mở `MovementOrderCreateForm` trong `RowDrawer`:
  - Danh sách visit đủ điều kiện lấy từ `containerVisits` của AppContext: visit PENDING chưa có lệnh nào khác CANCELLED, cùng điều kiện view cũ đang dùng.
  - Có ô tìm theo số container, manifest hoặc HBL.
  - Mỗi dòng hiện container, manifest, HBL và chủ hàng. Chọn một dòng rồi bấm **Tạo** thì gọi `createMovementOrder(visitId)`.
  - Lỗi 409 (`ACTIVE_ORDER_EXISTS`, `CONTAINER_VISIT_INVALID_STATE`, `MANIFEST_NOT_SUBMITTED`) hiện trong drawer; drawer giữ mở.
  - Thành công: đóng drawer, `TableNotice`, rồi `reload()`.
  - Không nhập hạn lệnh lúc tạo. Hạn nhập khi **Duyệt**.
  - Không còn visit nào: drawer hiện "Không có container nào đủ điều kiện tạo lệnh."
- **Xuất CSV**.

---

## 5. Tab Lệnh xuất hàng (đợt 1)

### 5.1 API `GET /release-orders`

Quyền vẫn là `release_order.read`. `status`, `consigneeId` và `referenceNumber` giữ nguyên; `referenceNumber` thêm trim.

| Tham số | Điều kiện Prisma |
|---|---|
| `containerNumber` | `items.some: { OR: [ { containerNumber contains }, { containerVisit.container.containerNumber contains } ] }` |
| `sortBy` | `createdAt` (mặc định, desc), `validUntil`, `authorizedAt`, `referenceNumber` |

- Giữ nguyên giới hạn portal: tài khoản CONSIGNEE/AGENT bị ép `consigneeId = actor.consigneeId`.
- `statusCounts` dùng **đúng `where` đã giới hạn** đó, bỏ điều kiện trạng thái.
- `statusCounts` nhóm theo `ReleaseOrderStatus`: PENDING, AUTHORIZED, FULFILLED, CANCELLED.
- Include vẫn dùng `RELEASE_ORDER_INCLUDE`.

### 5.2 Giao diện (`ReleaseOrdersView.tsx` viết lại)

- Tab: **Chờ duyệt** (PENDING, mặc định) · **Đã duyệt** · **Hoàn thành** (FULFILLED) · **Đã huỷ** · **Tất cả**.
- Cột và bộ lọc:

  | Cột | Bộ lọc | Sort |
  |---|---|---|
  | Số tham chiếu (null thì hiện 8 ký tự đầu của `id`, in hoa) | text `referenceNumber` | `referenceNumber` |
  | Chủ hàng (`consignee.name`) | select `consigneeId`, lấy từ `consignees` của AppContext | — |
  | Container | text `containerNumber` | — |
  | Đã khớp (vd "1/3") | — | — |
  | Hiệu lực đến (nhãn "Quá hạn") | — | `validUntil` |
  | Trạng thái | — | — |
  | Duyệt bởi (dòng 2: giờ duyệt) | — | `authorizedAt` |
  | Ngày tạo | — | `createdAt` |
  | Thao tác | — | — |

- Cột Chủ hàng **ẩn** khi người dùng có `consigneeId` (tài khoản portal), hoặc khi danh mục chủ hàng rỗng.
- Cột Container:
  - Số container của mỗi dòng hàng là `containerNumber ?? containerVisit.container.containerNumber`.
  - Hiển thị bằng `containerNumbersLabel` import từ `components/truck-visits/container-numbers.ts`: tối đa 2 số, sau đó "+n".
- Ô lọc `containerNumber` in hoa giá trị trước khi gọi `setFilter`, qua `normalizeReleaseOrderFilter` (§4.2).
- Đã khớp = số dòng hàng MATCHED / tổng số dòng hàng.
- Quá hạn: `isOverdue(status, validUntil)` với PENDING hoặc AUTHORIZED.
- `targetReleaseOrderId` theo §2.3.

### 5.3 Thao tác trên dòng (`releaseOrderActions(row, user)`)

| Trạng thái | Nút | Quyền | Hành động |
|---|---|---|---|
| PENDING | **Duyệt** | `release_order.authorize` | `ConfirmDialog`, rồi `releaseOrdersService.authorize(id)` (`PUT /:id/authorize`) |
| PENDING, AUTHORIZED | **Huỷ** | `release_order.authorize` | `ConfirmDialog` kiểu nguy hiểm, không có ô lý do vì API không nhận. Rồi `releaseOrdersService.cancel(id)` (`PUT /:id/cancel`) |
| mọi | **Xem** | `release_order.read` | Drawer chỉ đọc. Gồm: số tham chiếu, chủ hàng, hiệu lực, người duyệt, ghi chú, và bảng dòng hàng (số container + trạng thái **Đã khớp** / **Chờ** / **Đã huỷ**) |

Quyền **Huỷ** là `release_order.authorize`, khớp với controller.

### 5.4 Nút đầu bảng

- **+ Tạo lệnh xuất** (`release_order.create`) mở `ReleaseOrderCreateForm` trong `RowDrawer`:

  | Trường | Luật |
  |---|---|
  | Chủ hàng | Bắt buộc, chọn từ `consignees`. Tài khoản có `consigneeId` thì khoá sẵn giá trị đó. |
  | Số tham chiếu | Tuỳ chọn, ≤ 50 ký tự |
  | Hiệu lực đến | Tuỳ chọn, `datetime-local` giờ Việt Nam. Có nhập thì phải ở tương lai. |
  | Ghi chú | Tuỳ chọn, ≤ 2.000 ký tự |
  | Danh sách container | Ô nhiều dòng, mỗi dòng một số. Bắt buộc ít nhất 1 số. |

  - Hàm thuần `parseContainerLines(text)`, trả `{ numbers, errors }`:
    - Bỏ dòng trống, xoá khoảng trắng, in hoa.
    - Số sai ISO 6346 (`validateISO6346`) báo lỗi kèm số dòng.
    - Số trùng báo lỗi kèm số dòng.
  - Còn lỗi thì không gửi.
  - Gửi `releaseOrdersService.create({ consigneeId, referenceNumber?, validUntil?, notes?, items: numbers.map(n => ({ containerNumber: n })) })`.
  - Lỗi server hiện trong drawer; drawer giữ mở và giữ dữ liệu.
  - Thành công: đóng drawer, `TableNotice`, rồi `reload()`.
- **Xuất CSV**.

---

## 6. Tab Lệnh kho depot (đợt 2)

### 6.1 API `GET /depot-orders`

Quyền vẫn là `depot_order.read`. `status`, `shippingLineId` và `referenceNumber` giữ nguyên; `referenceNumber` thêm trim.

| Tham số | Điều kiện Prisma |
|---|---|
| `orderType` | `@IsEnum(WorkInstructionType)`, `orderType equals` |
| `sortBy` | `createdAt` (mặc định, desc), `dueDate`, `referenceNumber` |

- `statusCounts` nhóm theo `DepotOrderStatus`: DRAFT, ACTIVE, COMPLETED, CANCELLED.
- Include giữ nguyên (`shippingLine`, `_count.visits`).

### 6.2 Giao diện (`DepotOrdersView.tsx` viết lại)

- Tab: **Nháp** · **Đang thực hiện** (ACTIVE, mặc định) · **Hoàn thành** · **Đã huỷ** · **Tất cả**.
- Cột và bộ lọc:

  | Cột | Bộ lọc | Sort |
  |---|---|---|
  | Số tham chiếu (null thì hiện 8 ký tự đầu của `id`, in hoa) | text `referenceNumber` | `referenceNumber` |
  | Hãng tàu (`shippingLine.name`) | select `shippingLineId`, lấy từ `shippingLines` của AppContext | — |
  | Loại | select `orderType` | — |
  | Tiến độ (`_count.visits / quantity`) | — | — |
  | Hạn (nhãn "Quá hạn") | — | `dueDate` |
  | Trạng thái | — | — |
  | Ngày tạo | — | `createdAt` |
  | Thao tác | — | — |

- Nhãn loại giữ như view hiện tại:

  | Mã | Nhãn |
  |---|---|
  | MOVE | Di chuyển |
  | INSPECT | Giám định/Kiểm tra |
  | STRIP_STUFF | Rút/Đóng hàng |
  | REPAIR | Sửa chữa |
  | WASH | Vệ sinh |
  | SURVEY | Khảo sát |

- Quá hạn: `isOverdue(status, dueDate)` với DRAFT hoặc ACTIVE.

### 6.3 Thao tác trên dòng (`depotOrderActions(row, user)`)

| Trạng thái | Nút | Quyền | Hành động |
|---|---|---|---|
| DRAFT | **Kích hoạt** | `depot_order.manage` | `ConfirmDialog`, rồi `depotOrdersService.activate(id)` |
| DRAFT, ACTIVE | **Huỷ** | `depot_order.manage` | `ConfirmDialog` kiểu nguy hiểm, không có ô lý do, rồi `depotOrdersService.cancel(id)` |
| mọi | **Xem** | `depot_order.read` | Drawer chỉ đọc, gọi `findById` để lấy tối đa 50 visit. Gồm: thông tin lệnh, ghi chú, danh sách visit (số container, trạng thái visit) |

### 6.4 Nút đầu bảng

- **+ Tạo lệnh depot** (`depot_order.manage`) mở `DepotOrderCreateForm` trong `RowDrawer`:

  | Trường | Luật |
  |---|---|
  | Hãng tàu | Bắt buộc, chọn từ `shippingLines` |
  | Loại lệnh | Bắt buộc, 6 giá trị ở §6.2 |
  | Số lượng | Bắt buộc, số nguyên 1–10.000 |
  | Số tham chiếu | Tuỳ chọn, ≤ 50 ký tự |
  | Hạn | Tuỳ chọn, `datetime-local` giờ Việt Nam. Có nhập thì phải ở tương lai. |
  | Ghi chú | Tuỳ chọn, ≤ 2.000 ký tự |

  - Gửi `depotOrdersService.create(...)`.
  - Lỗi server hiện trong drawer.
  - Thành công: đóng drawer, `TableNotice`, rồi `reload()`.
- **Xuất CSV**.

---

## 7. Tab Manifest (đợt 3)

### 7.1 API `GET /manifests`

Quyền vẫn là `manifest.read`. `search`, `status`, `shippingLineId`, `etaFrom` và `etaTo` giữ nguyên.

| Tham số | Điều kiện Prisma |
|---|---|
| `manifestNo` | `manifestNo contains` |
| `vessel` | `OR [vesselName contains, voyageNo contains]` |
| `sortBy` | `createdAt` (mặc định, desc), `eta`, `manifestNo` |

- `OR` của `search` và `vessel` cùng nằm trong `AND: [...]`.
- `statusCounts` nhóm theo `ManifestStatus`: DRAFT, SUBMITTED, CANCELLED.
- Response vẫn đi qua `ManifestMapper.toManifestResponse` (có `masterBlCount`).

### 7.2 Giao diện (`ManifestsView.tsx` viết lại)

- Bỏ:
  - thẻ kiểm tra ISO 6346;
  - danh sách dạng thẻ;
  - cây MBL/HBL ở cột phải;
  - ba modal hiện có. Nội dung form chuyển vào drawer.
- Tab: **Nháp** (DRAFT, mặc định) · **Đã nộp** (SUBMITTED) · **Đã huỷ** · **Tất cả**.
- Cột và bộ lọc:

  | Cột | Bộ lọc | Sort |
  |---|---|---|
  | Số manifest | text `manifestNo` | `manifestNo` |
  | Tàu / Chuyến | text `vessel` | — |
  | Hãng tàu | select `shippingLineId` | — |
  | ETA | — | `eta` |
  | Cảng xếp → dỡ (`portOfLoading` → `portOfDischarge`) | — | — |
  | Số MBL (`masterBlCount`) | — | — |
  | Trạng thái | — | — |
  | Người tạo | — | — |
  | Ngày tạo | — | `createdAt` |
  | Thao tác | — | — |

### 7.3 Thao tác trên dòng (`manifestActions(row, user)`)

Thao tác ghi đi qua các hàm sẵn có của AppContext.

| Trạng thái | Nút | Quyền | Hành động |
|---|---|---|---|
| DRAFT | **Nộp** | `manifest.submit` | `ConfirmDialog`, rồi `submitManifest(id)` |
| DRAFT, SUBMITTED | **Huỷ** | `manifest.cancel` | `ConfirmDialog` kiểu nguy hiểm, không có ô lý do (endpoint không nhận body), rồi `cancelManifest(id, '')` |
| mọi | **Xem** | `manifest.read` | Mở `ManifestDetail` (§7.4) |

### 7.4 `ManifestDetail` (drawer)

- Đầu drawer hiện thông tin manifest.
- Bên dưới là **cây MBL → HBL**:
  - Mỗi MBL hiện số MBL, hãng tàu và số HBL.
  - Mỗi HBL hiện số HBL, số kiện, trọng lượng, chủ hàng, đại lý thông quan và mô tả hàng.
- Dữ liệu cây lấy qua hàm đọc mới `fetchManifestTree(manifestId)` trong `services/api/manifests.service.ts`:
  - Gọi `GET /manifests/:id/master-bls?pageSize=200`.
  - Sau đó gọi song song `GET /manifests/:id/master-bls/:mblId/house-bls?pageSize=200` cho từng MBL.
- Tải lỗi: hiện thông báo trong drawer kèm nút **Thử lại**.
- Khi manifest còn DRAFT và người dùng có `manifest.update`, drawer hiện thêm hai nút:
  - **+ Master BL** ở đầu cây.
  - **+ House BL** ở từng MBL.
- Hai nút này mở form **ngay trong drawer**, thay cho phần cây, không mở modal chồng. Form có nút Huỷ để quay lại cây.
  - Form Master BL gồm số MBL (in hoa) và hãng tàu. Gọi `addMasterBl(manifestId, mblNumber, shippingLineName)`.
  - Form House BL gồm số HBL, chủ hàng, đại lý thông quan, mô tả hàng, trọng lượng (kg) và số kiện. Gọi `addHouseBl(manifestId, mblId, payload)`. Chủ hàng và đại lý là ô chọn lấy từ danh mục của AppContext, như modal cũ. `idFor` nhận cả id lẫn tên.
  - Trường và luật giữ như modal hiện có.
  - Thành công: quay lại cây, tải lại cây, bảng `reload()` để cập nhật Số MBL.
  - Lỗi: hiện trong form.

### 7.5 Nút đầu bảng

- **+ Tạo manifest** (`manifest.create`) mở form tạo trong `RowDrawer`. Trường và giá trị mặc định giữ như modal hiện có:
  - Tàu, chuyến, hãng tàu, ETA.
  - POL, mặc định `VNSGN (Cát Lái)`.
  - POD, mặc định `VNICD (ICD Hưng Yên)`.
  - Gọi `addManifest(...)`. Thành công: đóng drawer, `TableNotice`, rồi `reload()`.
- **Xuất CSV**.
- AppContext vẫn tải `manifests` kèm MBL/HBL như cũ, vì tab Container và các form khác còn dùng.

---

## 8. Xử lý lỗi

| Tình huống | Hành vi |
|---|---|
| Tải bảng bị 403 | Khung bảng hiện "Bạn không có quyền xem mục này." |
| Tải bảng lỗi mạng / 5xx | Khung bảng hiện thông báo kèm nút **Thử lại** |
| Response cũ về sau response mới | Bỏ qua (khung bảng sẵn có) |
| Tham số URL sai | Quay về mặc định (khung bảng sẵn có) |
| `sortBy` ngoài whitelist gửi thẳng tới API | 400 theo validation sẵn có; web không bao giờ gửi giá trị như vậy |
| Thao tác trên dòng lỗi (409/400) | `TableNotice` đỏ với thông báo của server; dòng giữ nguyên; `reload()` |
| Trạng thái dòng đã đổi ở máy khác | Server trả lỗi nghiệp vụ (vd `NOT_DRAFT`, `DEPOT_ORDER_INVALID_STATE`); xử lý như dòng trên |
| Form tạo trong drawer lỗi server (vd `ACTIVE_ORDER_EXISTS`, `MANIFEST_NOT_SUBMITTED`) | Thông báo hiện trong drawer; drawer giữ mở và giữ dữ liệu đã nhập |
| Kiểm tra ở web không đạt (số container sai ISO 6346 hoặc trùng, hạn không ở tương lai, số lượng ngoài 1–10.000) | Báo dưới ô nhập; không gọi API |
| Cây MBL/HBL tải lỗi | Thông báo trong drawer kèm **Thử lại** |
| `targetReleaseOrderId` trả 404 | `TableNotice` "Không tìm thấy lệnh xuất hàng."; bảng vẫn hiện bình thường |

---

## 9. Kiểm thử, dữ liệu demo, quy trình

### 9.1 API (Jest, mock Prisma theo kiểu các spec sẵn có)

Với mỗi endpoint trong 4 endpoint:
- Mỗi tham số lọc mới tạo đúng `where`, kể cả khi có `OR` của `search` (Lệnh di chuyển, Manifest).
- `statusCounts` gọi `groupBy` với `where` **không có** trạng thái. Trạng thái không có bản ghi trả `0`; `ALL` bằng tổng.
- `sortBy` hợp lệ cho ra đúng `orderBy` kèm `id`. Không truyền thì giữ `createdAt desc`.
- Luôn có điều kiện site.
- DTO từ chối `sortBy` ngoài danh sách và chuỗi lọc dài quá 50 ký tự.

Riêng từng endpoint:
- Lệnh xuất hàng: tài khoản portal vẫn bị ép `consigneeId`, ở cả `findMany` lẫn `groupBy`. Lọc `containerNumber` khớp cả `items.containerNumber` lẫn số container của visit.
- Lệnh depot: DTO từ chối `orderType` lạ.

### 9.2 Web (node:test qua tsx)

- **Hàm thuần:**
  - `movementOrderActions`, `releaseOrderActions`, `depotOrderActions`, `manifestActions`: đúng nút theo trạng thái và quyền; nút **Tạo chuyến xe** ẩn khi lệnh quá hạn.
  - Các mapper dòng:
    - đọc `consignee.name` / `shippingLine.name`, không trả UUID;
    - số container của dòng hàng lấy `containerNumber ?? containerVisit.container.containerNumber`;
    - "Đã khớp" đúng tỉ số;
    - số tham chiếu rỗng thì dùng 8 ký tự đầu của `id`.
  - `isOverdue`, `parseContainerLines`, `validateISO6346` (sau khi chuyển file).
  - Hàm kiểm tra của các form tạo: Lệnh xuất hàng, Lệnh depot, Manifest, MBL, HBL.
  - `row-tone.ts`: các trạng thái mới.
- **Render (`renderToStaticMarkup`):**
  - `ConfirmDialog` với `type: 'datetime-local'` và với `validate` trả lỗi.
  - Không truyền hai trường mới thì markup giống trước.
- Mỗi đợt chạy hết test web và test API của các module bị sửa.

### 9.3 Typecheck

- `pnpm --filter @icd/api typecheck` và `pnpm --filter @icd/web typecheck` phải sạch.
- Ngoại lệ: lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`.

### 9.4 Dữ liệu demo

Mỗi đợt có một script trong `D:\tmp\orders-demo\`:
- Đăng nhập bằng tài khoản admin lấy từ `.env`, không in ra.
- Gọi **API thật** theo đúng luồng nghiệp vụ, không ghi thẳng vào DB.

| Đợt | Dữ liệu tạo |
|---|---|
| 1 | Lệnh di chuyển ở DRAFT, AUTHORIZED và CANCELLED. Một lệnh AUTHORIZED có hạn ngắn (vài phút) để thấy nhãn "Quá hạn". Lệnh xuất hàng ở PENDING (một lệnh có hiệu lực ngắn), AUTHORIZED và CANCELLED. |
| 2 | Lệnh depot ở DRAFT, ACTIVE (vài loại khác nhau) và CANCELLED. |
| 3 | Manifest DRAFT có MBL/HBL, một manifest SUBMITTED và một manifest CANCELLED. |

- Các tab sau sẽ trống, vì chưa có đường nào đặt trạng thái đó: **Hết hạn** của Lệnh di chuyển, **Hoàn thành** của Lệnh xuất hàng (chỉ có khi gate-out), và **Hoàn thành** của Lệnh depot.
- Script chỉ chạy khi người dùng đồng ý.
- Nếu API từ chối vì thiếu dữ liệu nền (vd không có visit PENDING thuộc manifest đã nộp), script dừng và báo rõ bước bị thiếu. Script không tự chèn dữ liệu.

### 9.5 Quy trình mỗi đợt

1. Viết plan đợt: `docs/superpowers/plans/2026-12-13-orders-phase-N.md`.
2. Triển khai trong worktree, chạy §9.1–§9.3.
3. Xuất patch: `docs/superpowers/patches/2026-12-13-orders-phase-N.patch`.
4. Người dùng đồng ý thì áp vào main, rồi chạy lại test và typecheck ở main.
5. Chạy script demo (nếu được đồng ý), mở web main cổng 5174 và tự đăng nhập để người dùng xem.

Thứ tự áp patch:
- Patch Lệnh đợt 1 phải áp **sau** patch Cổng đợt 1, vì cần khung bảng.
- Nếu patch Cổng đợt 2/3 cũng sửa `row-tone.ts` hoặc `ConfirmDialog.tsx`, thì gộp lúc áp. Cả hai bên chỉ thêm, không sửa dòng sẵn có.

Không commit, không migration, không seed lại.

---

## 10. Hạn chế đã biết & việc tiếp theo (ngoài phạm vi)

| Vấn đề | Ảnh hưởng | Hướng xử lý sau |
|---|---|---|
| Không có job chuyển lệnh di chuyển sang EXPIRED | Tab **Hết hạn** trống. Lệnh quá hạn vẫn nằm ở Nháp/Đã duyệt, kèm nhãn "Quá hạn". | Job định kỳ hoặc chuyển trạng thái khi đọc. Cần spec riêng. |
| Lệnh depot không có đường nào sang COMPLETED; `linkContainerVisit` chưa có nơi gọi | Tab **Hoàn thành** trống; tiến độ luôn là 0/n | Spec riêng cho luồng gắn container và hoàn tất lệnh depot |
| ~~`findMany` của Lệnh xuất hàng bỏ bộ lọc khi tài khoản portal có `consigneeId` null~~ | **Đã sửa ngày 2026-12-16.** Tài khoản CONSIGNEE/AGENT thiếu `consigneeId` nhận 403 `CUSTOMER_SCOPE_NOT_CONFIGURED` ở cả `findMany` lẫn `findById`. `findById` của tài khoản portal còn lọc theo chủ hàng, nên lệnh của chủ hàng khác trả 404. | Không còn việc cần làm |
| ~~Guard quyền toàn cục (`modules/auth/guards/permissions.guard.ts`) trả 403 `CUSTOMER_SCOPE_NOT_CONFIGURED` cho mọi tài khoản chỉ có vai trò CONSIGNEE/AGENT, kể cả tài khoản đã liên kết `consigneeId`~~ | **Đã sửa ngày 2026-12-16.** Guard dùng danh sách cho phép. Tài khoản khách thuần chưa liên kết `consigneeId` vẫn nhận 403 `CUSTOMER_SCOPE_NOT_CONFIGURED`. Tài khoản đã liên kết chỉ gọi được endpoint gắn `@CustomerScoped()` (GET `/portal/containers`, `/portal/invoices`, `/portal/release-orders`; POST `/portal/release-orders`; GET `/release-orders`, `/release-orders/:id`; POST `/release-orders`) và vẫn phải có quyền tương ứng. Mọi endpoint khác trả 403 `AUTH_PERMISSION_DENIED`, kể cả khi admin cấp thêm quyền cho vai trò khách. Tạo lệnh xuất từ chối `containerVisitId` ở ICD khác hoặc không thuộc chủ hàng của khách (`RELEASE_ORDER_CONTAINER_NOT_FOUND`). Web chỉ mở các route và tab tương ứng; khách chưa liên kết chỉ thấy cổng khách hàng kèm hướng dẫn liên hệ quản trị viên. Cổng khách tự khoá theo chủ hàng của tài khoản. `customer-scoped-endpoints.spec.ts` ghim danh sách endpoint và chặn gắn `@CustomerScoped()` cho cả class. Tài khoản lai (vai trò nội bộ + CONSIGNEE/AGENT) qua được guard như nhân viên, nhưng service portal và lệnh xuất vẫn khoá theo chủ hàng của tài khoản (hạn chế hơn, không lộ dữ liệu). Generator `audit/tools/sync-web-read-permissions.mjs` sinh `CUSTOMER_SCOPED_ROUTES` và `canReadRoute` của web từ `@CustomerScoped()` (đặt ở method hoặc class), và dừng báo lỗi khi guard thôi đọc `CUSTOMER_SCOPED_KEY`. | Muốn mở thêm endpoint cho khách (container, bàn giao…): lọc theo `actor.consigneeId` trong service trước, rồi gắn `@CustomerScoped()` lên từng handler, cập nhật spec ghim, rồi chạy `node audit/tools/sync-web-read-permissions.mjs` ở thư mục gốc để sinh lại `apps/web/src/services/read-permissions.ts`. |
| `cancelManifest` của AppContext gửi `{ reason }` nhưng endpoint không nhận body | Lý do huỷ manifest bị mất (đây là lý do form mới bỏ ô lý do) | Thêm body cho endpoint nếu nghiệp vụ cần lưu lý do |
