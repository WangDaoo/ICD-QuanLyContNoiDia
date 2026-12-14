# Thiết kế: Sơ đồ bãi dạng lưới kiểu ContPark + container 40/45ft chiếm 2 bay

> Ngày: 2026-12-11
> Nhánh đích: main checkout (`D:\Project\Đồ Án 4 +Mobile\icd-management`). File soạn trong worktree `bypass-auth-login-bb9019` vì hook chặn phiên này ghi vào main. Khi triển khai, chép spec/plan sang main.
> Trạng thái: thiết kế đã duyệt 3 phần (Phần 1 luật backend, Phần 2 giao diện lưới, Phần 3 dữ liệu cũ/kiểm thử/phạm vi). File để untracked, chưa commit.
> Bản quyền: chỉ dựng lại **bố cục** lưới "Storage zone → Section → Row × Tier × Position" của ContPark. Không dùng mã, hình ảnh, logo hay bảng màu của ContPark. Màu lấy theo Tailwind và `yard-model.ts` của dự án.
> Spec liên quan: `2026-12-10-yard-inventory-contpark-design.md` (4 tab trang Bãi, API tồn bãi). Spec này thay phần thân tab **Sơ đồ** (`MAP`).

---

## 1. Mục tiêu & phạm vi

### 1.1 Mục tiêu

1. Tab Sơ đồ bãi là **lưới**: nhóm theo khu bãi, mỗi block là một bảng. Hàng là Row → Tầng (tầng cao ở trên), cột là Bay.
2. Ô trống màu xanh lá. Ô có container được tô màu, ghi số container và cỡ 20'/40'/45'.
3. Container 40/45ft **chiếm 2 bay liền nhau**. Ô của nó trải 2 cột trên lưới, và backend chặn mọi thao tác đặt container khác vào bay bị chiếm.
4. Không đổi schema, không migration.

### 1.2 Ngoài phạm vi

- Giao diện app mobile. API vẫn chặn xếp sai, nên mobile vẫn an toàn. Danh sách slot trên mobile sẽ thấy bay phụ có trạng thái `OCCUPIED` nhưng không có `currentContainer`.
- Luật chồng tầng (đặt container lên trên container 40ft, chiều cao chồng).
- Bản đồ vệ tinh, chế độ 3D, trình chỉnh sửa layout bãi.
- Slot lỗi `C-01-01-1` nằm cạnh `C-1-1-1` ở Block C (dữ liệu cũ).
- Tự động sửa dữ liệu chồng ô đang có trong DB.
- Cho chọn bay phụ khi xếp tay trên web (web chỉ coi bay phụ là đã có container; việc kiểm tra bay kế tiếp do API làm).

---

## 2. Luật "dấu chân" (footprint)

### 2.1 Định nghĩa

- **Cỡ container** lấy từ `Container.size` (`ContainerSize`):

  | `size` | Số bay chiếm (`span`) |
  |---|---|
  | `SIZE_20` | 1 |
  | `SIZE_40`, `SIZE_45` | 2 |

- **Bay đầu (anchor)**: slot ghi trong `container_location_log` (`endedAt = null`). Mỗi container vẫn chỉ có **một** log vị trí. Không đổi cách lưu.
- **Bay phụ (partner)** của slot `S`: slot `P` thoả cả 4 điều kiện:
  - `P.yardBlockId === S.yardBlockId`;
  - `P.rowNo === S.rowNo` (so chuỗi y hệt);
  - `P.tierNo === S.tierNo` (so chuỗi y hệt);
  - `Number(P.bayNo) === Number(S.bayNo) + 1`.

  Nếu `bayNo` của `S` không phải số nguyên (`Number.isInteger(Number(bayNo))` sai) thì **không có bay phụ**. Nếu có nhiều slot thoả (dữ liệu lỗi kiểu `"2"` và `"02"`), lấy slot có `bayNo` đứng đầu theo thứ tự chuỗi tăng dần.
- **Dấu chân** của container ở anchor `S`:
  - 20ft: `{S}`.
  - 40/45ft: `{S, P}` khi có `P`. Không có `P` thì chỉ `{S}`, kèm cờ lỗi `NO_PARTNER_BAY` (dữ liệu cũ).
- **Người chiếm slot** (occupant) có 2 vai:
  - `ANCHOR`: container có log ngay tại slot này.
  - `COVERED`: container 40/45ft có anchor ở bay trước, đang chiếm slot này làm bay phụ.
- **Chồng ô** (`OVERLAP`): một slot có từ 2 occupant trở lên. Chỉ xảy ra với dữ liệu cũ, vì luật mới chặn từ đầu.

### 2.2 Luật kiểm tra khi đặt container `V` (cỡ `size`) vào slot đích `T`

