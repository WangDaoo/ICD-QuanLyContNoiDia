# Trang Bãi kiểu ContPark — Plan 02: Web (lưới Tồn bãi, 4 tab, hộp thoại Xếp vị trí)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng lại trang Bãi của web theo bố cục ContPark. Trang có 4 tab: Tồn bãi, Sơ đồ bãi, Công việc trong bãi, Cấu hình bãi. Tab mặc định là lưới Tồn bãi, đọc `GET /api/yard/inventory` của plan 01. Thao tác trên từng dòng nối sang tab và hộp thoại sẵn có.

**Architecture:**
- **Dữ liệu:**
  - `types.ts` thêm kiểu Tồn bãi.
  - `yard-inventory.mapper.ts` chuẩn hoá JSON thô và chịu được trường thiếu.
  - `yardService.getInventory(query)` gọi endpoint.
- **Logic thuần** trong `yard-inventory-model.ts`: style theo trạng thái, định dạng vị trí và ngày, bộ lọc → query, sắp xếp, phân trang, cờ của dòng. Test bằng node:test.
- **`useYardInventory(reloadKey)`:** giữ bộ lọc, debounce ô tìm 300 ms, bỏ phản hồi cũ bằng số thứ tự yêu cầu.
- **`YardInventoryGrid`** là container (hook + quyền + danh sách khu vực). Nó bọc `YardInventoryGridView`, một component chỉ nhận props, để render test không cần mạng.
- **`YardConfigPanel`:** chuyển nguyên phần thân hai tab cũ "Danh sách Vị trí" và "Khu vực bãi" ra khỏi `YardView`.
- **`YardSiteMap`:** thêm prop `highlightSlotId`.
- **`YardView`:** chỉ còn điều phối 4 tab, hộp thoại Xếp vị trí (`YardAssignment` + `useYardDialogFocus`), `ContainerInspector` và deep link.
- Không thêm package. Không đổi API ngoài endpoint của plan 01.

**Tech Stack:**
- React 19, Vite, Tailwind v4, lucide-react; TypeScript `strict`.
- Test: `node:test` chạy qua `tsx`.
- Render test dùng `renderToStaticMarkup` từ `react-dom/server`: effect không chạy và không gọi mạng.

**Spec:** `docs/superpowers/specs/2026-12-10-yard-inventory-contpark-design.md` (§2, §4, §5.2, §5.3).

**Plan trước:** `2026-12-10-yard-inventory-01-api.md`. Làm plan 01 trước. Test của Task 1–6 không gọi mạng; chỉ Task 7 Step 4 (kiểm tra trên trình duyệt) thật sự cần endpoint.

---

## 0. Môi trường và lệnh

**Nơi chạy**
- Mọi lệnh chạy ở **main checkout** `D:\Project\Đồ Án 4 +Mobile\icd-management`, nhánh `feat/logistics-interface-refresh`.
- Đường dẫn file trong plan tính từ `apps/web/`, trừ khi ghi rõ khác.

**Addendum X-1**
- Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore`. Không tạo worktree. Không `pnpm install`.
- Không `prisma migrate reset` hay force-reset. Không in nội dung `.env`.
- Bước **Checkpoint** thay cho bước Commit: chạy test + typecheck liên quan, rồi ghi danh sách file đã đổi.

**Lệnh dùng xuyên suốt**

| Mục đích | cwd | Lệnh | Kết quả mong đợi khi đạt |
|---|---|---|---|
| Chạy một file test | `apps/web` | `pnpm exec tsx --test <file>` | `ℹ pass N`, `ℹ fail 0` |
| Chạy mọi test web | `apps/web` | `pnpm exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"` | `ℹ fail 0` |
| Typecheck web | main checkout | `pnpm --filter @icd/web typecheck` | exit 0, không có dòng `error TS` |

**Ghi chú**
- `apps/web` không có script `test`; chạy `tsx` trực tiếp như bảng trên. `<file>` viết dạng `src/components/yard/X.test.ts`.
- `tsx` không kiểm kiểu khi chạy test. Lỗi kiểu chỉ lộ ra ở typecheck, nên Checkpoint nào cũng chạy typecheck.
- Thiếu module làm test FAIL với `Error [ERR_MODULE_NOT_FOUND]: Cannot find module ...` và `ℹ pass 0`.
- `renderToStaticMarkup` không chạy `useEffect`. Vì vậy component không gọi API trong test. HTML sinh ra có mấy điểm cần biết khi đọc regex trong test:
  - `'` thành `&#x27;`, `&` thành `&amp;`;
  - giữa hai đoạn text liền nhau có `<!-- -->`;
  - `disabled` thành `disabled=""`; `aria-pressed` boolean thành `"true"`/`"false"`.
- Quyền web kiểm bằng `hasWebPermission(user, code)` trong `src/services/permissions.ts` (`'*'` là mọi quyền). Dự án **không có** mã `yard.assign`; xếp vị trí dùng `yard.update`.
- Các file sẵn có mà plan sửa đều dùng CRLF. Sửa bằng Edit tool, giữ nguyên line ending. Khi Task 6 ghi đè cả file bằng Write tool, line ending nào cũng được; `tsx` và `tsc` đều chấp nhận.
- Web dev (cổng 5174) chạy Vite HMR; không cần khởi động lại khi sửa file.

---

## File Structure

**Tạo mới** (dưới `apps/web/src/`)

| File | Trách nhiệm |
|---|---|
| `services/mappers/yard-inventory.mapper.ts` | Chuẩn hoá JSON `GET /yard/inventory` thành `YardInventoryResponse`; `mapZoneOptions` cho ô chọn khu vực |
| `services/mappers/yard-inventory.mapper.test.ts` | Test mapper |
| `components/yard/yard-inventory.fixtures.ts` | Dữ liệu mẫu dùng chung cho test model và test lưới |
| `components/yard/yard-inventory-model.ts` | Hàm thuần: style trạng thái, định dạng, bộ lọc → query, sắp xếp, phân trang, cờ dòng |
| `components/yard/yard-inventory-model.test.ts` | Test hàm thuần |
| `components/yard/useYardInventory.ts` | Hook tải lưới: bộ lọc, debounce, bỏ phản hồi cũ |
| `components/yard/YardInventoryGrid.tsx` | `YardInventoryGrid` (container) + `YardInventoryGridView` (chỉ nhận props) |
| `components/yard/YardInventoryGrid.render.test.tsx` | Render test lưới |
| `components/yard/YardConfigPanel.tsx` | Tab Cấu hình bãi: "Block & vị trí" + "Khu vực bãi", chuyển từ `YardView` |
| `components/yard/YardConfigPanel.render.test.tsx` | Render test tab Cấu hình bãi |
| `components/yard/YardSiteMap.render.test.tsx` | Render test làm nổi vị trí trên sơ đồ |

**Sửa**

| File | Thay đổi |
|---|---|
| `types.ts` | Thêm kiểu Tồn bãi ở cuối file |
| `services/api/yard.service.ts` | Thêm `YardInventoryQuery` và `yardService.getInventory` |
| `components/yard/YardSiteMap.tsx` | Prop `highlightSlotId`: mở đúng block, viền amber, cuộn tới ô |
| `components/YardView.tsx` | Viết lại: 4 tab, hộp thoại Xếp vị trí, `ContainerInspector`, deep link |
| `components/yard/YardView.render.test.tsx` | Viết lại theo 4 tab mới |

**Thứ tự:** Task 1 → 2 → 3. Task 4 và 5 không phụ thuộc Task 2–3. Cả 1–5 phải xong trước Task 6, vì `YardView` mới import mọi thứ ở trên.

---

## Task 1: Kiểu dữ liệu, mapper và `yardService.getInventory`

**Files:**
- Modify: `src/types.ts` (thêm vào cuối file)
- Create: `src/services/mappers/yard-inventory.mapper.ts`
- Test: `src/services/mappers/yard-inventory.mapper.test.ts`
- Modify: `src/services/api/yard.service.ts`

- [ ] **Step 1: Thêm kiểu Tồn bãi vào cuối `src/types.ts`**

Kiểu khớp JSON của plan 01 (spec §3.4); mọi ngày là chuỗi ISO. `HoldType` (dòng 33) và `WorkflowStage` (import ở dòng 4) đã có sẵn trong file. Khối cuối file hiện là `export interface DepotOrderSummary { ... }`. Thêm đoạn sau vào ngay sau dấu `}` đóng khối đó, cách một dòng trống:

```ts
// ---- Tồn bãi (GET /yard/inventory) ----
export type YardInventoryRowStatus = 'HOLD' | 'ATTENTION' | 'READY' | 'AWAITING_SLOT';
export type YardInventorySortField = 'dwellDays' | 'location' | 'containerNumber';
export type YardInventoryWorkStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type YardInventoryHoldType = HoldType | 'INSPECTION';

export interface YardInventoryLocation {
  slotId: string;
  blockCode: string;
  zoneId: string | null;
  bayNo: string;
  rowNo: string;
  tierNo: string;
  slotCode: string | null;
  since: string;
}

export interface YardInventoryHold {
  id: string;
  source: 'OPERATIONAL' | 'INSPECTION';
  holdType: YardInventoryHoldType;
  reason: string | null;
}

export interface YardInventoryRow {
  visitId: string;
  containerNumber: string;
  isoCode: string;
  size: 'SIZE_20' | 'SIZE_40' | 'SIZE_45';
  type: 'DRY' | 'REEFER' | 'FLATRACK' | 'OPENTOP' | 'TANK';
  fullEmptyStatus: 'FULL' | 'EMPTY' | 'UNKNOWN' | 'BOTH';
  category: 'IMPORT' | 'EXPORT' | 'STORAGE';
  shippingLine: { id: string; scacCode: string; name: string } | null;
  consignee: { id: string; name: string } | null;
  location: YardInventoryLocation | null;
  gateInAt: string | null;
  dwellDays: number;
  freeDaysLimit: number;
  isOverstay: boolean;
  holds: YardInventoryHold[];
  openInspection: { id: string; status: YardInventoryWorkStatus } | null;
  repairStatus: YardInventoryWorkStatus | null;
  pendingMovement: { id: string; status: YardInventoryWorkStatus; toSlotCode: string | null } | null;
  pendingWorkCount: number;
  hasOpenTroubleCase: boolean;
  workflowStage: WorkflowStage | null;
  priorityFlag: boolean;
  rowStatus: YardInventoryRowStatus;
}

export interface YardInventorySummary {
  inYard: number;
  capacity: number;
  occupied: number;
  utilizationPct: number;
  onHold: number;
  overstay: number;
  awaitingSlot: number;
  pendingTasks: number;
}

export interface YardInventoryMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface YardInventoryResponse {
  items: YardInventoryRow[];
  meta: YardInventoryMeta;
  summary: YardInventorySummary;
}
```

- [ ] **Step 2: Viết test mapper (sẽ FAIL)**

Tạo `src/services/mappers/yard-inventory.mapper.test.ts`:

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { mapYardInventoryResponse, mapZoneOptions } from './yard-inventory.mapper';

const rawRow = {
  visitId: 'v1',
  containerNumber: 'MSCU1234567',
  isoCode: '22G1',
  size: 'SIZE_20',
  type: 'DRY',
  fullEmptyStatus: 'FULL',
  category: 'IMPORT',
  shippingLine: { id: 'sl1', scacCode: 'MSCU', name: 'MSC' },
  consignee: { id: 'c1', name: 'Chủ hàng A' },
  location: {
    slotId: 's1',
    blockCode: 'A',
    zoneId: 'z1',
    bayNo: '03',
    rowNo: '01',
    tierNo: '2',
    slotCode: 'A-01-03-2',
    since: '2026-12-01T03:00:00.000Z',
  },
  gateInAt: '2026-12-01T03:00:00.000Z',
  dwellDays: 9,
  freeDaysLimit: 7,
  isOverstay: true,
  holds: [
    { id: 'h1', source: 'OPERATIONAL', holdType: 'CUSTOMS', reason: 'Chờ thông quan' },
    { id: 'i1', source: 'INSPECTION', holdType: 'INSPECTION', reason: null },
  ],
  openInspection: { id: 'i1', status: 'IN_PROGRESS' },
  repairStatus: 'PENDING',
  pendingMovement: { id: 'm1', status: 'PENDING', toSlotCode: 'B-01-01-1' },
  pendingWorkCount: 2,
  hasOpenTroubleCase: true,
  workflowStage: 'IN_YARD',
  priorityFlag: true,
  rowStatus: 'HOLD',
};

const summary = {
  inYard: 26,
  capacity: 100,
  occupied: 24,
  utilizationPct: 24,
  onHold: 3,
  overstay: 4,
  awaitingSlot: 2,
  pendingTasks: 5,
};

test('maps a full inventory payload without losing fields', () => {
  const result = mapYardInventoryResponse({
    items: [rawRow],
    meta: { page: 2, pageSize: 25, total: 26, totalPages: 2 },
    summary,
  });
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0], rawRow);
  assert.deepEqual(result.meta, { page: 2, pageSize: 25, total: 26, totalPages: 2 });
  assert.deepEqual(result.summary, summary);
});

test('falls back safely on unknown enums, missing nested records and bad items', () => {
  const result = mapYardInventoryResponse({
    items: [
      {
        visitId: 'v2',
        containerNumber: 'TGHU0000002',
        size: 'SIZE_99',
        type: 'BOX',
        fullEmptyStatus: 'HALF',
        category: 'TRANSIT',
        shippingLine: { name: 'Không có id' },
        consignee: null,
        location: { blockCode: 'A' },
        holds: [{ id: 'h9', source: 'X', holdType: 'WHATEVER' }],
        openInspection: {},
        repairStatus: 'BROKEN',
        pendingMovement: { status: 'PENDING' },
        workflowStage: 'NOPE',
        rowStatus: 'SOMETHING',
      },
      { containerNumber: 'NO-VISIT-ID' },
      'not a record',
    ],
  });
  assert.equal(result.items.length, 1);
  const row = result.items[0];
  assert.ok(row);
  assert.equal(row.size, 'SIZE_20');
  assert.equal(row.type, 'DRY');
  assert.equal(row.fullEmptyStatus, 'UNKNOWN');
  assert.equal(row.category, 'STORAGE');
  assert.equal(row.rowStatus, 'ATTENTION');
  assert.deepEqual(row.holds, [{ id: 'h9', source: 'OPERATIONAL', holdType: 'OTHER', reason: null }]);
  assert.equal(row.shippingLine, null);
  assert.equal(row.consignee, null);
  assert.equal(row.location, null);
  assert.equal(row.openInspection, null);
  assert.equal(row.pendingMovement, null);
  assert.equal(row.repairStatus, null);
  assert.equal(row.workflowStage, null);
  assert.equal(row.gateInAt, null);
  assert.equal(row.dwellDays, 0);
  assert.equal(row.isOverstay, false);
  assert.deepEqual(result.meta, { page: 1, pageSize: 50, total: 1, totalPages: 0 });
  assert.equal(result.summary.inYard, 0);
});

test('mapZoneOptions accepts a bare list or a {data} envelope and drops entries without id', () => {
  const zones = [
    { id: 'z1', name: 'Khu nhập', code: 'IMP', zoneType: 'IMPORT' },
    { name: 'Không có id' },
  ];
  const expected = [{ id: 'z1', name: 'Khu nhập', code: 'IMP' }];
  assert.deepEqual(mapZoneOptions(zones), expected);
  assert.deepEqual(mapZoneOptions({ data: zones }), expected);
  assert.deepEqual(mapZoneOptions(null), []);
});
```

- [ ] **Step 3: Chạy test, xác nhận FAIL**

Run (cwd `apps/web`): `pnpm exec tsx --test src/services/mappers/yard-inventory.mapper.test.ts`
Expected: FAIL, `Cannot find module` trỏ tới `yard-inventory.mapper`.

- [ ] **Step 4: Viết mapper**

Mapper dùng lại helper `asRecord`, `asString`, … của `api-response.mapper.ts`. Trường thiếu hoặc sai kiểu sẽ về giá trị mặc định an toàn, không ném lỗi. `rowStatus` lạ thành `ATTENTION`. Dòng thiếu `visitId` bị bỏ.

Tạo `src/services/mappers/yard-inventory.mapper.ts`:

```ts
import type {
  YardInventoryHold,
  YardInventoryLocation,
  YardInventoryResponse,
  YardInventoryRow,
  YardInventoryRowStatus,
  YardInventoryWorkStatus,
} from '../../types';
import { toWorkflowStage } from '../workflow';
import {
  asBool,
  asEnum,
  asNumber,
  asOptionalString,
  asRecord,
  asRecords,
  asString,
  isRecord,
} from './api-response.mapper';

const SIZES: readonly YardInventoryRow['size'][] = ['SIZE_20', 'SIZE_40', 'SIZE_45'];
const TYPES: readonly YardInventoryRow['type'][] = ['DRY', 'REEFER', 'FLATRACK', 'OPENTOP', 'TANK'];
const FULL_EMPTY: readonly YardInventoryRow['fullEmptyStatus'][] = ['FULL', 'EMPTY', 'UNKNOWN', 'BOTH'];
const CATEGORIES: readonly YardInventoryRow['category'][] = ['IMPORT', 'EXPORT', 'STORAGE'];
const ROW_STATUSES: readonly YardInventoryRowStatus[] = ['HOLD', 'ATTENTION', 'READY', 'AWAITING_SLOT'];
const WORK_STATUSES: readonly YardInventoryWorkStatus[] = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const HOLD_SOURCES: readonly YardInventoryHold['source'][] = ['OPERATIONAL', 'INSPECTION'];
const HOLD_TYPES: readonly YardInventoryHold['holdType'][] = [
  'CUSTOMS',
  'SHIPPING_LINE',
  'DAMAGE',
  'SECURITY',
  'DOCUMENT',
  'OTHER',
  'INSPECTION',
];

function nullableString(value: unknown): string | null {
  return asOptionalString(value) ?? null;
}

function optionalWorkStatus(value: unknown): YardInventoryWorkStatus | null {
  return WORK_STATUSES.find((status) => status === value) ?? null;
}

function mapLocation(value: unknown): YardInventoryLocation | null {
  if (!isRecord(value)) return null;
  const slotId = asString(value.slotId);
  if (!slotId) return null;
  return {
    slotId,
    blockCode: asString(value.blockCode),
    zoneId: nullableString(value.zoneId),
    bayNo: asString(value.bayNo),
    rowNo: asString(value.rowNo),
    tierNo: asString(value.tierNo),
    slotCode: nullableString(value.slotCode),
    since: asString(value.since),
  };
}

function mapHold(value: Record<string, unknown>): YardInventoryHold {
  return {
    id: asString(value.id),
    source: asEnum(value.source, HOLD_SOURCES, 'OPERATIONAL'),
    holdType: asEnum(value.holdType, HOLD_TYPES, 'OTHER'),
    reason: nullableString(value.reason),
  };
}

export function mapYardInventoryRow(value: unknown): YardInventoryRow {
  const raw = asRecord(value);
  const shippingLine = asRecord(raw.shippingLine);
  const consignee = asRecord(raw.consignee);
  const inspection = asRecord(raw.openInspection);
  const movement = asRecord(raw.pendingMovement);
  return {
    visitId: asString(raw.visitId),
    containerNumber: asString(raw.containerNumber),
    isoCode: asString(raw.isoCode),
    size: asEnum(raw.size, SIZES, 'SIZE_20'),
    type: asEnum(raw.type, TYPES, 'DRY'),
    fullEmptyStatus: asEnum(raw.fullEmptyStatus, FULL_EMPTY, 'UNKNOWN'),
    category: asEnum(raw.category, CATEGORIES, 'STORAGE'),
    shippingLine: asString(shippingLine.id)
      ? {
          id: asString(shippingLine.id),
          scacCode: asString(shippingLine.scacCode),
          name: asString(shippingLine.name),
        }
      : null,
    consignee: asString(consignee.id)
      ? { id: asString(consignee.id), name: asString(consignee.name) }
      : null,
    location: mapLocation(raw.location),
    gateInAt: nullableString(raw.gateInAt),
    dwellDays: asNumber(raw.dwellDays),
    freeDaysLimit: asNumber(raw.freeDaysLimit),
    isOverstay: asBool(raw.isOverstay),
    holds: asRecords(raw.holds).map(mapHold),
    openInspection: asString(inspection.id)
      ? { id: asString(inspection.id), status: asEnum(inspection.status, WORK_STATUSES, 'PENDING') }
      : null,
    repairStatus: optionalWorkStatus(raw.repairStatus),
    pendingMovement: asString(movement.id)
      ? {
          id: asString(movement.id),
          status: asEnum(movement.status, WORK_STATUSES, 'PENDING'),
          toSlotCode: nullableString(movement.toSlotCode),
        }
      : null,
    pendingWorkCount: asNumber(raw.pendingWorkCount),
    hasOpenTroubleCase: asBool(raw.hasOpenTroubleCase),
    workflowStage: toWorkflowStage(raw.workflowStage),
    priorityFlag: asBool(raw.priorityFlag),
    rowStatus: asEnum(raw.rowStatus, ROW_STATUSES, 'ATTENTION'),
  };
}

export function mapYardInventoryResponse(value: unknown): YardInventoryResponse {
  const raw = asRecord(value);
  const items = asRecords(raw.items)
    .map(mapYardInventoryRow)
    .filter((row) => row.visitId !== '');
  const meta = asRecord(raw.meta);
  const summary = asRecord(raw.summary);
  return {
    items,
    meta: {
      page: asNumber(meta.page, 1),
      pageSize: asNumber(meta.pageSize, 50),
      total: asNumber(meta.total, items.length),
      totalPages: asNumber(meta.totalPages, 0),
    },
    summary: {
      inYard: asNumber(summary.inYard),
      capacity: asNumber(summary.capacity),
      occupied: asNumber(summary.occupied),
      utilizationPct: asNumber(summary.utilizationPct),
      onHold: asNumber(summary.onHold),
      overstay: asNumber(summary.overstay),
      awaitingSlot: asNumber(summary.awaitingSlot),
      pendingTasks: asNumber(summary.pendingTasks),
    },
  };
}

export interface YardZoneOption {
  id: string;
  name: string;
  code: string;
}

export function mapZoneOptions(value: unknown): YardZoneOption[] {
  const list = Array.isArray(value) ? value : asRecord(value).data;
  return asRecords(list)
    .map((zone) => ({ id: asString(zone.id), name: asString(zone.name), code: asString(zone.code) }))
    .filter((zone) => zone.id !== '');
}
```

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run (cwd `apps/web`): `pnpm exec tsx --test src/services/mappers/yard-inventory.mapper.test.ts`
Expected: `ℹ pass 3`, `ℹ fail 0`.

- [ ] **Step 6: Thêm `getInventory` vào `src/services/api/yard.service.ts`**

Bốn chỗ sửa bằng Edit tool. `getInventory` gửi nguyên `query`. Tham số rỗng đã được `buildInventoryQuery` (Task 2) bỏ đi, và axios cũng không gửi giá trị `undefined`.

**(a)** Import thêm ba kiểu mới (dòng 2).

Tìm:

```ts
import type { YardMovement, ContainerInspection, InYardBooking, ContainerType } from '../../types';
```

Thay bằng:

```ts
import type {
  YardMovement,
  ContainerInspection,
  InYardBooking,
  ContainerType,
  YardInventoryResponse,
  YardInventoryRowStatus,
  YardInventorySortField,
} from '../../types';
```

**(b)** Import mapper, ngay sau dòng import `./dto`.

Tìm:

```ts
import { responseRecord, viewList, type PaginationParams } from './dto';
```

Thay bằng:

```ts
import { responseRecord, viewList, type PaginationParams } from './dto';
import { mapYardInventoryResponse } from '../mappers/yard-inventory.mapper';
```

**(c)** Thêm `YardInventoryQuery` giữa `YardBookingQuery` và `RequestMovementPayload`.

Tìm:

```ts
  bookingType?: InYardBooking['bookingType'];
}
export interface RequestMovementPayload {
```

Thay bằng:

```ts
  bookingType?: InYardBooking['bookingType'];
}
export interface YardInventoryQuery {
  page?: number;
  pageSize?: number;
  sortBy?: YardInventorySortField;
  sortOrder?: 'asc' | 'desc';
  search?: string;
  blockCode?: string;
  zoneId?: string;
  status?: YardInventoryRowStatus;
  overstay?: boolean;
}
export interface RequestMovementPayload {
```

**(d)** Thêm `getInventory` sau `getBookings`, ở cuối object `yardService`.

Tìm:

```ts
  async getBookings(params?: YardBookingQuery) {
    return viewList('bookings', await apiClient.get<unknown>('/yard/bookings', { params }));
  },
};
```

Thay bằng:

```ts
  async getBookings(params?: YardBookingQuery) {
    return viewList('bookings', await apiClient.get<unknown>('/yard/bookings', { params }));
  },
  async getInventory(query: YardInventoryQuery = {}): Promise<YardInventoryResponse> {
    return mapYardInventoryResponse(
      responseRecord(await apiClient.get<unknown>('/yard/inventory', { params: query })),
    );
  },
};
```

- [ ] **Step 7: Checkpoint**

Run: `pnpm --filter @icd/web typecheck`
Expected: exit 0.
File đã đổi: `src/types.ts`, `src/services/mappers/yard-inventory.mapper.ts`, `src/services/mappers/yard-inventory.mapper.test.ts`, `src/services/api/yard.service.ts`.

---

## Task 2: Dữ liệu mẫu và hàm thuần `yard-inventory-model`

**Files:**
- Create: `src/components/yard/yard-inventory.fixtures.ts`
- Create: `src/components/yard/yard-inventory-model.ts`
- Test: `src/components/yard/yard-inventory-model.test.ts`

- [ ] **Step 1: Tạo dữ liệu mẫu dùng chung**

File này chỉ chứa dữ liệu mẫu cho test của Task 2 và Task 3, nên không có test riêng. `inventoryRow()` mặc định là một dòng READY, quá hạn, có vị trí `A-01-03-2`, vào bãi `2026-12-01T03:00:00.000Z`.

Tạo `src/components/yard/yard-inventory.fixtures.ts`:

```ts
import type { YardInventoryLocation, YardInventoryRow, YardInventorySummary } from '../../types';

// Dữ liệu mẫu dùng chung cho test lưới Tồn bãi. Không import file này từ mã chạy thật.
export const inventoryLocation: YardInventoryLocation = {
  slotId: 's1',
  blockCode: 'A',
  zoneId: null,
  bayNo: '03',
  rowNo: '01',
  tierNo: '2',
  slotCode: 'A-01-03-2',
  since: '2026-12-01T03:00:00.000Z',
};

export function inventoryRow(overrides: Partial<YardInventoryRow> = {}): YardInventoryRow {
  return {
    visitId: 'v1',
    containerNumber: 'MSCU1234567',
    isoCode: '22G1',
    size: 'SIZE_20',
    type: 'DRY',
    fullEmptyStatus: 'FULL',
    category: 'IMPORT',
    shippingLine: { id: 'sl1', scacCode: 'MSCU', name: 'MSC' },
    consignee: null,
    location: inventoryLocation,
    gateInAt: '2026-12-01T03:00:00.000Z',
    dwellDays: 9,
    freeDaysLimit: 7,
    isOverstay: true,
    holds: [],
    openInspection: null,
    repairStatus: null,
    pendingMovement: null,
    pendingWorkCount: 0,
    hasOpenTroubleCase: false,
    workflowStage: 'IN_YARD',
    priorityFlag: false,
    rowStatus: 'READY',
    ...overrides,
  };
}