Bỏ qua mọi occupant là chính `V` (`ignoreVisitId = V`). Nhờ vậy, khi đảo chuyển, dấu chân cũ của `V` không chặn vị trí mới, và một container 40ft dịch sang 1 bay vẫn hợp lệ.

| # | Điều kiện | Blocker |
|---|---|---|
| 1 | `T` có occupant vai `ANCHOR` (khác `V`) | `YARD_SLOT_OCCUPIED` (đã có) |
| 2 | `T` có occupant vai `COVERED` (khác `V`) | `YARD_SLOT_COVERED` (mới) |
| 3 | `span = 2` và không có bay phụ `P` | `YARD_PARTNER_BAY_MISSING` (mới) |
| 4 | `span = 2`, có `P`, nhưng `P` có occupant khác `V` | `YARD_PARTNER_BAY_UNAVAILABLE`, lý do "đang có container" |
| 5 | `span = 2`, có `P`, nhưng `P.operational = false` | `YARD_PARTNER_BAY_UNAVAILABLE`, lý do "ngưng dùng" |
| 6 | `span = 2`, có `P`, nhưng `P.supportedContainerType` khác null và khác loại container | `YARD_PARTNER_BAY_UNAVAILABLE`, lý do "không nhận loại container" |

- Block của `P` chính là block của `T`, nên điều kiện block đang hoạt động đã được kiểm tra sẵn.
- Điện lạnh (`reeferPower`) và tải trọng tối đa (`maxWeight`) **chỉ kiểm tra ở anchor**, như hiện tại.
- Các blocker cũ (`VISIT_NOT_IN_YARD`, `LOCATION_ALREADY_ASSIGNED`, `BLOCK_NOT_OPERATIONAL`, `SLOT_NOT_OPERATIONAL`, `CONTAINER_TYPE_UNSUPPORTED`, `REEFER_POWER_REQUIRED`, `MAX_WEIGHT_EXCEEDED`) và cảnh báo `YARD_CONTAINER_WEIGHT_UNKNOWN` giữ nguyên.

Câu thông báo (tiếng Việt, đặt trong policy):

- `YARD_SLOT_COVERED`: `Vị trí đang bị container {containerNumber} (40/45ft) ở bay trước chiếm.`
- `YARD_PARTNER_BAY_MISSING`: `Container 40/45ft cần bay kế tiếp cùng Row/Tầng nhưng block không có bay này.`
- `YARD_PARTNER_BAY_UNAVAILABLE`: `Bay kế tiếp {slotCode} {lý do}.`, với lý do là `đang có container`, `đang ngưng dùng` hoặc `không nhận container loại {type}`.

### 2.3 Khoá chống tranh chấp

Tập slot cần khoá khi đặt `V` vào `T`: **bay trước của `T`** (slot có `bayNo = T.bayNo − 1`, cùng block/row/tier, nếu có) + `T` + **bay phụ `P`** (nếu `span = 2` và có `P`). Khoá bằng `SELECT … FOR UPDATE` theo thứ tự **id tăng dần**, rồi mới đọc occupant. Hai giao dịch có dấu chân giao nhau sẽ khoá chung ít nhất một slot nên phải chạy lần lượt. Thứ tự id cố định thì không bị deadlock.

---

## 3. Thay đổi API (`apps/api`)

### 3.1 File

| File | Thay đổi |
|---|---|
| `src/modules/yard/utils/yard-footprint.util.ts` | **Mới.** Hàm thuần, không phụ thuộc Prisma (mục 3.2) |
| `src/modules/yard/utils/yard-footprint.util.spec.ts` | **Mới.** Test hàm thuần |
| `src/modules/yard/services/yard-footprint.service.ts` | **Mới.** Đọc DB: slot + vị trí đang hoạt động, khoá slot (mục 3.3) |
| `src/modules/yard/constants/yard-error-codes.constants.ts` | Thêm `SLOT_COVERED`, `PARTNER_BAY_MISSING`, `PARTNER_BAY_UNAVAILABLE` |
| `src/modules/yard/policies/yard-assignment.policy.ts` | Thêm input tuỳ chọn `footprint` (mục 3.4) |
| `src/modules/yard/policies/yard-movement.policy.ts` | `YardMovementSlotContext` thêm `footprint` tuỳ chọn, truyền xuống policy xếp vị trí |
| `src/modules/yard/services/yard-assignment.service.ts` | `checkSlot` + `assign` dùng footprint (mục 3.5) |
| `src/modules/yard/services/yard-movement.service.ts` | `requestMovement` + `completeMovement` dùng footprint (mục 3.6) |
| `src/modules/yard/recommendation/yard-recommendation.service.ts` | Lọc ứng viên theo footprint, sửa lỗi `OR` (mục 3.7) |
| `src/modules/yard/services/yard-catalog.service.ts` | `findSlots` trả thêm trường footprint (mục 3.8) |
| `src/modules/yard/services/yard-inventory-query.service.ts` | `summary.occupied` đếm cả bay phụ (mục 3.9) |
| `src/modules/reports/services/yard-inventory-report.service.ts` | `occupiedSlots` đếm cả bay phụ (mục 3.10) |
| `src/modules/yard/yard.module.ts` | Đăng ký `YardFootprintService` |
| `prisma/seed/seed.ts` | Đổi vị trí container 40ft, sửa điều kiện bỏ qua (mục 3.11) |

### 3.2 `yard-footprint.util.ts` (hàm thuần)

```ts
export type FootprintContainerSize = 'SIZE_20' | 'SIZE_40' | 'SIZE_45';

export interface FootprintSlot {
  id: string;
  yardBlockId: string;
  rowNo: string;
  bayNo: string;
  tierNo: string;
  slotCode: string | null;
  operational: boolean;
  supportedContainerType: string | null;
}

export interface ActivePlacement {
  containerVisitId: string;
  containerNumber: string;
  containerSize: FootprintContainerSize;
  yardSlotId: string; // anchor
}

export interface SlotOccupant {
  role: 'ANCHOR' | 'COVERED';
  containerVisitId: string;
  containerNumber: string;
  containerSize: FootprintContainerSize;
  anchorSlotId: string;
}

export type SpanIssue = 'OVERLAP' | 'NO_PARTNER_BAY';

export interface OccupancyMap {
  occupantsBySlotId: Map<string, SlotOccupant[]>;
  /** Slot có vấn đề footprint: chồng ô, hoặc anchor 40/45ft thiếu bay phụ / có bay phụ bị chồng. */
  spanIssueBySlotId: Map<string, SpanIssue>;
}

export function baySpan(size: FootprintContainerSize): 1 | 2;
export function findPartnerSlot(anchor: FootprintSlot, slots: readonly FootprintSlot[]): FootprintSlot | null;
export function findPreviousBaySlot(target: FootprintSlot, slots: readonly FootprintSlot[]): FootprintSlot | null;
export function buildOccupancyMap(slots: readonly FootprintSlot[], placements: readonly ActivePlacement[]): OccupancyMap;
export function countOccupiedSlots(occupancy: OccupancyMap): number; // số slot có ≥ 1 occupant
export function footprintLockSlotIds(target: FootprintSlot, size: FootprintContainerSize, slots: readonly FootprintSlot[]): string[]; // mục 2.3, id tăng dần

export type PartnerBayStatus = 'NOT_NEEDED' | 'OK' | 'MISSING' | 'OCCUPIED' | 'NOT_OPERATIONAL' | 'TYPE_UNSUPPORTED';

export interface FootprintCheck {
  occupiedBy: SlotOccupant | null; // ANCHOR khác ignoreVisitId tại target
  coveredBy: SlotOccupant | null; // COVERED khác ignoreVisitId tại target
  partnerStatus: PartnerBayStatus;
  partnerSlot: FootprintSlot | null;
}

export function checkFootprint(params: {
  target: FootprintSlot;
  containerSize: FootprintContainerSize;
  containerType: string; // so với supportedContainerType của bay phụ
  slots: readonly FootprintSlot[];
  occupancy: OccupancyMap;
  ignoreVisitId?: string;
}): FootprintCheck;
```

Quy tắc của `spanIssueBySlotId`:

- Slot có ≥ 2 occupant → `OVERLAP`.
- Anchor của container 40/45ft mà bay phụ có ≥ 2 occupant → anchor đó cũng là `OVERLAP` (để cả 2 ô trên lưới cùng hiện cảnh báo).
- Anchor của container 40/45ft không có bay phụ → `NO_PARTNER_BAY`.

`partnerStatus` ưu tiên theo thứ tự `MISSING > OCCUPIED > NOT_OPERATIONAL > TYPE_UNSUPPORTED`. Với `span = 1`, giá trị là `NOT_NEEDED`.

### 3.3 `YardFootprintService`

```ts
@Injectable()
export class YardFootprintService {
  /** Slot + vị trí đang hoạt động của các block chỉ định (hoặc cả ICD nếu không truyền blockIds). */
  loadSnapshot(db: Prisma.TransactionClient | PrismaService, icdId: string, blockIds?: string[]):
    Promise<{ slots: FootprintSlot[]; placements: ActivePlacement[] }>;
  /** Khoá FOR UPDATE các slot theo id tăng dần (chỉ slot thuộc icdId). */
  lockSlots(tx: Prisma.TransactionClient, icdId: string, slotIds: string[]): Promise<void>;
}
```