export const inventorySummary: YardInventorySummary = {
  inYard: 3,
  capacity: 20,
  occupied: 2,
  utilizationPct: 10,
  onHold: 1,
  overstay: 1,
  awaitingSlot: 1,
  pendingTasks: 2,
};
```

- [ ] **Step 2: Viết test hàm thuần (sẽ FAIL)**

Tạo `src/components/yard/yard-inventory-model.test.ts`:

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_INVENTORY_FILTERS,
  INVENTORY_STATUS_ORDER,
  INVENTORY_STATUS_STYLE,
  applyInventoryFilter,
  buildInventoryQuery,
  clearInventoryFilters,
  describeInventoryContainer,
  formatInventoryDate,
  formatInventoryLocation,
  hasActiveInventoryFilter,
  inventoryPageRange,
  inventoryRowFlags,
  nextInventorySort,
} from './yard-inventory-model';
import { inventoryLocation, inventoryRow } from './yard-inventory.fixtures';

test('every row status has a label, a row tint, a left accent and a legend swatch', () => {
  assert.deepEqual([...INVENTORY_STATUS_ORDER], ['HOLD', 'ATTENTION', 'READY', 'AWAITING_SLOT']);
  assert.equal(INVENTORY_STATUS_STYLE.HOLD.rowClass, 'bg-red-50/60');
  assert.equal(INVENTORY_STATUS_STYLE.HOLD.accentClass, 'border-l-red-600');
  assert.equal(INVENTORY_STATUS_STYLE.ATTENTION.accentClass, 'border-l-yellow-500');
  assert.equal(INVENTORY_STATUS_STYLE.READY.rowClass, '');
  assert.equal(INVENTORY_STATUS_STYLE.READY.accentClass, 'border-l-green-600');
  assert.equal(INVENTORY_STATUS_STYLE.AWAITING_SLOT.label, 'Chờ xếp vị trí');
  for (const status of INVENTORY_STATUS_ORDER) {
    const style = INVENTORY_STATUS_STYLE[status];
    assert.ok(style.label && style.accentClass && style.badgeClass && style.swatchClass, status);
  }
});

test('formatInventoryLocation prefers slotCode, then block-row-bay-tier, else "Chưa xếp"', () => {
  assert.equal(formatInventoryLocation(inventoryLocation), 'A-01-03-2');
  assert.equal(formatInventoryLocation({ ...inventoryLocation, slotCode: null }), 'A-01-03-2');
  assert.equal(
    formatInventoryLocation({ ...inventoryLocation, slotCode: null, blockCode: 'B', tierNo: '4' }),
    'B-01-03-4',
  );
  assert.equal(formatInventoryLocation(null), 'Chưa xếp');
});

test('formatInventoryDate prints Vietnam local time and tolerates missing or bad values', () => {
  assert.equal(formatInventoryDate('2026-12-01T03:00:00.000Z'), '01/12/2026 10:00');
  assert.equal(formatInventoryDate('2026-12-31T17:30:00.000Z'), '01/01/2027 00:30');
  assert.equal(formatInventoryDate(null), '—');
  assert.equal(formatInventoryDate('not-a-date'), '—');
});

test('describeInventoryContainer gives size, type, full/empty and line in one line', () => {
  assert.equal(describeInventoryContainer(inventoryRow()), "20' DRY · F · MSCU");
  assert.equal(
    describeInventoryContainer(
      inventoryRow({ size: 'SIZE_40', type: 'REEFER', fullEmptyStatus: 'EMPTY', shippingLine: null }),
    ),
    "40' REEFER · E · —",
  );
});

test('buildInventoryQuery always sends paging and sorting, and only the filters that are set', () => {
  assert.deepEqual(buildInventoryQuery(DEFAULT_INVENTORY_FILTERS), {
    page: 1,
    pageSize: 50,
    sortBy: 'dwellDays',
    sortOrder: 'desc',
  });
  assert.deepEqual(
    buildInventoryQuery({
      ...DEFAULT_INVENTORY_FILTERS,
      search: '  MSCU12 ',
      blockCode: 'A',
      zoneId: 'z1',
      status: 'HOLD',
      overstay: true,
      sortBy: 'location',
      sortOrder: 'asc',
      page: 3,
      pageSize: 25,
    }),
    {
      page: 3,
      pageSize: 25,
      sortBy: 'location',
      sortOrder: 'asc',
      search: 'MSCU12',
      blockCode: 'A',
      zoneId: 'z1',
      status: 'HOLD',
      overstay: true,
    },
  );
});

test('changing a filter returns to page 1 unless the patch is a page change', () => {
  const onPage3 = { ...DEFAULT_INVENTORY_FILTERS, page: 3 };
  assert.equal(applyInventoryFilter(onPage3, { status: 'HOLD' }).page, 1);
  assert.equal(applyInventoryFilter(onPage3, { pageSize: 100 }).page, 1);
  assert.equal(applyInventoryFilter(onPage3, { page: 4 }).page, 4);
  assert.equal(applyInventoryFilter(onPage3, { status: 'HOLD' }).status, 'HOLD');
});

test('sorting toggles the same column and picks a natural first order for a new column', () => {
  const desc = nextInventorySort({ ...DEFAULT_INVENTORY_FILTERS, page: 2 }, 'dwellDays');
  assert.equal(desc.sortOrder, 'asc');
  assert.equal(desc.page, 1);
  const byLocation = nextInventorySort(DEFAULT_INVENTORY_FILTERS, 'location');
  assert.equal(byLocation.sortBy, 'location');
  assert.equal(byLocation.sortOrder, 'asc');
  const backToDwell = nextInventorySort(byLocation, 'dwellDays');
  assert.equal(backToDwell.sortOrder, 'desc');
});

test('clearing filters keeps sort and page size; active-filter check ignores them', () => {
  const busy = {
    ...DEFAULT_INVENTORY_FILTERS,
    search: 'MSCU',
    status: 'HOLD' as const,
    overstay: true,
    sortBy: 'location' as const,
    sortOrder: 'asc' as const,
    pageSize: 100,
    page: 4,
  };
  assert.equal(hasActiveInventoryFilter(busy), true);
  const cleared = clearInventoryFilters(busy);
  assert.deepEqual(cleared, {
    ...DEFAULT_INVENTORY_FILTERS,
    sortBy: 'location',
    sortOrder: 'asc',
    pageSize: 100,
  });
  assert.equal(hasActiveInventoryFilter(cleared), false);
  assert.equal(hasActiveInventoryFilter({ ...DEFAULT_INVENTORY_FILTERS, search: '   ' }), false);
});

test('inventoryPageRange reports the visible row numbers', () => {
  assert.deepEqual(inventoryPageRange(1, 50, 0), { from: 0, to: 0 });
  assert.deepEqual(inventoryPageRange(2, 25, 60), { from: 26, to: 50 });
  assert.deepEqual(inventoryPageRange(2, 50, 60), { from: 51, to: 60 });
});

test('inventoryRowFlags lists holds first, then trouble, work in progress and queue info', () => {
  const flags = inventoryRowFlags(
    inventoryRow({
      holds: [
        { id: 'h1', source: 'OPERATIONAL', holdType: 'CUSTOMS', reason: null },
        { id: 'i1', source: 'INSPECTION', holdType: 'INSPECTION', reason: null },
      ],
      hasOpenTroubleCase: true,
      openInspection: { id: 'i1', status: 'IN_PROGRESS' },
      repairStatus: 'PENDING',
      pendingMovement: { id: 'm1', status: 'PENDING', toSlotCode: 'B-01-01-1' },
      priorityFlag: true,
      pendingWorkCount: 2,
    }),
  );
  assert.deepEqual(
    flags.map((flag) => [flag.label, flag.tone]),
    [
      ['Hold hải quan', 'red'],
      ['Hold kiểm định', 'red'],
      ['Sự cố', 'red'],
      ['Đang kiểm định', 'amber'],
      ['Đang sửa chữa', 'amber'],
      ['Chờ di chuyển → B-01-01-1', 'blue'],
      ['Ưu tiên', 'slate'],
      ['2 việc chờ', 'slate'],
    ],
  );
  assert.equal(new Set(flags.map((flag) => flag.key)).size, flags.length);
});

test('inventoryRowFlags skips finished repairs and handles a move without a target', () => {
  const flags = inventoryRowFlags(
    inventoryRow({
      repairStatus: 'COMPLETED',
      pendingMovement: { id: 'm1', status: 'IN_PROGRESS', toSlotCode: null },
    }),
  );
  assert.deepEqual(
    flags.map((flag) => flag.label),
    ['Chờ di chuyển'],
  );
  assert.deepEqual(inventoryRowFlags(inventoryRow()), []);
});
```

- [ ] **Step 3: Chạy test, xác nhận FAIL**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/yard-inventory-model.test.ts`
Expected: FAIL, `Cannot find module` trỏ tới `yard-inventory-model`.

- [ ] **Step 4: Viết hàm thuần**

Một số điểm cần giữ đúng:
- `formatInventoryDate` cố định múi giờ `Asia/Ho_Chi_Minh` và định dạng `dd/mm/yyyy HH:MM`. Nhờ vậy test cho cùng kết quả trên mọi máy.
- `applyInventoryFilter` đưa trang về 1 mỗi khi đổi bộ lọc. Chỉ khi patch có `page` thì giữ trang đó.
- `buildInventoryQuery` bỏ chuỗi rỗng; `overstay` chỉ gửi khi `true`.
- `inventoryRowFlags` trả nhãn cho cột "Cờ / việc chờ", theo thứ tự: từng Hold (theo `holdType`), Sự cố, Đang kiểm định, Đang sửa chữa, Chờ di chuyển → `toSlotCode`, Ưu tiên, `N việc chờ`.

Tạo `src/components/yard/yard-inventory-model.ts`:

```ts
import type { YardInventoryQuery } from '../../services/api/yard.service';
import type {
  YardInventoryHoldType,
  YardInventoryLocation,
  YardInventoryRow,
  YardInventoryRowStatus,
  YardInventorySortField,
} from '../../types';

export interface InventoryStatusStyle {
  label: string;
  rowClass: string;
  accentClass: string;
  badgeClass: string;
  swatchClass: string;
}

export const INVENTORY_STATUS_ORDER: readonly YardInventoryRowStatus[] = [
  'HOLD',
  'ATTENTION',
  'READY',
  'AWAITING_SLOT',
];

export const INVENTORY_STATUS_STYLE: Record<YardInventoryRowStatus, InventoryStatusStyle> = {
  HOLD: {
    label: 'Hold',
    rowClass: 'bg-red-50/60',
    accentClass: 'border-l-red-600',
    badgeClass: 'bg-red-100 text-red-700',
    swatchClass: 'bg-red-600',
  },
  ATTENTION: {
    label: 'Cần chú ý',
    rowClass: 'bg-amber-50/60',
    accentClass: 'border-l-yellow-500',
    badgeClass: 'bg-amber-100 text-amber-800',
    swatchClass: 'bg-yellow-500',
  },
  READY: {
    label: 'Sẵn sàng',
    rowClass: '',
    accentClass: 'border-l-green-600',
    badgeClass: 'bg-green-100 text-green-700',
    swatchClass: 'bg-green-600',
  },
  AWAITING_SLOT: {
    label: 'Chờ xếp vị trí',
    rowClass: 'bg-slate-50',
    accentClass: 'border-l-slate-400',
    badgeClass: 'bg-slate-200 text-slate-700',
    swatchClass: 'bg-slate-400',
  },
};