- `placements` đọc từ `containerLocationLog` với `endedAt: null` và `yardSlot.yardBlock.icdId = icdId` (+ `yardBlockId in blockIds` nếu có), lấy `containerVisit.container.{containerNumber,size}`.
- Không ghi dữ liệu, không audit (RULES: query không đổi dữ liệu).

### 3.4 Policy xếp vị trí

`CheckYardAssignmentInput` thêm trường **tuỳ chọn** `footprint?: FootprintCheck`. Test cũ không truyền trường này vẫn chạy như trước.

- Khi có `footprint`, các blocker #2–#6 ở mục 2.2 được thêm sau blocker `SLOT_OCCUPIED`.
- `slotOccupied` vẫn do service tính, nhưng từ `footprint.occupiedBy !== null`, không đọc thẳng log nữa.

### 3.5 Xếp vị trí (`checkSlot`, `assign`)

- Đọc thêm `container.size` trong `getVisitContextOrThrow`.
- `checkSlot`: `loadSnapshot(prisma, icdId, [slot.yardBlockId])`, rồi `buildOccupancyMap`, rồi `checkFootprint` (với `ignoreVisitId = visitId`), rồi truyền vào policy.
- `assign`, trong transaction:
  1. Khoá visit như hiện tại.
  2. Đọc slot đích kèm block (chưa khoá).
  3. Đọc slot của block đó.
  4. Tính `footprintLockSlotIds` và gọi `lockSlots`. Bước này **thay** câu khoá một slot hiện có.
  5. Đọc snapshot trong `tx`, rồi `checkFootprint`, rồi gọi policy và `assertAssignmentAllowed`.
  6. Tạo log tại anchor như cũ.

### 3.6 Đảo chuyển (`requestMovement`, `completeMovement`)

- `requestMovement`:
  - Sau khi đọc `toSlot`, khoá theo `footprintLockSlotIds(toSlot, size)`. Tập này thay câu khoá một slot `toSlot` hiện có.
  - Đọc snapshot block đích, `checkFootprint` với `ignoreVisitId = visit.id`, truyền `footprint` vào `toSlot` context.
  - `isOccupied = footprint.occupiedBy !== null`.
- `completeMovement`:
  - Tập khoá = `{fromSlotId} ∪ footprintLockSlotIds(toSlot, size)`, sắp id tăng dần. Tập này thay vòng khoá `[from, to]` hiện có. Muốn tính được tập này, trước khi khoá phải đọc `toSlot` và các slot trong block của nó (đọc không khoá).
  - Kiểm tra lại footprint giống `requestMovement`.
  - Kiểm tra `SAME_LOCATION` (đích trùng anchor hiện tại) giữ nguyên.

### 3.7 Gợi ý vị trí

- Sửa lỗi có sẵn: `where` đang có **hai khoá `OR`**. Khi biết trọng lượng, khoá `OR` thứ hai (maxWeight) ghi đè khoá thứ nhất (supportedContainerType), nên có thể gợi ý slot không nhận loại container. Chuyển cả hai vào `AND: [{ OR: [...] }, { OR: [...] }]`.
- Truy vấn ứng viên tăng `take` từ 50 lên 200 và giữ điều kiện `locationLogs: { none: { endedAt: null } }`.
- Sau truy vấn: lấy snapshot các block có ứng viên, chạy `checkFootprint` cho từng ứng viên. Chỉ giữ ứng viên không có `occupiedBy`, không có `coveredBy` và `partnerStatus ∈ {NOT_NEEDED, OK}`. Sau đó cắt còn 50, giữ thứ tự cũ, rồi gửi cho ML rerank như hiện tại.

### 3.8 `GET /yard/slots` (`findSlots`)

Sau khi lấy trang slot: `loadSnapshot(prisma, icdId, <các yardBlockId có trong trang>)`, rồi `buildOccupancyMap`. Footprint tính trên **toàn bộ block**, không chỉ trong trang. Mỗi phần tử trả thêm hoặc đổi:

```ts
{
  // ... các trường cũ
  status: 'MAINTENANCE' | 'OCCUPIED' | 'AVAILABLE',   // OCCUPIED khi có ANCHOR hoặc COVERED
  currentContainer: {                                   // chỉ khi có ANCHOR (như cũ)
    containerVisitId, containerNumber, startedAt,
    containerSize: 'SIZE_20' | 'SIZE_40' | 'SIZE_45',   // mới
  } | null,
  coveredBy: {                                          // mới: COVERED đầu tiên (nếu có)
    containerVisitId, containerNumber, containerSize,
    anchorSlotId, anchorSlotCode,
  } | null,
  spanIssue: 'OVERLAP' | 'NO_PARTNER_BAY' | null,       // mới
}
```

- `currentContainer` **chỉ** dành cho anchor. `live-view.mapper.ts` tìm vị trí container qua `currentContainer.containerVisitId`, nên không được gán container vào bay phụ.
- `GET /yard/blocks` trả nguyên model `YardBlock`, đã có sẵn `zoneId`. Không cần đổi.

### 3.9 Tồn bãi (`GET /yard/inventory`)

`summary.occupied` = `countOccupiedSlots(buildOccupancyMap(snapshot cả ICD))`, nên container 40ft tính 2 slot. `utilizationPct` tính lại từ giá trị này. `capacity` và các trường khác giữ nguyên. Dòng tồn bãi vẫn hiện vị trí anchor.

### 3.10 Báo cáo tồn bãi

`summary.occupiedSlots` / `availableSlots` / `occupancyRate` dùng số slot có occupant, tính bằng hàm thuần `buildOccupancyMap` + `countOccupiedSlots`. Report đọc slot và log bằng truy vấn riêng của nó, như hiện tại. `byBlock` và `byContainerType` vẫn đếm theo container.

### 3.11 Seed (`prisma/seed/seed.ts`)

Mỗi block seed có Row 1–2, Bay 1–3, Tầng 1–2. Đổi các vị trí sau để container 40ft không chồng nhau và không nằm ở bay cuối:

| Cũ | Mới | Ghi chú |
|---|---|---|
| `A-01-01-1` (40) | giữ | bay phụ `A-01-02-1` |
| `A-01-02-1` (40) | `A-02-01-1` | bay phụ `A-02-02-1` |
| `A-01-03-1` (40) | `A-01-01-2` | tầng 2, bay phụ `A-01-02-2` |
| `D-01-01-1` (40 reefer) | giữ | bay phụ `D-01-02-1` |
| `D-01-02-1` (40 reefer) | `D-02-01-1` | bay phụ `D-02-02-1` |
| `C-01-01-1` (20), `C-01-02-1` (40), `B-01-01-1` (20), `B-01-02-1` (20) | giữ | `C-01-02-1` có bay phụ `C-01-03-1` |

**Bắt buộc sửa điều kiện bỏ qua**: hiện seed chỉ bỏ qua khi container đã có log **đúng slot đó** (`containerVisitId + yardSlotId + endedAt null`). Phải đổi thành bỏ qua khi container đã có **bất kỳ** log nào đang hoạt động (`containerVisitId + endedAt null`). Nếu không, chạy lại seed trên DB cũ sẽ tạo vị trí thứ hai cho cùng container. Đồng thời bỏ qua khi không tìm thấy slot theo `slotCode` (hiện `slot` có thể `undefined`).

**Không chạy seed trên DB hiện tại** khi chưa có lời đồng ý của người dùng.

---

## 4. Thay đổi web (`apps/web`)

### 4.1 Kiểu dữ liệu & mapper

`apps/web/src/types.ts`:

```ts
export interface YardBlock { /* cũ */ zoneId?: string; }
export interface YardSlot {
  /* cũ (slot web gắn block qua blockCode) */
  occupiedContainerSize?: '20' | '40' | '45';
  coveredBy?: { visitId: string; containerNumber: string; anchorSlotId: string; anchorSlotCode: string; size: '20' | '40' | '45' };
  spanIssue?: 'OVERLAP' | 'NO_PARTNER_BAY';
}
```

`services/mappers/icd-view.mapper.ts`:

- `mapYardBlockDto`: đọc `zoneId`.
- `mapYardSlotDto`:
  - `occupiedByContainerId`: chuỗi `??` hiện có là `currentContainer.containerVisitId ?? currentContainer.id ?? occupiedByContainerId ?? containerVisitId`. Chèn `coveredBy.containerVisitId` ngay sau `currentContainer.id`. `occupiedByContainerNumber` chèn `coveredBy.containerNumber` ngay sau `currentContainer.containerNumber`.
  - Nhờ vậy, mọi chỗ đang dùng `occupiedByContainerId` (Dashboard, `YardAssignment`, `YardConfigPanel`, KPI) tự coi bay phụ là đã có container.
  - `occupiedContainerSize` lấy từ `currentContainer.containerSize`, hoặc `coveredBy.containerSize` nếu không có anchor. Quy đổi `SIZE_20 → '20'`, `SIZE_40 → '40'`, `SIZE_45 → '45'`.
  - `coveredBy` và `spanIssue` map thẳng.

### 4.2 Mô hình lưới (hàm thuần) `components/yard/yard-grid-model.ts` (mới)