export function formatInventoryLocation(location: YardInventoryLocation | null): string {
  if (!location) return 'Chưa xếp';
  return (
    location.slotCode ??
    [location.blockCode, location.rowNo, location.bayNo, location.tierNo].join('-')
  );
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatInventoryDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const parts: Record<string, string> = {};
  for (const part of DATE_FORMAT.formatToParts(date)) parts[part.type] = part.value;
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

const SIZE_LABEL: Record<YardInventoryRow['size'], string> = {
  SIZE_20: "20'",
  SIZE_40: "40'",
  SIZE_45: "45'",
};

const FULL_EMPTY_LABEL: Record<YardInventoryRow['fullEmptyStatus'], string> = {
  FULL: 'F',
  EMPTY: 'E',
  UNKNOWN: '?',
  BOTH: '?',
};

export function describeInventoryContainer(
  row: Pick<YardInventoryRow, 'size' | 'type' | 'fullEmptyStatus' | 'shippingLine'>,
): string {
  const scac = row.shippingLine?.scacCode || '—';
  return `${SIZE_LABEL[row.size]} ${row.type} · ${FULL_EMPTY_LABEL[row.fullEmptyStatus]} · ${scac}`;
}

export type InventoryStatusFilter = 'ALL' | YardInventoryRowStatus;

export interface YardInventoryFilters {
  search: string;
  blockCode: string;
  zoneId: string;
  status: InventoryStatusFilter;
  overstay: boolean;
  sortBy: YardInventorySortField;
  sortOrder: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

export const INVENTORY_PAGE_SIZES = [25, 50, 100] as const;

export const DEFAULT_INVENTORY_FILTERS: YardInventoryFilters = {
  search: '',
  blockCode: '',
  zoneId: '',
  status: 'ALL',
  overstay: false,
  sortBy: 'dwellDays',
  sortOrder: 'desc',
  page: 1,
  pageSize: 50,
};

export function buildInventoryQuery(filters: YardInventoryFilters): YardInventoryQuery {
  const query: YardInventoryQuery = {
    page: filters.page,
    pageSize: filters.pageSize,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
  };
  const search = filters.search.trim();
  if (search) query.search = search;
  if (filters.blockCode) query.blockCode = filters.blockCode;
  if (filters.zoneId) query.zoneId = filters.zoneId;
  if (filters.status !== 'ALL') query.status = filters.status;
  if (filters.overstay) query.overstay = true;
  return query;
}

export type InventoryFilterPatch = Partial<
  Pick<YardInventoryFilters, 'search' | 'blockCode' | 'zoneId' | 'status' | 'overstay' | 'page' | 'pageSize'>
>;

export function applyInventoryFilter(
  filters: YardInventoryFilters,
  patch: InventoryFilterPatch,
): YardInventoryFilters {
  return { ...filters, ...patch, page: patch.page ?? 1 };
}

export function nextInventorySort(
  filters: YardInventoryFilters,
  field: YardInventorySortField,
): YardInventoryFilters {
  if (filters.sortBy === field) {
    return { ...filters, sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc', page: 1 };
  }
  return { ...filters, sortBy: field, sortOrder: field === 'dwellDays' ? 'desc' : 'asc', page: 1 };
}

export function clearInventoryFilters(filters: YardInventoryFilters): YardInventoryFilters {
  return {
    ...DEFAULT_INVENTORY_FILTERS,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
    pageSize: filters.pageSize,
  };
}

export function hasActiveInventoryFilter(filters: YardInventoryFilters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.blockCode !== '' ||
    filters.zoneId !== '' ||
    filters.status !== 'ALL' ||
    filters.overstay
  );
}

export function inventoryPageRange(
  page: number,
  pageSize: number,
  total: number,
): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  return { from: (page - 1) * pageSize + 1, to: Math.min(total, page * pageSize) };
}

export type InventoryFlagTone = 'red' | 'amber' | 'blue' | 'slate';

export interface InventoryFlag {
  key: string;
  label: string;
  tone: InventoryFlagTone;
}

export const INVENTORY_FLAG_TONE_CLASS: Record<InventoryFlagTone, string> = {
  red: 'bg-red-100 text-red-700',
  amber: 'bg-amber-100 text-amber-800',
  blue: 'bg-blue-100 text-blue-700',
  slate: 'bg-slate-100 text-slate-700',
};

const HOLD_LABEL: Record<YardInventoryHoldType, string> = {
  CUSTOMS: 'Hold hải quan',
  SHIPPING_LINE: 'Hold hãng tàu',
  DAMAGE: 'Hold hư hỏng',
  SECURITY: 'Hold an ninh',
  DOCUMENT: 'Hold chứng từ',
  OTHER: 'Hold khác',
  INSPECTION: 'Hold kiểm định',
};

export function inventoryRowFlags(row: YardInventoryRow): InventoryFlag[] {
  const flags = row.holds.map(
    (hold): InventoryFlag => ({
      key: `hold-${hold.source}-${hold.id}`,
      label: HOLD_LABEL[hold.holdType],
      tone: 'red',
    }),
  );
  if (row.hasOpenTroubleCase) flags.push({ key: 'trouble', label: 'Sự cố', tone: 'red' });
  if (row.openInspection) flags.push({ key: 'inspection', label: 'Đang kiểm định', tone: 'amber' });
  if (row.repairStatus === 'PENDING' || row.repairStatus === 'IN_PROGRESS') {
    flags.push({ key: 'repair', label: 'Đang sửa chữa', tone: 'amber' });
  }
  if (row.pendingMovement) {
    const target = row.pendingMovement.toSlotCode;
    flags.push({
      key: 'movement',
      label: target ? `Chờ di chuyển → ${target}` : 'Chờ di chuyển',
      tone: 'blue',
    });
  }
  if (row.priorityFlag) flags.push({ key: 'priority', label: 'Ưu tiên', tone: 'slate' });
  if (row.pendingWorkCount > 0) {
    flags.push({ key: 'work', label: `${row.pendingWorkCount} việc chờ`, tone: 'slate' });
  }
  return flags;
}
```

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/yard-inventory-model.test.ts`
Expected: `ℹ pass 11`, `ℹ fail 0`.

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/web typecheck`
Expected: exit 0.
File đã đổi: `src/components/yard/yard-inventory.fixtures.ts`, `src/components/yard/yard-inventory-model.ts`, `src/components/yard/yard-inventory-model.test.ts`.

---

## Task 3: Hook `useYardInventory` và lưới `YardInventoryGrid`

**Files:**
- Create: `src/components/yard/useYardInventory.ts`
- Create: `src/components/yard/YardInventoryGrid.tsx`
- Test: `src/components/yard/YardInventoryGrid.render.test.tsx`

- [ ] **Step 1: Viết render test cho lưới (sẽ FAIL)**

Test dựng `YardInventoryGridView` trực tiếp với state và props giả, nên không cần `AppContext` hay mạng.

Tạo `src/components/yard/YardInventoryGrid.render.test.tsx`:

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { YardInventoryRow } from '../../types';
import { YardInventoryGridView, type YardInventoryGridViewProps } from './YardInventoryGrid';
import type { YardInventoryLoadState } from './useYardInventory';
import { DEFAULT_INVENTORY_FILTERS } from './yard-inventory-model';
import { inventoryRow, inventorySummary } from './yard-inventory.fixtures';

const rows: YardInventoryRow[] = [
  inventoryRow({
    visitId: 'v-hold',
    containerNumber: 'TGHU1111111',
    rowStatus: 'HOLD',
    holds: [{ id: 'h1', source: 'OPERATIONAL', holdType: 'CUSTOMS', reason: null }],
  }),
  inventoryRow({ visitId: 'v-ready', containerNumber: 'MSCU2222222', isOverstay: false, dwellDays: 2 }),
  inventoryRow({
    visitId: 'v-await',
    containerNumber: 'OOLU3333333',
    rowStatus: 'AWAITING_SLOT',
    location: null,
    isOverstay: false,
    dwellDays: 0,
  }),
];

function ready(items: YardInventoryRow[] = rows): YardInventoryLoadState {
  return {
    status: 'ready',
    refreshing: false,
    data: {
      items,
      meta: { page: 1, pageSize: 50, total: items.length, totalPages: items.length ? 1 : 0 },
      summary: inventorySummary,
    },
  };
}

const noop = () => {};

function render(overrides: Partial<YardInventoryGridViewProps> = {}) {
  const props: YardInventoryGridViewProps = {
    state: ready(),
    filters: DEFAULT_INVENTORY_FILTERS,
    searchInput: '',
    blocks: [{ id: 'a', blockCode: 'A' }],
    zones: [{ id: 'z1', name: 'Khu nhập', code: 'IMP' }],
    permissions: { move: true, inspect: true, assign: true },
    onSearchInput: noop,
    onFilter: noop,
    onSort: noop,
    onClear: noop,
    onRefresh: noop,
    onOpenContainer: noop,
    onMove: noop,
    onInspect: noop,
    onAssign: noop,
    onShowOnMap: noop,
    ...overrides,
  };
  return renderToStaticMarkup(<YardInventoryGridView {...props} />);
}

test('shows KPI tiles, filter controls and the sortable column headers', () => {
  const html = render();
  for (const label of ['Đang trong bãi', 'Lấp đầy', 'Đang Hold', 'Quá hạn lưu', 'Chờ xếp vị trí', 'Việc đang chờ']) {
    assert.match(html, new RegExp(label));
  }
  assert.match(html, />10%</);
  assert.match(html, />2\/20 vị trí</);
  assert.match(html, /aria-label="Tìm số container"/);
  assert.match(html, /aria-label="Lọc theo block"/);
  assert.match(html, />Block A</);
  assert.match(html, />IMP · Khu nhập</);
  assert.match(html, /role="group" aria-label="Lọc trạng thái"/);
  for (const column of ['Container', 'Vị trí', 'Ngày vào', 'Lưu bãi', 'Cờ / việc chờ', 'Thao tác']) {
    assert.match(html, new RegExp(`${column}`));
  }
  assert.match(html, /aria-sort="descending"/);
  assert.equal((html.match(/aria-sort="none"/g) ?? []).length, 2);
});

test('colours each row by status and shows location, date, dwell and flags', () => {
  const html = render();
  assert.match(html, /<tr[^>]*data-visit-id="v-hold"[^>]*class="[^"]*bg-red-50\/60/);
  assert.match(html, /data-row-status="HOLD"/);
  assert.match(html, /border-l-red-600/);
  assert.match(html, /border-l-green-600/);
  assert.match(html, /border-l-slate-400/);
  assert.match(html, />A-01-03-2</);
  assert.match(html, />01\/12\/2026 10:00</);
  assert.match(html, />9 ngày</);
  assert.match(html, />Quá hạn</);
  assert.match(html, />Hold hải quan</);
  assert.match(html, />20&#x27; DRY · F · MSCU</);
});

test('a row without a location offers placement instead of move and map', () => {
  const html = render();
  assert.match(html, />Chưa xếp</);
  assert.match(html, /aria-label="Xếp vị trí OOLU3333333"/);
  assert.doesNotMatch(html, /aria-label="Di chuyển OOLU3333333"/);
  assert.doesNotMatch(html, /aria-label="Xem sơ đồ OOLU3333333"/);
  assert.match(html, /aria-label="Di chuyển TGHU1111111"/);
  assert.match(html, /aria-label="Xem sơ đồ TGHU1111111"/);
  assert.doesNotMatch(html, /aria-label="Xếp vị trí TGHU1111111"/);
});

test('actions follow the user permissions; map view stays available to readers', () => {
  const html = render({ permissions: { move: false, inspect: false, assign: false } });
  assert.doesNotMatch(html, /aria-label="Di chuyển /);
  assert.doesNotMatch(html, /aria-label="Kiểm định /);
  assert.doesNotMatch(html, /aria-label="Xếp vị trí /);
  assert.doesNotMatch(html, />Xếp vị trí thủ công</);
  assert.match(html, /aria-label="Xem sơ đồ TGHU1111111"/);
  assert.match(render(), />Xếp vị trí thủ công</);
});

test('loading shows skeleton rows and an error shows a retry button', () => {
  const loading = render({ state: { status: 'loading' } });
  assert.equal((loading.match(/data-skeleton-row="true"/g) ?? []).length, 8);
  assert.match(loading, /Đang trong bãi<\/span><span class="block text-2xl font-bold text-slate-900">—/);
  const failed = render({ state: { status: 'error', message: 'Không tải được danh sách tồn bãi.' } });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Không tải được danh sách tồn bãi\./);
  assert.match(failed, />Thử lại</);
});

test('an empty yard and an empty filter result read differently', () => {
  const empty = render({ state: ready([]) });
  assert.match(empty, />Bãi đang trống</);
  assert.doesNotMatch(empty, /Xoá bộ lọc/);
  assert.match(empty, />0–0 \/ 0 container</);
  const filtered = render({ state: ready([]), filters: { ...DEFAULT_INVENTORY_FILTERS, status: 'HOLD' } });
  assert.match(filtered, />Không có container khớp bộ lọc</);
  assert.match(filtered, />Xoá bộ lọc</);
});

test('footer shows the row range, page count and a legend for the row colours', () => {
  const html = render();
  assert.match(html, />1–3 \/ 3 container</);
  assert.match(html, />Trang 1 \/ 1</);
  assert.match(html, /aria-label="Trang trước" disabled=""/);
  assert.match(html, /aria-label="Trang sau" disabled=""/);
  assert.match(html, /<ul aria-label="Chú giải"/);
  for (const label of ['Hold', 'Cần chú ý', 'Sẵn sàng', 'Chờ xếp vị trí']) {
    assert.match(html, new RegExp(`</span>${label}</li>`));
  }
});

test('pressed filter chips and KPI tiles reflect the active filters', () => {
  const html = render({ filters: { ...DEFAULT_INVENTORY_FILTERS, status: 'HOLD', overstay: true } });
  assert.match(html, /aria-pressed="true"[^>]*><span class="block text-xs text-slate-500">Đang Hold</);
  assert.match(html, /aria-pressed="true"[^>]*><span class="block text-xs text-slate-500">Quá hạn lưu</);
  assert.match(html, /aria-pressed="false"[^>]*>Tất cả</);
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardInventoryGrid.render.test.tsx`
Expected: FAIL, `Cannot find module` trỏ tới `YardInventoryGrid` (hoặc `useYardInventory`).

- [ ] **Step 3: Viết hook `useYardInventory`**

Hook này không có test riêng, vì `renderToStaticMarkup` không chạy effect. Task 7 Step 4 kiểm tra nó trên trình duyệt (debounce, bỏ phản hồi cũ, làm mới).
- Mỗi lần tải tăng `requestSeq`. Phản hồi về muộn có số thứ tự cũ thì bị bỏ.
- Khi đã có dữ liệu, lần tải sau giữ bảng cũ và chỉ bật `refreshing`, không quay về skeleton.

Tạo `src/components/yard/useYardInventory.ts`:

```ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { yardService } from '../../services/api/yard.service';
import { workflowErrorMessage } from '../../services/workflow';
import type { YardInventoryResponse, YardInventorySortField } from '../../types';
import {
  DEFAULT_INVENTORY_FILTERS,
  applyInventoryFilter,
  buildInventoryQuery,
  clearInventoryFilters,
  nextInventorySort,
  type InventoryFilterPatch,
  type YardInventoryFilters,
} from './yard-inventory-model';

export type YardInventoryLoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: YardInventoryResponse; refreshing: boolean }
  | { status: 'error'; message: string };

const SEARCH_DEBOUNCE_MS = 300;

// Giữ bộ lọc, gọi GET /yard/inventory và bỏ qua phản hồi cũ khi người dùng đổi bộ lọc nhanh.
export function useYardInventory(reloadKey: number) {
  const [filters, setFilters] = useState<YardInventoryFilters>(DEFAULT_INVENTORY_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [state, setState] = useState<YardInventoryLoadState>({ status: 'loading' });
  const [refreshTick, setRefreshTick] = useState(0);
  const requestSeq = useRef(0);

  useEffect(() => {
    const search = searchInput.trim();
    if (search === filters.search) return undefined;
    const timer = window.setTimeout(() => {
      setFilters((current) => applyInventoryFilter(current, { search }));
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.search]);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setState((current) =>
      current.status === 'ready' ? { ...current, refreshing: true } : { status: 'loading' },
    );
    yardService
      .getInventory(buildInventoryQuery(filters))
      .then((data) => {
        if (seq === requestSeq.current) setState({ status: 'ready', data, refreshing: false });
      })
      .catch((error: unknown) => {
        if (seq === requestSeq.current) {
          setState({
            status: 'error',
            message: workflowErrorMessage(error, 'Không tải được danh sách tồn bãi.'),
          });
        }
      });
  }, [filters, reloadKey, refreshTick]);

  const updateFilter = useCallback((patch: InventoryFilterPatch) => {
    setFilters((current) => applyInventoryFilter(current, patch));
  }, []);

  const sort = useCallback((field: YardInventorySortField) => {
    setFilters((current) => nextInventorySort(current, field));
  }, []);

  const clear = useCallback(() => {
    setSearchInput('');
    setFilters((current) => clearInventoryFilters(current));
  }, []);

  const refresh = useCallback(() => setRefreshTick((tick) => tick + 1), []);

  return { filters, searchInput, setSearchInput, state, updateFilter, sort, clear, refresh };
}
```

- [ ] **Step 4: Viết lưới `YardInventoryGrid`**

Cấu trúc file:
- `YardInventoryGrid({ reloadKey, ...handlers })` là container. Nó gọi `useYardInventory`, lấy `yardBlocks` và `currentUser` từ `useApp()`, và tải danh sách khu vực một lần qua `yardZonesService.list()` + `mapZoneOptions`. Nếu tải khu vực lỗi thì ô chọn khu vực để trống; lưới vẫn chạy.
- Quyền tính bằng `hasWebPermission`:
  - "Di chuyển" cần `yard.move`;
  - "Kiểm định" cần `yard.inspect`;
  - "Xếp vị trí" và "Xếp vị trí thủ công" cần `yard.update`.
- "Xem sơ đồ" không cần quyền thêm.
- Dòng có vị trí: hiện "Di chuyển" và "Xem sơ đồ". Dòng chưa có vị trí (`!row.location`): hiện "Xếp vị trí".
- Mỗi dòng có viền trái 3 px (`border-l-[3px]`) và nền nhạt theo `rowStatus`, kèm chữ ẩn (`sr-only`) đọc tên trạng thái. Nút thao tác dùng `stopPropagation` để không mở panel chi tiết.
- `YardInventoryGridView` chỉ nhận props:
  - dải 6 ô KPI; ô Hold, Quá hạn và Chờ xếp vị trí bấm được để bật bộ lọc;
  - thanh lọc;
  - bảng có header dính và `aria-sort`;
  - các trạng thái: skeleton 8 dòng, lỗi + "Thử lại", rỗng có lọc + "Xoá bộ lọc", "Bãi đang trống";
  - chân bảng phân trang (25/50/100) và chú giải màu.

Tạo `src/components/yard/YardInventoryGrid.tsx`:

```tsx
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRightLeft, ArrowUpDown, ClipboardCheck, MapPin, MapPinned, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { yardZonesService } from '../../services/api/yard-zones.service';
import { mapZoneOptions, type YardZoneOption } from '../../services/mappers/yard-inventory.mapper';
import { hasWebPermission } from '../../services/permissions';
import type { YardBlock, YardInventoryRow, YardInventorySortField } from '../../types';
import {
  INVENTORY_FLAG_TONE_CLASS,
  INVENTORY_PAGE_SIZES,
  INVENTORY_STATUS_ORDER,
  INVENTORY_STATUS_STYLE,
  describeInventoryContainer,
  formatInventoryDate,
  formatInventoryLocation,
  hasActiveInventoryFilter,
  inventoryPageRange,
  inventoryRowFlags,
  type InventoryFilterPatch,
  type InventoryStatusFilter,
  type YardInventoryFilters,
} from './yard-inventory-model';
import { useYardInventory, type YardInventoryLoadState } from './useYardInventory';

export interface YardInventoryGridHandlers {
  onOpenContainer: (visitId: string) => void;
  onMove: (row: YardInventoryRow) => void;
  onInspect: (row: YardInventoryRow) => void;
  onAssign: (row?: YardInventoryRow) => void;
  onShowOnMap: (row: YardInventoryRow) => void;
}

export interface YardInventoryPermissions {
  move: boolean;
  inspect: boolean;
  assign: boolean;
}

export interface YardInventoryGridViewProps extends YardInventoryGridHandlers {
  state: YardInventoryLoadState;
  filters: YardInventoryFilters;
  searchInput: string;
  blocks: Pick<YardBlock, 'id' | 'blockCode'>[];
  zones: YardZoneOption[];
  permissions: YardInventoryPermissions;
  onSearchInput: (value: string) => void;
  onFilter: (patch: InventoryFilterPatch) => void;
  onSort: (field: YardInventorySortField) => void;
  onClear: () => void;
  onRefresh: () => void;
}

const COLUMN_COUNT = 6;
const SKELETON_ROWS = 8;

export function YardInventoryGrid({
  reloadKey,
  ...handlers
}: YardInventoryGridHandlers & { reloadKey: number }) {
  const { yardBlocks, currentUser } = useApp();
  const inventory = useYardInventory(reloadKey);
  const [zones, setZones] = useState<YardZoneOption[]>([]);

  useEffect(() => {
    let active = true;
    yardZonesService
      .list()
      .then((data) => {
        if (active) setZones(mapZoneOptions(data));
      })
      .catch(() => {
        if (active) setZones([]);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <YardInventoryGridView
      {...handlers}
      state={inventory.state}
      filters={inventory.filters}
      searchInput={inventory.searchInput}
      blocks={yardBlocks}
      zones={zones}
      permissions={{
        move: hasWebPermission(currentUser, 'yard.move'),
        inspect: hasWebPermission(currentUser, 'yard.inspect'),
        assign: hasWebPermission(currentUser, 'yard.update'),
      }}
      onSearchInput={inventory.setSearchInput}
      onFilter={inventory.updateFilter}
      onSort={inventory.sort}
      onClear={inventory.clear}
      onRefresh={inventory.refresh}
    />
  );
}

export function YardInventoryGridView(props: YardInventoryGridViewProps) {
  const { state, filters, permissions } = props;
  const data = state.status === 'ready' ? state.data : null;
  const summary = data?.summary;
  const meta = data?.meta ?? {
    page: filters.page,
    pageSize: filters.pageSize,
    total: 0,
    totalPages: 0,
  };
  const range = inventoryPageRange(meta.page, meta.pageSize, meta.total);
  const filtered = hasActiveInventoryFilter(filters);
  const refreshing = state.status === 'ready' && state.refreshing;
  const toggleStatus = (status: InventoryStatusFilter) =>
    props.onFilter({ status: filters.status === status ? 'ALL' : status });

  return (
    <section aria-label="Tồn bãi" className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiTile label="Đang trong bãi" value={summary ? `${summary.inYard}` : '—'} />
        <KpiTile
          label="Lấp đầy"
          value={summary ? `${summary.utilizationPct}%` : '—'}
          sub={summary ? `${summary.occupied}/${summary.capacity} vị trí` : undefined}
        />
        <KpiTile
          label="Đang Hold"
          value={summary ? `${summary.onHold}` : '—'}
          tone="red"
          pressed={filters.status === 'HOLD'}
          onClick={() => toggleStatus('HOLD')}
        />
        <KpiTile
          label="Quá hạn lưu"
          value={summary ? `${summary.overstay}` : '—'}
          tone="amber"
          pressed={filters.overstay}
          onClick={() => props.onFilter({ overstay: !filters.overstay })}
        />
        <KpiTile
          label="Chờ xếp vị trí"
          value={summary ? `${summary.awaitingSlot}` : '—'}
          pressed={filters.status === 'AWAITING_SLOT'}
          onClick={() => toggleStatus('AWAITING_SLOT')}
        />
        <KpiTile label="Việc đang chờ" value={summary ? `${summary.pendingTasks}` : '—'} />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Tìm số container"
          maxLength={20}
          value={props.searchInput}
          onChange={(event) => props.onSearchInput(event.target.value.toUpperCase())}
          placeholder="Số container…"
          className="w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono uppercase"
        />
        <select
          aria-label="Lọc theo block"
          value={filters.blockCode}
          onChange={(event) => props.onFilter({ blockCode: event.target.value })}
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
        >
          <option value="">Tất cả block</option>
          {props.blocks.map((block) => (
            <option key={block.id} value={block.blockCode}>{`Block ${block.blockCode}`}</option>
          ))}
        </select>
        <select
          aria-label="Lọc theo khu vực"
          value={filters.zoneId}
          onChange={(event) => props.onFilter({ zoneId: event.target.value })}
          className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
        >
          <option value="">Tất cả khu vực</option>
          {props.zones.map((zone) => (
            <option key={zone.id} value={zone.id}>{`${zone.code} · ${zone.name}`}</option>
          ))}
        </select>
        <div role="group" aria-label="Lọc trạng thái" className="flex flex-wrap items-center gap-1">
          <FilterChip pressed={filters.status === 'ALL'} onClick={() => props.onFilter({ status: 'ALL' })}>
            Tất cả
          </FilterChip>
          {INVENTORY_STATUS_ORDER.map((status) => (
            <FilterChip
              key={status}
              pressed={filters.status === status}
              onClick={() => props.onFilter({ status })}
            >
              <span className={`inline-block h-2.5 w-2.5 rounded-sm ${INVENTORY_STATUS_STYLE[status].swatchClass}`} aria-hidden="true" />
              {INVENTORY_STATUS_STYLE[status].label}
            </FilterChip>
          ))}
          <FilterChip pressed={filters.overstay} onClick={() => props.onFilter({ overstay: !filters.overstay })}>
            Quá hạn
          </FilterChip>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={props.onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Làm mới
          </button>
          {permissions.assign && (
            <button
              type="button"
              onClick={() => props.onAssign()}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Xếp vị trí thủ công
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <SortHeader label="Container" field="containerNumber" filters={filters} onSort={props.onSort} />
                <SortHeader label="Vị trí" field="location" filters={filters} onSort={props.onSort} />
                <th scope="col" className="px-3 py-2">Ngày vào</th>
                <SortHeader label="Lưu bãi" field="dwellDays" filters={filters} onSort={props.onSort} />
                <th scope="col" className="px-3 py-2">Cờ / việc chờ</th>
                <th scope="col" className="px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <InventoryBody {...props} filtered={filtered} />
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-3 py-2 text-xs text-slate-600">
          <span>{`${range.from}–${range.to} / ${meta.total} container`}</span>
          <label className="ml-auto flex items-center gap-1.5">
            Số dòng mỗi trang
            <select
              value={filters.pageSize}
              onChange={(event) => props.onFilter({ pageSize: Number(event.target.value) })}
              className="rounded border border-slate-300 px-1.5 py-0.5"
            >
              {INVENTORY_PAGE_SIZES.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-label="Trang trước"
            disabled={meta.page <= 1}
            onClick={() => props.onFilter({ page: meta.page - 1 })}
            className="rounded border border-slate-300 px-2 py-0.5 disabled:opacity-40"
          >
            ‹
          </button>
          <span>{`Trang ${meta.page} / ${Math.max(meta.totalPages, 1)}`}</span>
          <button
            type="button"
            aria-label="Trang sau"
            disabled={meta.page >= meta.totalPages}
            onClick={() => props.onFilter({ page: meta.page + 1 })}
            className="rounded border border-slate-300 px-2 py-0.5 disabled:opacity-40"
          >
            ›
          </button>
        </div>
      </div>

      <ul aria-label="Chú giải" className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        {INVENTORY_STATUS_ORDER.map((status) => (
          <li key={status} className="flex items-center gap-1.5">
            <span className={`inline-block h-3 w-3 rounded-sm ${INVENTORY_STATUS_STYLE[status].swatchClass}`} aria-hidden="true" />
            {INVENTORY_STATUS_STYLE[status].label}
          </li>
        ))}
      </ul>
    </section>
  );
}

function InventoryBody(props: YardInventoryGridViewProps & { filtered: boolean }) {
  const { state } = props;
  if (state.status === 'loading') {
    return (
      <>
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <tr key={index} data-skeleton-row="true" className="border-t border-slate-100">
            <td colSpan={COLUMN_COUNT} className="px-3 py-3">
              <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
            </td>
          </tr>
        ))}
      </>
    );
  }
  if (state.status === 'error') {
    return (
      <tr>
        <td colSpan={COLUMN_COUNT} className="px-3 py-8 text-center">
          <div role="alert" className="space-y-2 text-red-700">
            <p>{state.message}</p>
            <button
              type="button"
              onClick={props.onRefresh}
              className="rounded-lg border border-red-300 px-3 py-1 text-sm hover:bg-red-50"
            >
              Thử lại
            </button>
          </div>
        </td>
      </tr>
    );
  }
  if (state.data.items.length === 0) {
    return (
      <tr>
        <td colSpan={COLUMN_COUNT} className="px-3 py-10 text-center text-slate-500">
          {props.filtered ? (
            <div className="space-y-2">
              <p>Không có container khớp bộ lọc</p>
              <button
                type="button"
                onClick={props.onClear}
                className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50"
              >
                Xoá bộ lọc
              </button>
            </div>
          ) : (
            <p>Bãi đang trống</p>
          )}
        </td>
      </tr>
    );
  }
  return (
    <>
      {state.data.items.map((row) => (
        <InventoryRow key={row.visitId} row={row} {...props} />
      ))}
    </>
  );
}

function InventoryRow({ row, ...props }: YardInventoryGridViewProps & { row: YardInventoryRow }) {
  const style = INVENTORY_STATUS_STYLE[row.rowStatus];
  const flags = inventoryRowFlags(row);
  const { permissions } = props;
  return (
    <tr
      data-visit-id={row.visitId}
      data-row-status={row.rowStatus}
      onClick={() => props.onOpenContainer(row.visitId)}
      className={`cursor-pointer border-t border-slate-100 hover:bg-blue-50/40 ${style.rowClass}`}
    >
      <td className={`border-l-[3px] px-3 py-2 ${style.accentClass}`}>
        <span className="sr-only">{`Trạng thái: ${style.label}. `}</span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            props.onOpenContainer(row.visitId);
          }}
          className="font-mono font-semibold text-blue-700 hover:underline"
        >
          {row.containerNumber}
        </button>
        <div className="text-xs text-slate-500">{describeInventoryContainer(row)}</div>
      </td>
      <td className="px-3 py-2 font-mono">
        {row.location ? (
          formatInventoryLocation(row.location)
        ) : (
          <span className="italic text-slate-400">Chưa xếp</span>
        )}
      </td>
      <td className="px-3 py-2 whitespace-nowrap">{formatInventoryDate(row.gateInAt)}</td>
      <td className="px-3 py-2 whitespace-nowrap">
        {`${row.dwellDays} ngày`}
        {row.isOverstay && (
          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
            Quá hạn
          </span>
        )}
      </td>
      <td className="px-3 py-2">
        {flags.length === 0 ? (
          <span className="text-slate-400">—</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {flags.map((flag) => (
              <span
                key={flag.key}
                className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${INVENTORY_FLAG_TONE_CLASS[flag.tone]}`}
              >
                {flag.label}
              </span>
            ))}
          </div>
        )}
      </td>
      <td className="px-3 py-2">
        <div className="flex justify-end gap-1">
          {row.location && permissions.move && (
            <ActionButton label="Di chuyển" row={row} onClick={props.onMove}>
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </ActionButton>
          )}
          {permissions.inspect && (
            <ActionButton label="Kiểm định" row={row} onClick={props.onInspect}>
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            </ActionButton>
          )}
          {!row.location && permissions.assign && (
            <ActionButton label="Xếp vị trí" row={row} onClick={(target) => props.onAssign(target)}>
              <MapPinned className="h-3.5 w-3.5" aria-hidden="true" />
            </ActionButton>
          )}
          {row.location && (
            <ActionButton label="Xem sơ đồ" row={row} onClick={props.onShowOnMap}>
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            </ActionButton>
          )}
        </div>
      </td>
    </tr>
  );
}