```ts
export type GridCell =
  | { kind: 'SLOT'; slot: YardSlot; colSpan: 1 | 2 }
  | { kind: 'MISSING'; bayNo: string }
  | { kind: 'MERGED' }; // bị gộp vào ô anchor bên trái, không render

export interface BlockGrid {
  bays: string[]; // tăng dần theo collator số
  rows: Array<{ rowNo: string; tiers: Array<{ tierNo: string; cells: GridCell[] }> }>; // row tăng dần, tier giảm dần
}

export function buildBlockGrid(slots: YardSlot[]): BlockGrid;
export function groupBlocksByZone(blocks: YardBlock[], zones: Array<{ id: string; name: string; colorHex?: string | null }>):
  Array<{ zoneId: string | null; name: string; colorHex: string | null; blocks: YardBlock[] }>;
```

- Dùng lại `getBlockGeometry` và `getSlotsAt` của `yard-model.ts`.
- Gộp ô: slot anchor có `occupiedContainerSize ∈ {'40','45'}`, `spanIssue` rỗng, và **cột kế tiếp** chứa slot có `coveredBy.anchorSlotId === anchor.id` thì anchor có `colSpan: 2` và ô kế là `MERGED`. Các trường hợp khác đều `colSpan: 1`. Một bay phụ không gộp được sẽ hiện như ô riêng.
- Một toạ độ có nhiều slot (dữ liệu lỗi): lấy slot đầu theo `slotCode`.
- Slot web gắn với block qua `slot.blockCode === block.blockCode`. Thẻ block lấy slot theo cách này.
- `groupBlocksByZone`: nhóm theo thứ tự tên khu, block trong nhóm xếp theo `blockCode`. Block không có `zoneId`, hoặc có `zoneId` không có trong danh sách khu, đưa vào nhóm `{ zoneId: null, name: 'Chưa phân khu' }` đặt cuối.

### 4.3 `YardSiteMap.tsx` (viết lại phần thân)

Props giữ nguyên: `onContainer`, `onAssign`, `onOperation`, `highlightSlotId`.

**Bỏ**: sơ đồ minh họa (cổng, đường nội bộ, block cards, kho CFS, khu kiểm tra), mục "Chi tiết Block", select tầng.

**Giữ**: `CriticalDataNotice kind="holds"`, 4 ô KPI (công thức cũ, tự tính cả bay phụ qua `occupiedByContainerId`), hộp thoại chi tiết vị trí cùng các nút thao tác và quyền, nút chuyển chế độ màu.

**Bố cục**:

1. Thanh công cụ:
   - select block (`aria-label="Lọc block"`, "Tất cả block" + từng block);
   - ô tìm kiếm (giữ `aria-label="Tìm vị trí hoặc container trên bản đồ"` như hiện tại);
   - nút chuyển chế độ màu (`Theo trạng thái` mặc định, `Theo loại vị trí`);
   - chú thích màu theo chế độ.
2. Mỗi nhóm khu là một tiêu đề, gồm chấm màu `colorHex` (hoặc xám) và tên khu.
3. Mỗi block là một thẻ:
   - tiêu đề `Block X` + `{số slot có container}/{số slot} vị trí · {%}`;
   - bảng CSS grid `grid-template-columns: 56px repeat(<số bay>, minmax(64px, 1fr))`, cuộn ngang khi hẹp;
   - hàng tiêu đề là `Tầng | Bay 01 …`;
   - mỗi Row có một dòng nhãn `Row 01` trải hết bảng, rồi các dòng tầng từ cao xuống thấp.
4. Danh sách khu bãi lấy qua `yardZonesService.list()`, giống `YardInventoryGrid`. Nếu lỗi (ví dụ không có quyền `yard.configure`), danh sách khu rỗng và mọi block vào "Chưa phân khu".

**Ô**:

- `SLOT` là một `<button>`, `grid-column: span {colSpan}`. Thuộc tính:
  - `data-slot-id`;
  - `data-color-key`;
  - `data-span={colSpan}`;
  - `data-highlighted` khi là ô được làm nổi;
  - `aria-label`: `Vị trí {slotCode}, {nhãn màu}{, container {số} {cỡ}'}{, bị chiếm bởi container ở {anchorSlotCode}}{, chồng ô}`.
- Nội dung ô có container: số container, rồi dòng nhỏ `{cỡ}'`. Ô trống có điện lạnh hiện icon `Zap`. Ô ngưng dùng ghi `Ngưng dùng`.
- `spanIssue = 'OVERLAP'`: viền đỏ 2px + nhãn `⚠ Chồng ô`. `spanIssue = 'NO_PARTNER_BAY'`: viền đỏ + nhãn `⚠ Thiếu bay`.
- Bay phụ không gộp được: ghi `↤ {anchorSlotCode}`.
- `MISSING` là ô viền nét đứt `—`, không bấm được. `MERGED` không render.
- Tìm kiếm: ô không khớp (`slotCode` hoặc số container, không phân biệt hoa thường, bỏ khoảng trắng) có `opacity: 0.28`.
- Hold chưa xác minh (holds chưa tải xong) giữ cách hiển thị cũ.

**Làm nổi từ Tồn bãi** (`highlightSlotId`):

- Đặt bộ lọc block thành block của slot đó.
- Ô có `ring-2 ring-amber-500 ring-offset-2` + `data-highlighted="true"`, rồi `scrollIntoView({ block: 'center' })` một lần cho mỗi `highlightSlotId`. Dùng lại cơ chế `handledHighlight` ref.
- Nếu slot là `MERGED` thì làm nổi ô anchor đang chứa nó.

**Hộp thoại** (`role="dialog"`, `aria-label="Chi tiết vị trí {slotCode}"`): như cũ, thêm 2 trường hợp.

- Bay phụ: dòng `Bị chiếm bởi container {số} ({cỡ}') đặt tại {anchorSlotCode}`. Các nút thao tác (Hồ sơ, Đảo chuyển, Đặt lịch, Giám định) dùng container đó. Ẩn nút "Xếp container vào vị trí".
- `spanIssue`:
  - `OVERLAP`: hộp cảnh báo đỏ `Chồng ô: vị trí này đang bị 2 container cùng chiếm. Tạo lệnh đảo chuyển để dời một container.`
  - `NO_PARTNER_BAY`: `Container 40/45ft đang ở bay cuối, thiếu bay kế tiếp. Tạo lệnh đảo chuyển để dời container.`

### 4.4 Màu (`yard-model.ts`)

Viết lại `YARD_PALETTE` thành **2 danh sách riêng**: bỏ `...SLOT_PALETTE` trong `STATE`. Khoá và nhãn tiếng Việt giữ như cũ (trừ nhãn ghi "mới"). Mỗi ô ghi `nền / chữ / viền`:

| Khoá | `STATE` (mặc định) | `SLOT` |
|---|---|---|
| `empty` | `#86EFAC / #14532D / #4ADE80` | `#86EFAC / #14532D / #4ADE80` |
| `reefer` | `#86EFAC / #14532D / #4ADE80` (màu như trống, ô có ⚡), nhãn mới `Trống – có điện lạnh` | `#5EEAD4 / #134E4A / #2DD4BF` |
| `maintenance` | `#94A3B8 / #0F172A / #64748B` | `#94A3B8 / #0F172A / #64748B` |
| `occupied` | `#93C5FD / #1E3A8A / #60A5FA`, nhãn mới `Có container (chưa rõ trạng thái)` | `#3B82F6 / #FFFFFF / #2563EB` |
| `in-yard` | `#3B82F6 / #FFFFFF / #2563EB` | — |
| `hold` | `#EF4444 / #FFFFFF / #DC2626` | — |
| `unverified` | `#E2E8F0 / #334155 / #94A3B8` | — |
| `inspection` | `#FACC15 / #713F12 / #EAB308` | — |
| `gate-pass` | `#8B5CF6 / #FFFFFF / #7C3AED` | — |
| `stripped` | `#F97316 / #FFFFFF / #EA580C` | — |

- Logic chọn khoá trong `getSlotAppearance` giữ nguyên, chỉ đổi màu. Bay phụ dùng cùng `occupiedByContainerId`, nên cùng màu với anchor.
- `legendForMode` vẫn trả `YARD_PALETTE[mode]`.
- Sửa các assert mã màu trong `yard-model.test.ts` (`#F8FAFC`, `#06B6D4`, `#64748B`, `#2563EB`, `#16A34A`, `#DC2626`, `#EAB308`, `#7C3AED`) sang mã mới.

### 4.5 Nơi khác trên web

- `yard-operation-form.ts` › `findMovementDestinations`: cho phép slot có `coveredBy.visitId === visit.id`, để container 40ft dịch 1 bay được. Vẫn loại slot có `occupiedByContainerId` của container khác.
- `YardAssignment.tsx`: không đổi logic. Bay phụ có `occupiedByContainerId` nên hiện "Vị trí đang có container.". API trả blocker bay kế tiếp khi bấm "Kiểm tra".
- `YardView.tsx`: không đổi (banner vàng, nút "Chọn vị trí thủ công", truyền `highlightSlotId`).

---

## 5. Dữ liệu chồng ô đang có

- DB dev hiện có Block A (bay 1–3, tầng 1) và Block D (bay 1–2) mang container 40ft sát nhau, nên sau khi triển khai sẽ hiện `⚠ Chồng ô` hoặc `⚠ Thiếu bay`.
- Không tự sửa dữ liệu. Người dùng tạo lệnh đảo chuyển. Container đang chồng ô vẫn đảo chuyển được, vì luật ở mục 2.2 bỏ qua chính nó và chỉ kiểm tra bay đích.
- Xếp mới hoặc đảo chuyển **vào** một ô đang chồng ô vẫn bị chặn, vì ô đó đã có occupant.