function ActionButton({
  label,
  row,
  onClick,
  children,
}: {
  label: string;
  row: YardInventoryRow;
  onClick: (row: YardInventoryRow) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={`${label} ${row.containerNumber}`}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick(row);
      }}
      className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    >
      {children}
    </button>
  );
}

function SortHeader({
  label,
  field,
  filters,
  onSort,
}: {
  label: string;
  field: YardInventorySortField;
  filters: YardInventoryFilters;
  onSort: (field: YardInventorySortField) => void;
}) {
  const active = filters.sortBy === field;
  const ariaSort = active ? (filters.sortOrder === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <th scope="col" aria-sort={ariaSort} className="px-3 py-2">
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1 uppercase ${active ? 'text-slate-900' : ''}`}
      >
        {label}
        <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
      </button>
    </th>
  );
}

function FilterChip({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
        pressed ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
      }`}
    >
      {children}
    </button>
  );
}

function KpiTile({
  label,
  value,
  sub,
  tone,
  pressed,
  onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'red' | 'amber';
  pressed?: boolean;
  onClick?: () => void;
}) {
  const valueClass = tone === 'red' ? 'text-red-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900';
  const body = (
    <>
      <span className="block text-xs text-slate-500">{label}</span>
      <span className={`block text-2xl font-bold ${valueClass}`}>{value}</span>
      {sub && <span className="block text-xs text-slate-500">{sub}</span>}
    </>
  );
  const base = 'rounded-xl border bg-white px-4 py-3 text-left';
  if (!onClick) return <div className={`${base} border-slate-200`}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={pressed ?? false}
      onClick={onClick}
      className={`${base} ${pressed ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200 hover:border-slate-400'}`}
    >
      {body}
    </button>
  );
}
```

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardInventoryGrid.render.test.tsx`
Expected: `ℹ pass 8`, `ℹ fail 0`.

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/web typecheck`
Expected: exit 0.
File đã đổi: `src/components/yard/useYardInventory.ts`, `src/components/yard/YardInventoryGrid.tsx`, `src/components/yard/YardInventoryGrid.render.test.tsx`.

---

## Task 4: Tách `YardConfigPanel` (tab Cấu hình bãi)

**Files:**
- Create: `src/components/yard/YardConfigPanel.tsx`
- Test: `src/components/yard/YardConfigPanel.render.test.tsx`

- [ ] **Step 1: Viết render test (sẽ FAIL)**

Tạo `src/components/yard/YardConfigPanel.render.test.tsx`:

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { YardConfigPanel } from './YardConfigPanel';

function contextFor(permissionCodes: string[]) {
  return {
    currentUser: { id: 'u1', name: 'User', role: 'MANAGER', permissionCodes },
    yardBlocks: [{ id: 'a', blockCode: 'A', name: 'Khu A', totalSlots: 1, occupiedSlots: 0, operational: true }],
    yardSlots: [
      {
        id: 's',
        blockCode: 'A',
        rowNo: '01',
        bayNo: '03',
        tierNo: '2',
        slotCode: 'A-01-03-2',
        operational: true,
        reeferPower: false,
        maxWeightKg: 30000,
      },
    ],
    containerVisits: [],
    apiReady: true,
    isLoading: false,
  } as unknown as AppContextType;
}

function render(permissionCodes: string[]) {
  return renderToStaticMarkup(
    <AppContext.Provider value={contextFor(permissionCodes)}>
      <YardConfigPanel onNavigate={() => {}} />
    </AppContext.Provider>,
  );
}

test('config tab shows blocks/slots and zones together for readers, without create buttons', () => {
  const html = render(['yard.read']);
  assert.match(html, /Block &amp; vị trí/);
  assert.match(html, /aria-label="Khu vực bãi"/);
  assert.match(html, /Khu vực bãi \(/);
  assert.match(html, /A-01-03-2/);
  assert.doesNotMatch(html, /\+ Block bãi/);
  assert.doesNotMatch(html, /\+ Thêm khu vực mới/);
});

test('users with yard.configure get the block, slot and zone create controls', () => {
  const html = render(['yard.read', 'yard.configure']);
  assert.match(html, /\+ Block bãi/);
  assert.match(html, /\+ Vị trí \(Slot\)/);
  assert.match(html, /\+ Thêm khu vực mới/);
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardConfigPanel.render.test.tsx`
Expected: FAIL, `Cannot find module` trỏ tới `YardConfigPanel`.