---

## 6. Kiểm thử

### 6.1 API (`pnpm --filter @icd/api test -- <path>`, `pnpm --filter @icd/api typecheck`)

- `yard-footprint.util.spec.ts`:
  - `baySpan`;
  - tìm bay phụ: bay số, bay không phải số, khác row/tier/block, trùng `"2"`/`"02"`;
  - `buildOccupancyMap`: 20ft, 40ft, 40ft bay cuối → `NO_PARTNER_BAY`, chồng ô → `OVERLAP` ở cả anchor và bay phụ;
  - `checkFootprint`: đủ 6 blocker ở mục 2.2, `ignoreVisitId` (40ft dịch 1 bay hợp lệ);
  - `footprintLockSlotIds`: có hoặc không có bay trước, bay phụ, thứ tự id.
- `yard-assignment.service.spec.ts`:
  - 20ft vào bay phụ của 40ft → `YARD_SLOT_COVERED`;
  - 40ft vào bay cuối → `YARD_PARTNER_BAY_MISSING`;
  - 40ft khi bay kế có container → `YARD_PARTNER_BAY_UNAVAILABLE`;
  - `assign` khoá slot theo thứ tự id tăng dần.
- `yard-movement.service.spec.ts`:
  - 40ft dịch sang bay kế là hợp lệ;
  - đích là bay phụ của container khác → bị chặn khi tạo lệnh và khi hoàn tất.
- `yard-recommendation.service.spec.ts`:
  - loại ứng viên bị chiếm hoặc thiếu bay phụ;
  - điều kiện loại container và trọng lượng cùng áp dụng (lỗi `OR`).
- `services/yard-catalog.service.spec.ts` (file mới): `coveredBy`, `currentContainer.containerSize`, `spanIssue`, `status = OCCUPIED` ở bay phụ khi anchor nằm ngoài trang.
- `yard/services/yard-inventory-query.service.spec.ts` và `reports/services/yard-inventory-report.service.spec.ts`: 1 container 40ft tính `occupied = 2` / `occupiedSlots = 2`. Expectation `occupiedSlots` toBe(1) ở dòng 78 của report spec phải cập nhật nếu dữ liệu mẫu là container 40ft.
- Test policy cũ không truyền `footprint` vẫn xanh.

### 6.2 Web (`pnpm exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` trong `apps/web`)

- `yard-grid-model.test.ts` (mới):
  - thứ tự bay/row/tier;
  - gộp 40ft;
  - không gộp khi có `spanIssue` hoặc cột kế không phải bay phụ;
  - ô `MISSING`;
  - nhóm khu và nhóm "Chưa phân khu".
- `services/mappers/yard-contract.test.ts` (thêm test vào file có sẵn): `coveredBy` → `occupiedByContainerId`, `occupiedContainerSize`, `spanIssue`, `mapYardBlockDto` đọc `zoneId`.
- `yard-operation-form.test.ts`: bay phụ của chính container được làm đích đảo chuyển; bay phụ của container khác thì không.
- `YardSiteMap.render.test.tsx` (viết lại):
  - render bảng theo block;
  - ô 40ft có `data-span="2"`;
  - nhãn `⚠ Chồng ô`;
  - `highlightSlotId` cho đúng một `data-highlighted="true"` + `ring-amber-500`;
  - không highlight thì không có `data-highlighted`;
  - chuyển chế độ màu đổi `data-color-key`;
  - lọc block.
- `yard-model.test.ts`, `YardView.render.test.tsx` vẫn xanh.
- Kiểu: `pnpm --filter @icd/web typecheck`.

### 6.3 Trình duyệt (sau khi bật Docker Desktop, `main-api` 3002, `main-web` 5174)

1. Tab Sơ đồ bãi hiện các block dạng bảng.
2. Ô 40ft trải 2 cột. Ô chồng ô hiện cảnh báo.
3. Bấm bay phụ thì hộp thoại hiện container ở anchor.
4. Từ Tồn bãi bấm "Xem sơ đồ" thì ô được làm nổi.
5. Không lỗi console.
6. Không gửi form thay đổi dữ liệu khi chưa được người dùng cho phép.

---

## 7. Ràng buộc triển khai

- Làm trong **main checkout**:
  - Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore`.
  - Không tạo worktree. Không `pnpm install`.
  - Không `prisma migrate reset` hay force-reset.
  - Không in nội dung `.env`.
- Không thêm phụ thuộc mới.
- Không chạy seed hay re-seed quyền khi người dùng chưa đồng ý.
- Không dừng dev server của phiên khác.