- [ ] **Step 3: Tạo `YardConfigPanel`**

Nội dung là phần thân hai tab cũ của `YardView.tsx` chuyển **nguyên văn**, không đổi logic gọi API. Hai tab đó là "Danh sách Vị trí" (bảng Block/Slot, nút và modal tạo Block/Slot) và "Khu vực bãi" (danh sách và form khu vực). Phần khác so với bản cũ:
- **Bỏ:** state `tab`, `assignSlot`, `operation`, các prop `target*` và icon không còn dùng.
- **Tải khu vực:** chạy một lần khi mount (effect `[]`), vì panel chỉ mount khi mở tab Cấu hình.
- **Bố cục:** hai khối xếp dọc, "Block & vị trí" (`<section aria-labelledby="yard-config-blocks">`) rồi "Khu vực bãi" (`<section aria-label="Khu vực bãi">`).

Đừng sửa `YardView.tsx` ở task này. Bản cũ vẫn giữ một bản sao phần thân đó cho tới khi Task 6 ghi đè cả file.

Tạo `src/components/yard/YardConfigPanel.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { Layers, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useViewQueryState } from '../../context/useViewQueryState';
import type { NavTabId } from '../../navigation-modules';
import {
  yardZonesService,
  type CreateYardZonePayload,
  type YardZoneType,
} from '../../services/api/yard-zones.service';
import { CollectionState, ConfirmedResourceValue } from '../CollectionState';
import { useYardDialogFocus } from './useYardDialogFocus';

// Tab "Cấu hình bãi": block, vị trí (slot) và khu vực. Mã chuyển nguyên từ YardView cũ (tab LIST và ZONES).
export function YardConfigPanel({
  onNavigate,
}: {
  onNavigate: (tab: NavTabId, contextId?: string) => void;
}) {
  const { yardBlocks, yardSlots, containerVisits, currentUser, createYardBlock, createYardSlot } =
    useApp();
  const [zones, setZones] = useState<{ id: string; name: string; code: string; zoneType: string; colorHex: string | null; _count?: { blocks: number } }[]>([]);
  const [zoneForm, setZoneForm] = useState({ name: '', code: '', zoneType: 'EMPTY' as YardZoneType, colorHex: '' });
  const [zoneSubmitting, setZoneSubmitting] = useState(false);
  const [zoneNotice, setZoneNotice] = useState('');
  const [modal, setModal] = useState<'BLOCK' | 'SLOT'>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ success: boolean; message: string }>();
  const [filter, setFilter] = useViewQueryState('yard', 'search', '');
  const [blockFilter, setBlockFilter] = useViewQueryState('yard', 'block', 'ALL');
  const [statusFilter, setStatusFilter] = useViewQueryState('yard', 'status', 'ALL');
  const [blockForm, setBlockForm] = useState({ code: '', name: '' });
  const [slotForm, setSlotForm] = useState({
    block: '',
    row: '01',
    bay: '01',
    tier: '1',
    weight: 30000,
    reefer: false,
  });
  const configDialog = useYardDialogFocus(!!modal, () => setModal(undefined), pending);
  const can = (p: string) =>
    currentUser.permissionCodes?.some((code) => code === '*' || code === p) ?? false;
  useEffect(() => {
    void yardZonesService.list().then((data) => setZones(data as typeof zones)).catch(() => {});
  }, []);
  const openConfig = (type: 'BLOCK' | 'SLOT') => {
    setNotice(undefined);
    setModal(type);
    setSlotForm((f) => ({ ...f, block: yardBlocks[0]?.blockCode ?? '' }));
  };
  const saveConfig = async () => {
    if (pending || !can('yard.configure')) return;
    if (modal === 'BLOCK' && (!blockForm.code.trim() || !blockForm.name.trim())) {
      setNotice({ success: false, message: 'Nhập mã và tên Block.' });
      return;
    }
    if (
      modal === 'SLOT' &&
      (!slotForm.block ||
        ![slotForm.row, slotForm.bay, slotForm.tier].every(
          (n) => n.trim().length > 0 && n.trim().length <= 20,
        ) ||
        !Number.isFinite(slotForm.weight) ||
        slotForm.weight <= 0)
    ) {
      setNotice({
        success: false,
        message: 'Chọn Block, nhập nhãn Row/Bay/Tier (1–20 ký tự) và tải trọng lớn hơn 0.',
      });
      return;
    }
    setPending(true);
    try {
      const result =
        modal === 'BLOCK'
          ? await createYardBlock(blockForm.code.trim(), blockForm.name.trim())
          : await createYardSlot(
              slotForm.block,
              slotForm.row,
              slotForm.bay,
              slotForm.tier,
              slotForm.weight,
              slotForm.reefer,
            );
      setNotice(result);
      if (result.success) {
        setModal(undefined);
        setBlockForm({ code: '', name: '' });
      }
    } catch (error) {
      setNotice({
        success: false,
        message: error instanceof Error ? error.message : 'Không lưu được cấu hình bãi.',
      });
    } finally {
      setPending(false);
    }
  };
  const filteredSlots = yardSlots.filter(
    (s) =>
      (blockFilter === 'ALL' || s.blockCode === blockFilter) &&
      (statusFilter === 'ALL' ||
        (statusFilter === 'MAINTENANCE'
          ? !s.operational
          : statusFilter === 'OCCUPIED'
            ? !!s.occupiedByContainerId && s.operational
            : !s.occupiedByContainerId && s.operational)) &&
      `${s.slotCode} ${s.occupiedByContainerNumber ?? ''}`
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  );
  return (
    <div className="space-y-6">
      <section aria-labelledby="yard-config-blocks" className="space-y-3">
        <h3 id="yard-config-blocks" className="text-sm font-bold text-slate-800">
          {'Block & vị trí'}
        </h3>
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap gap-2 items-center justify-between">
            <div className="flex flex-wrap gap-2 text-xs">
              <input
                aria-label="Tìm danh sách vị trí"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Mã vị trí / container"
                className="border border-slate-300 rounded-lg px-3 py-2"
              />
              <select
                aria-label="Lọc Block danh sách"
                value={blockFilter}
                onChange={(e) => setBlockFilter(e.target.value)}
                className="border border-slate-300 rounded-lg p-2"
              >
                <option value="ALL">Tất cả Block</option>
                {yardBlocks.map((b) => (
                  <option key={b.id} value={b.blockCode}>
                    Block {b.blockCode}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc trạng thái vị trí"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-slate-300 rounded-lg p-2"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="AVAILABLE">Khả dụng</option>
                <option value="OCCUPIED">Có container</option>
                <option value="MAINTENANCE">Ngưng dùng / bảo trì</option>
              </select>
            </div>
            {can('yard.configure') && (
              <div className="flex gap-2 text-xs">
                <button
                  onClick={() => openConfig('BLOCK')}
                  className="border border-slate-300 rounded-lg px-3 py-2"
                >
                  + Block bãi
                </button>
                <button
                  onClick={() => openConfig('SLOT')}
                  className="bg-blue-600 text-white rounded-lg px-3 py-2"
                >
                  + Vị trí (Slot)
                </button>
              </div>
            )}
          </div>
          {notice && (
            <p
              role={notice.success ? 'status' : 'alert'}
              className={`m-4 p-3 rounded-lg text-xs ${notice.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}
            >
              {notice.message}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  {[
                    'Vị trí',
                    'Block',
                    'Row',
                    'Bay',
                    'Tier',
                    'Loại hỗ trợ',
                    'Điện lạnh',
                    'Tải tối đa',
                    'Container hiện tại',
                    'Trạng thái',
                  ].map((h) => (
                    <th key={h} className="p-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSlots.map((s) => {
                  const visit = containerVisits.find((v) => v.id === s.occupiedByContainerId);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold">{s.slotCode}</td>
                      <td className="p-3">{s.blockCode}</td>
                      <td className="p-3">{s.rowNo}</td>
                      <td className="p-3">{s.bayNo}</td>
                      <td className="p-3">{s.tierNo}</td>
                      <td className="p-3">{s.supportedType ?? 'Mọi loại'}</td>
                      <td className="p-3">{s.reeferPower ? 'Có' : 'Không'}</td>
                      <td className="p-3 whitespace-nowrap">
                        {s.maxWeightKg > 0
                          ? `${s.maxWeightKg.toLocaleString('vi-VN')} kg`
                          : 'Chưa cấu hình'}
                      </td>
                      <td className="p-3 font-mono">
                        {visit && can('container.read') ? (
                          <button
                            className="text-blue-700 underline"
                            onClick={() => onNavigate('containers', visit.id)}
                          >
                            {visit.containerNumber}
                          </button>
                        ) : (
                          (s.occupiedByContainerNumber ?? '—')
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-block rounded px-2 py-1 whitespace-nowrap ${!s.operational ? 'bg-slate-600 text-white' : s.occupiedByContainerId ? 'bg-blue-600 text-white' : 'border border-slate-300 bg-(--icd-yard-empty) text-slate-600'}`}
                        >
                          {!s.operational
                            ? 'Ngưng dùng / bảo trì'
                            : s.occupiedByContainerId
                              ? 'Có container'
                              : 'Khả dụng'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {!filteredSlots.length && (
                  <tr>
                    <td colSpan={10} className="text-center p-6 text-slate-500">
                      <CollectionState
                        resource="yardSlots"
                        count={filteredSlots.length}
                        total={yardSlots.length}
                        filtered={Boolean(filter || blockFilter !== 'ALL' || statusFilter !== 'ALL')}
                        onClear={() => {
                          setFilter('');
                          setBlockFilter('ALL');
                          setStatusFilter('ALL');
                        }}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="p-3 text-caption text-slate-500 border-t border-slate-200">
            <ConfirmedResourceValue resource="yardSlots">
              {filteredSlots.length}/{yardSlots.length} vị trí
            </ConfirmedResourceValue>
          </p>
        </section>
      </section>
      <section aria-label="Khu vực bãi" className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Layers className="w-4 h-4 text-blue-600" />
              <span>Khu vực bãi ({zones.length})</span>
            </div>
            <button onClick={() => void yardZonesService.list().then((d) => setZones(d as typeof zones)).catch(() => {})} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg border border-slate-200 hover:bg-slate-50">
              <Layers className="w-3.5 h-3.5" />
            </button>
          </div>
          {can('yard.configure') && (
            <details className="bg-white rounded-xl border border-slate-200 p-4 text-xs space-y-3">
              <summary className="cursor-pointer font-semibold text-slate-700">+ Thêm khu vực mới</summary>
              <div className="grid grid-cols-2 gap-3 mt-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Tên khu vực *</label>
                  <input value={zoneForm.name} onChange={(e) => setZoneForm((f) => ({ ...f, name: e.target.value }))} placeholder="Tên khu vực" className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Mã *</label>
                  <input value={zoneForm.code} onChange={(e) => setZoneForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="KV-A" className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Loại khu vực</label>
                  <select value={zoneForm.zoneType} onChange={(e) => setZoneForm((f) => ({ ...f, zoneType: e.target.value as YardZoneType }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg">
                    <option value="IMPORT">Nhập khẩu</option>
                    <option value="EXPORT">Xuất khẩu</option>
                    <option value="EMPTY">Khu vực trống</option>
                    <option value="DANGEROUS_GOODS">Hàng nguy hiểm</option>
                    <option value="REEFER">Lạnh</option>
                    <option value="STRIPPING_STUFFING">Dỡ/Đóng hàng</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Màu (hex)</label>
                  <input value={zoneForm.colorHex} onChange={(e) => setZoneForm((f) => ({ ...f, colorHex: e.target.value }))} placeholder="#3B82F6" className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </div>
              </div>
              {zoneNotice && <p className={`text-xs px-3 py-2 rounded-lg ${zoneNotice.startsWith('Lỗi') ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{zoneNotice}</p>}
              <div className="flex justify-end">
                <button
                  disabled={zoneSubmitting || !zoneForm.name || !zoneForm.code}
                  onClick={async () => {
                    if (!zoneForm.name || !zoneForm.code) return;
                    setZoneSubmitting(true);
                    setZoneNotice('');
                    try {
                      await yardZonesService.create({ name: zoneForm.name, code: zoneForm.code, zoneType: zoneForm.zoneType, colorHex: zoneForm.colorHex || undefined } as CreateYardZonePayload);
                      setZoneForm({ name: '', code: '', zoneType: 'EMPTY', colorHex: '' });
                      setZoneNotice('Đã tạo khu vực thành công.');
                      void yardZonesService.list().then((d) => setZones(d as typeof zones)).catch(() => {});
                    } catch (err) {
                      setZoneNotice('Lỗi: ' + (err instanceof Error ? err.message : 'Không thể tạo khu vực.'));
                    } finally {
                      setZoneSubmitting(false);
                    }
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold disabled:opacity-50"
                >
                  {zoneSubmitting ? 'Đang tạo...' : 'Tạo khu vực'}
                </button>
              </div>
            </details>
          )}
          {zones.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-400 text-xs">Chưa có khu vực bãi nào.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {zones.map((zone) => (
                <div key={zone.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    {zone.colorHex && <span style={{ background: zone.colorHex }} className="w-3 h-3 rounded-full inline-block" />}
                    <span className="font-bold text-slate-800">{zone.name}</span>
                    <span className="font-mono text-xs text-slate-400 ml-auto">{zone.code}</span>
                  </div>
                  <div className="text-xs text-slate-500">{zone.zoneType}</div>
                  <div className="text-xs text-slate-400">{zone._count?.blocks ?? 0} Block</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      {modal && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <section
            ref={configDialog.ref}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={modal === 'BLOCK' ? 'Tạo Block bãi' : 'Tạo vị trí bãi'}
            className="bg-white rounded-xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto text-xs"
            onKeyDown={configDialog.onKeyDown}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">
                {modal === 'BLOCK' ? 'Tạo Block bãi' : 'Tạo vị trí bãi'}
              </h3>
              <button
                aria-label="Đóng cấu hình bãi"
                disabled={pending}
                onClick={() => setModal(undefined)}
                className="p-2"
              >
                <X size={17} />
              </button>
            </div>
            {modal === 'BLOCK' ? (
              <div className="space-y-3">
                <label className="block">
                  Mã Block
                  <input
                    aria-label="Mã Block mới"
                    value={blockForm.code}
                    onChange={(e) =>
                      setBlockForm({ ...blockForm, code: e.target.value.toUpperCase() })
                    }
                    className="w-full border border-slate-300 rounded-lg p-2 mt-1"
                  />
                </label>
                <label className="block">
                  Tên Block
                  <input
                    aria-label="Tên Block mới"
                    value={blockForm.name}
                    onChange={(e) => setBlockForm({ ...blockForm, name: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 mt-1"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="block">
                  Block
                  <select
                    aria-label="Block vị trí mới"
                    value={slotForm.block}
                    onChange={(e) => setSlotForm({ ...slotForm, block: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 mt-1"
                  >
                    {yardBlocks.map((b) => (
                      <option key={b.id} value={b.blockCode}>
                        {b.blockCode} — {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['row', 'bay', 'tier'] as const).map((field) => (
                    <label key={field}>
                      {field.toUpperCase()}
                      <input
                        aria-label={`${field.toUpperCase()} vị trí mới`}
                        type="text"
                        maxLength={20}
                        value={slotForm[field]}
                        onChange={(e) =>
                          setSlotForm({ ...slotForm, [field]: e.target.value.toUpperCase() })
                        }
                        className="w-full border border-slate-300 rounded-lg p-2 mt-1"
                      />
                    </label>
                  ))}
                </div>
                <label className="block">
                  Tải trọng tối đa (kg)
                  <input
                    aria-label="Tải trọng vị trí mới"
                    type="number"
                    min="1"
                    value={slotForm.weight}
                    onChange={(e) => setSlotForm({ ...slotForm, weight: Number(e.target.value) })}
                    className="w-full border border-slate-300 rounded-lg p-2 mt-1"
                  />
                </label>
                <label className="flex gap-2 items-center">
                  <input
                    type="checkbox"
                    checked={slotForm.reefer}
                    onChange={(e) => setSlotForm({ ...slotForm, reefer: e.target.checked })}
                  />
                  Có nguồn điện lạnh
                </label>
              </div>
            )}
            {notice && !notice.success && (
              <p role="alert" className="text-red-800 bg-red-50 p-3 rounded mt-3">
                {notice.message}
              </p>
            )}
            <div className="flex justify-end gap-2 mt-4">
              <button
                disabled={pending}
                onClick={() => setModal(undefined)}
                className="border border-slate-300 rounded-lg px-3 py-2"
              >
                Hủy
              </button>
              <button
                disabled={pending}
                onClick={saveConfig}
                className="bg-blue-600 text-white rounded-lg px-3 py-2 disabled:opacity-50"
              >
                {pending ? 'Đang lưu…' : 'Tạo'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardConfigPanel.render.test.tsx`
Expected: `ℹ pass 2`, `ℹ fail 0`.

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/web typecheck`
Expected: exit 0.
File đã đổi: `src/components/yard/YardConfigPanel.tsx`, `src/components/yard/YardConfigPanel.render.test.tsx`.

---

## Task 5: `YardSiteMap` làm nổi vị trí (`highlightSlotId`)

**Files:**
- Modify: `src/components/yard/YardSiteMap.tsx`
- Test: `src/components/yard/YardSiteMap.render.test.tsx`

- [ ] **Step 1: Viết render test (sẽ FAIL)**

Tạo `src/components/yard/YardSiteMap.render.test.tsx`:

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { YardSiteMap } from './YardSiteMap';

const slot = (id: string, blockCode: string) => ({
  id,
  blockCode,
  rowNo: '01',
  bayNo: '01',
  tierNo: '1',
  slotCode: `${blockCode}-01-01-1`,
  operational: true,
  reeferPower: false,
  maxWeightKg: 30000,
});

const data = {
  currentUser: { id: 'viewer', name: 'Viewer', role: 'MANAGER', permissionCodes: ['yard.read'] },
  yardBlocks: [
    { id: 'a', blockCode: 'A', name: 'Khu A', totalSlots: 1, occupiedSlots: 0, operational: true },
    { id: 'b', blockCode: 'B', name: 'Khu B', totalSlots: 1, occupiedSlots: 0, operational: true },
  ],
  yardSlots: [slot('sa', 'A'), slot('sb', 'B')],
  containerVisits: [],
  holds: [],
  inspections: [],
  yardMovements: [],
  bookings: [],
} as unknown as AppContextType;

function render(highlightSlotId?: string) {
  return renderToStaticMarkup(
    <AppContext.Provider value={data}>
      <YardSiteMap
        onContainer={() => {}}
        onAssign={() => {}}
        onOperation={() => {}}
        highlightSlotId={highlightSlotId}
      />
    </AppContext.Provider>,
  );
}

test('a highlighted slot opens its own block and is marked in overview and detail', () => {
  const html = render('sb');
  assert.equal((html.match(/data-highlighted="true"/g) ?? []).length, 2);
  assert.match(html, /ring-amber-500/);
  assert.match(html, /Chi tiết Block (<!-- -->)?B/);
});

test('without a highlight the map starts on the first block and marks nothing', () => {
  const html = render();
  assert.doesNotMatch(html, /data-highlighted/);
  assert.doesNotMatch(html, /ring-amber-500/);
  assert.match(html, /Chi tiết Block (<!-- -->)?A/);
  assert.equal((html.match(/data-slot-id="sb"/g) ?? []).length, 1);
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardSiteMap.render.test.tsx`
Expected: `ℹ pass 1`, `ℹ fail 1`. Test đầu FAIL với `actual: 0, expected: 2` vì chưa có `data-highlighted`. Test thứ hai đã PASS từ trước; nó giữ cho hành vi cũ không đổi khi không có prop.

- [ ] **Step 3: Thêm `highlightSlotId` vào `YardSiteMap`**

Sơ đồ vẽ mỗi ô hai lần: một ô nhỏ trong phần tổng quan (`compact`) và một ô lớn trong "Chi tiết Block". Vì thế:
- `blockCode` khởi tạo từ slot được làm nổi. Lần render đầu (kể cả trong test) đã mở đúng block.
- Effect xử lý khi `highlightSlotId` đổi về sau: mở đúng block, đặt tầng về `ALL`, cuộn ô ở phần chi tiết vào giữa khung nhìn. `data-compact` giúp bộ chọn bỏ qua ô nhỏ. Ref `handledHighlight` giữ cho mỗi id chỉ xử lý một lần, để người dùng vẫn tự đổi block được.
- Viền amber chỉ hiện khi ô chưa được chọn, vì ô đang chọn đã có viền riêng.

Bảy chỗ sửa bằng Edit tool:

**(a)** Import `useEffect`, `useRef` (dòng 1).

Tìm:

```tsx
import React, { useState } from 'react';
```

Thay bằng:

```tsx
import React, { useEffect, useRef, useState } from 'react';
```

**(b)** Thêm prop vào cuối `interface Props`.

Tìm:

```tsx
  onOperation: (action: 'MOVE' | 'BOOKING' | 'INSPECTION', visitId?: string) => void;
}
```

Thay bằng:

```tsx
  onOperation: (action: 'MOVE' | 'BOOKING' | 'INSPECTION', visitId?: string) => void;
  /** Vị trí cần làm nổi bật khi mở từ nút "Xem sơ đồ" của lưới Tồn bãi. */
  highlightSlotId?: string;
}
```

**(c)** Nhận prop.

Tìm:

```tsx
export function YardSiteMap({ onContainer, onAssign, onOperation }: Props) {
```

Thay bằng:

```tsx
export function YardSiteMap({ onContainer, onAssign, onOperation, highlightSlotId }: Props) {
```

**(d)** Block ban đầu lấy theo slot được làm nổi.

Tìm:

```tsx
  const [blockCode, setBlockCode] = useState('');
```

Thay bằng:

```tsx
  const [blockCode, setBlockCode] = useState(
    () => yardSlots.find((s) => s.id === highlightSlotId)?.blockCode ?? '',
  );
```

**(e)** Effect xử lý khi `highlightSlotId` đổi, ngay sau state `search`.

Tìm:

```tsx
  const [search, setSearch] = useState('');
```

Thay bằng:

```tsx
  const [search, setSearch] = useState('');
  const handledHighlight = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!highlightSlotId) {
      handledHighlight.current = undefined;
      return;
    }
    if (handledHighlight.current === highlightSlotId) return;
    const slot = yardSlots.find((s) => s.id === highlightSlotId);
    if (!slot) return;
    handledHighlight.current = highlightSlotId;
    setBlockCode(slot.blockCode);
    setTier('ALL');
    window.requestAnimationFrame(() => {
      document
        .querySelector('[data-highlighted="true"]:not([data-compact])')
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }, [highlightSlotId, yardSlots]);
```

**(f)** Đánh dấu ô trên nút của từng slot (sau `data-color-key`).

Tìm:

```tsx
        data-color-key={a.key}
```

Thay bằng:

```tsx
        data-color-key={a.key}
        data-highlighted={s.id === highlightSlotId ? 'true' : undefined}
        data-compact={compact ? 'true' : undefined}
```

**(g)** Viền amber trên `className` của cùng nút đó (thêm một biểu thức ở cuối chuỗi).

Tìm:

```tsx
        className={`rounded border text-left transition hover:ring-2 hover:ring-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${compact ? 'px-2 py-1 min-w-0' : 'p-2 min-w-[140px]'} ${s.id === selectedId ? 'ring-2 ring-slate-900' : ''}`}
```

Thay bằng:

```tsx
        className={`rounded border text-left transition hover:ring-2 hover:ring-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${compact ? 'px-2 py-1 min-w-0' : 'p-2 min-w-[140px]'} ${s.id === selectedId ? 'ring-2 ring-slate-900' : ''} ${s.id === highlightSlotId && s.id !== selectedId ? 'ring-2 ring-amber-500 ring-offset-2' : ''}`}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardSiteMap.render.test.tsx`
Expected: `ℹ pass 2`, `ℹ fail 0`.

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/web typecheck`
Expected: exit 0.
File đã đổi: `src/components/yard/YardSiteMap.tsx`, `src/components/yard/YardSiteMap.render.test.tsx`.

---

## Task 6: Viết lại `YardView` (4 tab + hộp thoại Xếp vị trí)

**Files:**
- Modify (ghi đè cả file): `src/components/YardView.tsx`
- Modify (ghi đè cả file): `src/components/yard/YardView.render.test.tsx`

- [ ] **Step 1: Ghi đè render test của `YardView` (sẽ FAIL)**

Ghi đè `src/components/yard/YardView.render.test.tsx` bằng nội dung sau (Write tool):

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { YardView } from '../YardView';

function contextFor(permissionCodes: string[]) {
  return {
    currentUser: { id: 'viewer', name: 'Viewer', role: 'MANAGER', permissionCodes },
    yardBlocks: [{ id: 'a', blockCode: 'A', name: 'Khu A', totalSlots: 1, occupiedSlots: 0, operational: true }],
    yardSlots: [
      {
        id: 's',
        blockCode: 'A',
        rowNo: '01',
        bayNo: '03',
        tierNo: '2',
        slotCode: 'A-01-03-2',
        operational: true,
        reeferPower: false,
        maxWeightKg: 30000,
      },
    ],
    containerVisits: [],
    holds: [],
    inspections: [],
    yardMovements: [],
    bookings: [],
    apiReady: true,
    isLoading: false,
  } as unknown as AppContextType;
}

type YardViewProps = React.ComponentProps<typeof YardView>;

function render(permissionCodes: string[], props: Partial<YardViewProps> = {}) {
  return renderToStaticMarkup(
    <AppContext.Provider value={contextFor(permissionCodes)}>
      <YardView onNavigate={() => {}} {...props} />
    </AppContext.Provider>,
  );
}

const pressedTab = (label: string) =>
  new RegExp(`aria-pressed="true"[^>]*>(?:(?!</button>)[\\s\\S])*${label}</button>`);

test('the yard page opens on the inventory grid with four tabs', () => {
  const html = render(['yard.read']);
  const nav = html.match(/<nav aria-label="Chế độ vận hành bãi"[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.equal((nav.match(/<button/g) ?? []).length, 4);
  for (const label of ['Tồn bãi', 'Sơ đồ bãi', 'Công việc trong bãi', 'Cấu hình bãi']) {
    assert.match(nav, new RegExp(`${label}</button>`));
  }
  assert.match(html, pressedTab('Tồn bãi'));
  assert.match(html, /aria-label="Tồn bãi"/);
  assert.match(html, /data-skeleton-row="true"/);
  assert.doesNotMatch(nav, /Sơ đồ 2D Bãi|Danh sách Vị trí|Xếp vị trí thủ công|Khu vực bãi/);
  assert.doesNotMatch(html, /ML Rerank|ML\/Rule ranking/);
});

test('manual placement is offered only to users who may update the yard', () => {
  assert.doesNotMatch(render(['yard.read']), />Xếp vị trí thủ công</);
  assert.match(render(['yard.read', 'yard.update']), />Xếp vị trí thủ công</);
});

test('a placement deep link opens the inventory tab with the placement dialog', () => {
  const html = render(['yard.read', 'yard.update'], { targetAssignVisitId: 'v1' });
  assert.match(html, pressedTab('Tồn bãi'));
  assert.match(html, /role="dialog" aria-modal="true" aria-label="Xếp vị trí container"/);
  assert.match(html, /aria-label="Đóng xếp vị trí"/);
});

test('an operation deep link opens the yard tasks tab', () => {
  const html = render(['yard.read'], { targetOperation: { type: 'YARD_MOVEMENT', id: 'm1' } });
  assert.match(html, pressedTab('Công việc trong bãi'));
  assert.doesNotMatch(html, /role="dialog" aria-modal="true" aria-label="Xếp vị trí container"/);
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardView.render.test.tsx`
Expected: `ℹ pass 1`, `ℹ fail 3`. Ba test đầu FAIL. Test `an operation deep link opens the yard tasks tab` đã PASS với bản cũ, vì tab công việc cũ cũng tên "Công việc trong bãi"; nó giữ deep link Work Queue không hỏng.

- [ ] **Step 3: Ghi đè `YardView.tsx`**

Những điểm chính:
- **Các tab cũ bỏ đi:**
  - "Sơ đồ 2D Bãi" thành "Sơ đồ bãi".
  - "Danh sách Vị trí" và "Khu vực bãi" gộp vào "Cấu hình bãi".
  - Tab "Xếp vị trí thủ công" thành hộp thoại.
- **Lưới luôn được mount** và chỉ ẩn bằng `hidden`, nên bộ lọc còn nguyên khi chuyển tab. Quay lại "Tồn bãi" từ tab khác thì tăng `reloadKey` để số liệu mới.
- **Hộp thoại Xếp vị trí:**
  - mở từ nút "Xếp vị trí thủ công", từ thao tác trên dòng, từ ô trống trên sơ đồ, hoặc từ deep link `targetAssignVisitId`;
  - dùng `useYardDialogFocus` để giữ focus và đóng bằng Esc;
  - đóng hộp thoại thì tăng `reloadKey`.
- **Bấm một dòng:** nếu visit có trong `containerVisits` của `AppContext` thì mở `ContainerInspector`; nếu không thì `onNavigate('containers', visitId)`.
- **Deep link:**
  - `targetOperation` mở tab "Công việc trong bãi" và truyền xuống `YardOperations` như trước;
  - `targetAssignVisitId` mở tab "Tồn bãi" kèm hộp thoại.

Ghi đè `src/components/YardView.tsx` bằng nội dung sau (Write tool):

```tsx
import { useEffect, useState } from 'react';
import { ArrowRightLeft, Grid, Settings2, Table2, Warehouse, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavTabId } from '../navigation-modules';
import type { OperationType } from '../navigation';
import { hasWebPermission } from '../services/permissions';
import type { YardInventoryRow } from '../types';
import { ContainerInspector } from './ContainerInspector';
import { YardAssignment } from './yard/YardAssignment';
import { YardConfigPanel } from './yard/YardConfigPanel';
import { YardInventoryGrid } from './yard/YardInventoryGrid';
import { YardOperations } from './yard/YardOperations';
import { YardSiteMap } from './yard/YardSiteMap';
import { useYardDialogFocus } from './yard/useYardDialogFocus';

interface Props {
  targetOperation?: { type: OperationType; id: string; visitId?: string };
  onNavigate: (tab: NavTabId, contextId?: string) => void;
  targetAssignVisitId?: string;
}

type YardTab = 'INVENTORY' | 'MAP' | 'TASKS' | 'CONFIG';
type YardAction = 'MOVE' | 'BOOKING' | 'INSPECTION';

const TABS = [
  ['INVENTORY', 'Tồn bãi', Table2],
  ['MAP', 'Sơ đồ bãi', Grid],
  ['TASKS', 'Công việc trong bãi', ArrowRightLeft],
  ['CONFIG', 'Cấu hình bãi', Settings2],
] as const;

export function YardView({ onNavigate, targetAssignVisitId, targetOperation }: Props) {
  const { containerVisits, currentUser } = useApp();
  const [tab, setTab] = useState<YardTab>(targetOperation ? 'TASKS' : 'INVENTORY');
  const [operation, setOperation] = useState<{
    action?: YardAction;
    visitId?: string;
    target?: Props['targetOperation'];
  }>({ target: targetOperation, visitId: targetOperation?.visitId });
  const [assign, setAssign] = useState<{ visitId?: string; slotCode?: string } | undefined>(
    targetAssignVisitId ? { visitId: targetAssignVisitId } : undefined,
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [inspectedVisitId, setInspectedVisitId] = useState<string>();
  const [highlightSlotId, setHighlightSlotId] = useState<string>();
  const canAssign = hasWebPermission(currentUser, 'yard.update');

  useEffect(() => {
    if (targetAssignVisitId) {
      setTab('INVENTORY');
      setAssign({ visitId: targetAssignVisitId });
    }
  }, [targetAssignVisitId]);

  const closeAssign = () => {
    setAssign(undefined);
    setReloadKey((key) => key + 1);
  };
  const assignDialog = useYardDialogFocus(!!assign, closeAssign);

  const openTab = (next: YardTab) => {
    if (next === 'TASKS') setOperation({});
    if (next === 'INVENTORY' && tab !== 'INVENTORY') setReloadKey((key) => key + 1);
    setHighlightSlotId(undefined);
    setTab(next);
  };

  const openOperation = (action: YardAction, visitId?: string) => {
    setOperation({ action, visitId });
    setTab('TASKS');
  };

  const showOnMap = (row: YardInventoryRow) => {
    setHighlightSlotId(row.location?.slotId);
    setTab('MAP');
  };

  const openContainer = (visitId: string) => {
    if (containerVisits.some((visit) => visit.id === visitId)) setInspectedVisitId(visitId);
    else onNavigate('containers', visitId);
  };
  const inspectedVisit = containerVisits.find((visit) => visit.id === inspectedVisitId);

  return (
    <div className="space-y-4">
      <header className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap gap-4 items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Warehouse size={20} className="text-blue-600" />
            Vận hành Bãi Container
          </h2>
          <p className="text-xs text-slate-500 mt-1">Tồn bãi, sơ đồ, công việc và cấu hình bãi</p>
        </div>
        <nav
          aria-label="Chế độ vận hành bãi"
          className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold"
        >
          {TABS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => openTab(id)}
              className={`px-3 py-2 rounded-md flex items-center gap-2 ${tab === id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </nav>
      </header>
      <div hidden={tab !== 'INVENTORY'}>
        <YardInventoryGrid
          reloadKey={reloadKey}
          onOpenContainer={openContainer}
          onMove={(row) => openOperation('MOVE', row.visitId)}
          onInspect={(row) => openOperation('INSPECTION', row.visitId)}
          onAssign={(row) => setAssign({ visitId: row?.visitId })}
          onShowOnMap={showOnMap}
        />
      </div>
      {tab === 'MAP' && (
        <>
          <div className="border border-amber-200 bg-amber-50 rounded-lg px-4 py-3 text-xs text-amber-900">
            <strong>Thuật toán xếp vị trí:</strong> Đang trong quá trình phát triển
            {canAssign && (
              <button
                type="button"
                onClick={() => setAssign({})}
                className="ml-3 underline font-semibold"
              >
                Chọn vị trí thủ công
              </button>
            )}
          </div>
          <YardSiteMap
            highlightSlotId={highlightSlotId}
            onContainer={(id) => onNavigate('containers', id)}
            onAssign={(slotCode) => setAssign({ slotCode })}
            onOperation={openOperation}
          />
        </>
      )}
      {tab === 'TASKS' && (
        <YardOperations
          key={`${operation.action ?? ''}:${operation.visitId ?? ''}`}
          targetOperation={operation.target}
          initialAction={operation.action}
          initialVisitId={operation.visitId}
        />
      )}
      {tab === 'CONFIG' && <YardConfigPanel onNavigate={onNavigate} />}
      {assign && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <section
            ref={assignDialog.ref}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Xếp vị trí container"
            className="bg-slate-50 rounded-xl p-5 w-full max-w-5xl max-h-[90vh] overflow-y-auto"
            onKeyDown={assignDialog.onKeyDown}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">Xếp vị trí container</h3>
              <button
                type="button"
                aria-label="Đóng xếp vị trí"
                onClick={closeAssign}
                className="p-2"
              >
                <X size={17} />
              </button>
            </div>
            <YardAssignment
              key={`${assign.visitId ?? ''}:${assign.slotCode ?? ''}`}
              targetVisitId={assign.visitId}
              initialSlotCode={assign.slotCode ?? ''}
            />
          </section>
        </div>
      )}
      {inspectedVisit && (
        <ContainerInspector
          visit={inspectedVisit}
          onClose={() => setInspectedVisitId(undefined)}
          onViewEir={(containerNumber) => {
            setInspectedVisitId(undefined);
            onNavigate('eir', containerNumber);
          }}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run (cwd `apps/web`): `pnpm exec tsx --test src/components/yard/YardView.render.test.tsx`
Expected: `ℹ pass 4`, `ℹ fail 0`.

- [ ] **Step 5: Chạy mọi test trong thư mục bãi**

Run (cwd `apps/web`): `pnpm exec tsx --test "src/components/yard/*.test.ts" "src/components/yard/*.test.tsx"`
Expected: `ℹ fail 0`. Lúc viết plan là `ℹ tests 60`: 27 test mới hoặc viết lại (11 model + 8 lưới + 2 cấu hình + 2 sơ đồ + 4 YardView) cộng các test bãi sẵn có (`yard-model`, `yard-operation-form`, `YardOperations`).

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/web typecheck`
Expected: exit 0.
File đã đổi: `src/components/YardView.tsx`, `src/components/yard/YardView.render.test.tsx`.

---

## Task 7: Kiểm tra cuối plan 02

**Files:** không đổi file.

- [ ] **Step 1: Chạy mọi test web**

Run (cwd `apps/web`): `pnpm exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"`
Expected: `ℹ fail 0`. Lúc viết plan, bản sao mã đã áp dụng đủ plan này có 169 test. Số có thể khác nếu main đã đổi; điều kiện đạt là `ℹ fail 0`. Nếu có test cũ FAIL mà không liên quan file của plan, ghi tên test và lỗi rồi dừng lại báo cáo; đừng sửa test cũ cho qua.

- [ ] **Step 2: Typecheck web**

Run: `pnpm --filter @icd/web typecheck`
Expected: exit 0.

- [ ] **Step 3: Typecheck và test API (spec §5.3)**

Run: `pnpm --filter @icd/api typecheck`
Expected: exit 0.
Run: `pnpm --filter @icd/api test -- src/modules/yard`
Expected: mọi suite PASS (đã gồm 4 spec mới của plan 01).

- [ ] **Step 4: Kiểm tra trên trình duyệt (web 5174, API 3002)**

Đăng nhập bằng tài khoản dev và mở trang Bãi. Kiểm từng mục:

1. Tab "Tồn bãi" được chọn sẵn. Dải KPI có số; bảng có dòng, hoặc "Bãi đang trống" nếu ICD chưa có container trong bãi.
2. Gõ số container: khoảng 300 ms sau khi dừng gõ, bảng lọc lại. Tab Network chỉ có một request `/api/yard/inventory?...search=...` cho mỗi lần dừng gõ.
3. Lọc:
   - bấm chip "Hold", ô KPI "Quá hạn lưu" và chọn một Block: trang về 1, bảng đổi theo;
   - khi kết quả rỗng thì hiện "Không có container khớp bộ lọc" + "Xoá bộ lọc".
4. Bấm header "Lưu bãi", "Vị trí", "Container": thứ tự dòng đổi; bấm lần hai thì đảo chiều.
5. Đổi cỡ trang 25/50/100 và bấm "Trang sau" (nếu đủ dòng): chân bảng hiện đúng `a–b / tổng container`.
6. Bấm một dòng: panel chi tiết container mở bên phải, hoặc chuyển sang trang Containers nếu visit chưa có trong dữ liệu đã tải.
7. "Xem sơ đồ" trên dòng có vị trí: tab "Sơ đồ bãi" mở đúng block; ô đó có viền amber và được cuộn vào giữa.
8. Hộp thoại Xếp vị trí:
   - "Xếp vị trí" trên dòng chưa có vị trí, hoặc "Xếp vị trí thủ công" trên thanh lọc, mở hộp thoại;
   - Esc hoặc nút X đóng hộp thoại; đóng xong lưới tải lại.
9. "Di chuyển" / "Kiểm định": tab "Công việc trong bãi" mở với container đã chọn sẵn.
10. Tab "Cấu hình bãi" có cả "Block & vị trí" và "Khu vực bãi"; tạo Block/Slot/Khu vực chạy như trước (nếu có quyền `yard.configure`).
11. Từ Work Queue, mở một việc xếp vị trí: trang Bãi mở tab "Tồn bãi" kèm hộp thoại Xếp vị trí.
12. Console trình duyệt không có lỗi React mới.

Thiếu nút thao tác khi tài khoản thiếu `yard.move` / `yard.inspect` / `yard.update` là đúng thiết kế. Nếu request trả `403`, tài khoản thiếu quyền `yard.read`: ghi lại và báo; đừng tự chạy seed quyền.

- [ ] **Step 5: Checkpoint tổng**

File mới (dưới `apps/web/src/`):
- `services/mappers/yard-inventory.mapper.ts`
- `services/mappers/yard-inventory.mapper.test.ts`
- `components/yard/yard-inventory.fixtures.ts`
- `components/yard/yard-inventory-model.ts`
- `components/yard/yard-inventory-model.test.ts`
- `components/yard/useYardInventory.ts`
- `components/yard/YardInventoryGrid.tsx`
- `components/yard/YardInventoryGrid.render.test.tsx`
- `components/yard/YardConfigPanel.tsx`
- `components/yard/YardConfigPanel.render.test.tsx`
- `components/yard/YardSiteMap.render.test.tsx`

File sửa: `types.ts`, `services/api/yard.service.ts`, `components/yard/YardSiteMap.tsx`, `components/YardView.tsx`, `components/yard/YardView.render.test.tsx`.

Không thêm package, không đổi API ngoài plan 01.
