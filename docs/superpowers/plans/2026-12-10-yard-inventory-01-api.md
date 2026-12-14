# Trang Bãi kiểu ContPark — Plan 01: API `GET /yard/inventory`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm endpoint chỉ đọc `GET /api/yard/inventory`. Endpoint trả lưới Tồn bãi: mọi container `IN_YARD` của ICD, có vị trí, số ngày lưu, cờ Hold/kiểm định/sửa chữa, việc đang chờ, trạng thái dòng do server tính, phân trang và một khối `summary` cho dải KPI.

**Architecture:**
- Hàm thuần trong `modules/yard/inventory/`:
  - `classifyInventoryRow`: phân loại `HOLD` / `AWAITING_SLOT` / `ATTENTION` / `READY`.
  - `computeDwellDays`: số ngày lưu bãi.
  - `compareInventoryRows`: sắp xếp.
- `YardInventoryQueryService.listInventory` truy vấn hai pha:
  - **Pha 1:** tải gọn toàn bộ `IN_YARD` của ICD, tính trạng thái và `summary`, rồi lọc, sắp xếp và cắt trang trong bộ nhớ.
  - **Pha 2:** chỉ tải chi tiết cho các dòng của trang và gọi `WorkflowStageService.annotateVisits`.
- Controller thêm một route. `YardModule` import `WorkflowModule`.
- Không đổi schema, không migration, không ghi DB.

**Tech Stack:**
- NestJS 12, Prisma 7 (MySQL), TypeScript (`strict`, `noUncheckedIndexedAccess`).
- class-validator / class-transformer.
- Jest 30 + ts-jest, diagnostics bật: lỗi type trong spec làm test FAIL.

**Spec:** `docs/superpowers/specs/2026-12-10-yard-inventory-contpark-design.md` (§3, §5.1).

**Plan kế tiếp:** `2026-12-10-yard-inventory-02-web.md` dùng endpoint này. Phải xong plan 01 trước.

---

## 0. Môi trường và lệnh

**Nơi chạy**
- Mọi lệnh chạy ở **main checkout** `D:\Project\Đồ Án 4 +Mobile\icd-management`, nhánh `feat/logistics-interface-refresh`.
- Đường dẫn file trong plan tính từ `apps/api/`, trừ khi ghi rõ khác.

**Addendum X-1**
- Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore`. Không tạo worktree. Không `pnpm install`.
- Không `prisma migrate reset` hay force-reset. Không in nội dung `.env`.
- Bước **Checkpoint** thay cho bước Commit: chạy test + typecheck liên quan, rồi ghi danh sách file đã đổi.

**Lệnh dùng xuyên suốt** (cwd = main checkout):

| Mục đích | Lệnh | Kết quả mong đợi khi đạt |
|---|---|---|
| Chạy một spec | `pnpm --filter @icd/api test -- <đường-dẫn-spec>` | `Tests: N passed, N total` |
| Chạy mọi spec của module bãi | `pnpm --filter @icd/api test -- src/modules/yard` | toàn bộ PASS |
| Typecheck API | `pnpm --filter @icd/api typecheck` | exit 0, không có dòng `error TS` |

**Ghi chú**
- `<đường-dẫn-spec>` viết dạng `src/modules/...spec.ts`; jest dùng nó làm regex khớp đường dẫn.
- Typecheck API loại trừ `*.spec.ts`. Lỗi type trong spec chỉ lộ ra khi chạy jest.
- `noUncheckedIndexedAccess` đang bật: `arr[0]` có kiểu `T | undefined`. Mã và test trong plan đã tính tới điều này; đừng bỏ các kiểm tra `if (!x)`.
- Server preview `main-api` (cổng 3002) chạy `nest start --watch`, tự nạp lại khi file đổi.

---

## File Structure

**Tạo mới** (dưới `apps/api/src/modules/yard/`)

| File | Trách nhiệm |
|---|---|
| `inventory/yard-inventory.types.ts` | Hằng số trạng thái/trường sắp xếp và kiểu dữ liệu trả về |
| `inventory/yard-inventory-status.ts` | Hàm thuần `classifyInventoryRow`, `computeDwellDays`, `compareInventoryRows` |
| `inventory/yard-inventory-status.spec.ts` | Test hàm thuần |
| `dto/query-yard-inventory.dto.ts` | DTO tham số, chỉ validate |
| `dto/query-yard-inventory.dto.spec.ts` | Test validate DTO |
| `services/yard-inventory-query.service.ts` | `YardInventoryQueryService.listInventory`, chỉ đọc |
| `services/yard-inventory-query.service.spec.ts` | Test service với Prisma giả lập |
| `yard.controller.inventory.spec.ts` | Test route: quyền, đường dẫn, chuyển tiếp service |

**Sửa**

| File | Thay đổi |
|---|---|
| `yard.controller.ts` | Inject `YardInventoryQueryService`; thêm `GET yard/inventory` |
| `yard.module.ts` | `imports` thêm `WorkflowModule`; `providers` thêm `YardInventoryQueryService` |

**Không phụ thuộc vòng:** `WorkflowModule` chỉ import `PrismaModule` và `forwardRef(() => ContainersModule)`, không import `YardModule`. Vì vậy `YardModule` import thẳng `WorkflowModule`, không cần `forwardRef`. Nếu Nest vẫn báo `Nest can't resolve dependencies` khi khởi động, xem Task 4 Step 6.

---

## Task 1: Kiểu dữ liệu và hàm thuần phân loại / số ngày lưu / sắp xếp

**Files:**
- Create: `src/modules/yard/inventory/yard-inventory.types.ts`
- Create: `src/modules/yard/inventory/yard-inventory-status.ts`
- Test: `src/modules/yard/inventory/yard-inventory-status.spec.ts`

- [ ] **Step 1: Tạo file kiểu dữ liệu**

File này chỉ chứa kiểu và hằng số, không có logic nên không cần test riêng.

```ts
// src/modules/yard/inventory/yard-inventory.types.ts
import type { PaginationMeta } from '../../../common/dto/pagination-query.dto';
import type {
  ContainerCategory,
  ContainerInspectionStatus,
  ContainerRepairStatus,
  ContainerSize,
  ContainerType,
  FullEmptyStatus,
  OperationalHoldType,
  YardMovementStatus,
} from '../../../generated/prisma/client';
import type { WorkflowStage } from '../../workflow/utils/workflow-stage.util';

export const YARD_INVENTORY_ROW_STATUSES = ['HOLD', 'ATTENTION', 'READY', 'AWAITING_SLOT'] as const;
export type YardInventoryRowStatus = (typeof YARD_INVENTORY_ROW_STATUSES)[number];

export const YARD_INVENTORY_SORT_FIELDS = ['dwellDays', 'location', 'containerNumber'] as const;
export type YardInventorySortField = (typeof YARD_INVENTORY_SORT_FIELDS)[number];

export interface YardInventoryLocation {
  slotId: string;
  blockCode: string;
  zoneId: string | null;
  bayNo: string;
  rowNo: string;
  tierNo: string;
  slotCode: string | null;
  /** ContainerLocationLog.startedAt; JSON hoá thành chuỗi ISO. */
  since: Date;
}

export interface YardInventoryHold {
  id: string;
  source: 'OPERATIONAL' | 'INSPECTION';
  holdType: OperationalHoldType | 'INSPECTION';
  reason: string | null;
}

export interface YardInventoryRow {
  visitId: string;
  containerNumber: string;
  isoCode: string;
  size: ContainerSize;
  type: ContainerType;
  fullEmptyStatus: FullEmptyStatus;
  category: ContainerCategory;
  shippingLine: { id: string; scacCode: string; name: string } | null;
  consignee: { id: string; name: string } | null;
  /** null = container chưa có vị trí (chờ xếp). */
  location: YardInventoryLocation | null;
  gateInAt: Date | null;
  dwellDays: number;
  freeDaysLimit: number;
  isOverstay: boolean;
  holds: YardInventoryHold[];
  /** Trên thực tế chỉ PENDING hoặc IN_PROGRESS. */
  openInspection: { id: string; status: ContainerInspectionStatus } | null;
  repairStatus: ContainerRepairStatus | null;
  /** Trên thực tế chỉ PENDING hoặc IN_PROGRESS. */
  pendingMovement: { id: string; status: YardMovementStatus; toSlotCode: string | null } | null;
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

export interface YardInventoryResponse {
  items: YardInventoryRow[];
  meta: PaginationMeta;
  summary: YardInventorySummary;
}
```

- [ ] **Step 2: Viết test thất bại cho hàm thuần**

```ts
// src/modules/yard/inventory/yard-inventory-status.spec.ts
import { ContainerRepairStatus } from '../../../generated/prisma/client';
import {
  classifyInventoryRow,
  compareInventoryRows,
  computeDwellDays,
  type InventoryClassificationInput,
  type InventorySortable,
} from './yard-inventory-status';
import type { YardInventorySortField } from './yard-inventory.types';

const READY_INPUT: InventoryClassificationInput = {
  activeHoldCount: 0,
  openTroubleCaseCount: 0,
  hasLocation: true,
  openInspectionCount: 0,
  repairStatus: null,
  pendingMovementCount: 0,
};

describe('classifyInventoryRow', () => {
  it('returns READY when nothing blocks or waits on the container', () => {
    expect(classifyInventoryRow(READY_INPUT)).toBe('READY');
  });

  it('returns HOLD for an active hold (operational or unresolved inspection hold)', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, activeHoldCount: 1 })).toBe('HOLD');
  });

  it('returns HOLD for an open trouble case', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, openTroubleCaseCount: 1 })).toBe('HOLD');
  });

  it('lets HOLD win over AWAITING_SLOT', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, activeHoldCount: 1, hasLocation: false })).toBe('HOLD');
  });

  it('returns AWAITING_SLOT when there is no open location', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, hasLocation: false })).toBe('AWAITING_SLOT');
  });

  it('lets AWAITING_SLOT win over ATTENTION', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, hasLocation: false, openInspectionCount: 1 })).toBe(
      'AWAITING_SLOT',
    );
  });

  const attentionCases: Array<[string, Partial<InventoryClassificationInput>]> = [
    ['an open inspection', { openInspectionCount: 1 }],
    ['a pending movement', { pendingMovementCount: 1 }],
    ['a pending repair', { repairStatus: ContainerRepairStatus.PENDING }],
    ['a repair in progress', { repairStatus: ContainerRepairStatus.IN_PROGRESS }],
  ];

  it.each(attentionCases)('returns ATTENTION for %s', (_label, patch) => {
    expect(classifyInventoryRow({ ...READY_INPUT, ...patch })).toBe('ATTENTION');
  });

  it('ignores finished or cancelled repairs', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, repairStatus: ContainerRepairStatus.COMPLETED })).toBe('READY');
    expect(classifyInventoryRow({ ...READY_INPUT, repairStatus: ContainerRepairStatus.CANCELLED })).toBe('READY');
  });
});

describe('computeDwellDays', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');

  it('returns 0 when gateInAt is null', () => {
    expect(computeDwellDays(null, now)).toBe(0);
  });

  it('returns 0 for less than one day', () => {
    expect(computeDwellDays(new Date('2026-12-10T00:00:00.000Z'), now)).toBe(0);
  });

  it('returns 1 for exactly one day', () => {
    expect(computeDwellDays(new Date('2026-12-09T12:00:00.000Z'), now)).toBe(1);
  });

  it('rounds partial days down', () => {
    expect(computeDwellDays(new Date('2026-12-08T12:00:01.000Z'), now)).toBe(1);
  });
});

describe('compareInventoryRows', () => {
  function row(
    containerNumber: string,
    dwellDays: number,
    location: [blockCode: string, bayNo: string, rowNo: string, tierNo: string] | null = null,
  ): InventorySortable {
    return {
      containerNumber,
      dwellDays,
      location: location
        ? { blockCode: location[0], bayNo: location[1], rowNo: location[2], tierNo: location[3] }
        : null,
    };
  }

  function order(rows: InventorySortable[], sortBy: YardInventorySortField, sortOrder: 'asc' | 'desc'): string[] {
    return [...rows]
      .sort((a, b) => compareInventoryRows(a, b, sortBy, sortOrder))
      .map((item) => item.containerNumber);
  }

  const located = [
    row('C1', 1, ['A', '10', '01', '1']),
    row('C2', 1, ['A', '2', '01', '1']),
    row('C3', 1),
    row('C4', 1, ['B', '1', '01', '1']),
  ];

  it('sorts locations ascending with numeric comparison and keeps awaiting rows last', () => {
    expect(order(located, 'location', 'asc')).toEqual(['C2', 'C1', 'C4', 'C3']);
  });

  it('keeps awaiting rows last when sorting locations descending', () => {
    expect(order(located, 'location', 'desc')).toEqual(['C4', 'C1', 'C2', 'C3']);
  });

  it('breaks location ties by container number ascending', () => {
    const tied = [row('MSKU2', 1, ['A', '1', '1', '1']), row('MSKU1', 1, ['A', '1', '1', '1'])];
    expect(order(tied, 'location', 'desc')).toEqual(['MSKU1', 'MSKU2']);
  });

  it('sorts dwell days descending and breaks ties by container number ascending', () => {
    const rows = [row('MSKU2', 5), row('MSKU1', 5), row('MSKU3', 9)];
    expect(order(rows, 'dwellDays', 'desc')).toEqual(['MSKU3', 'MSKU1', 'MSKU2']);
  });

  it('sorts container numbers in both directions', () => {
    const rows = [row('TGHU1', 0), row('CAIU1', 0), row('MSKU1', 0)];
    expect(order(rows, 'containerNumber', 'asc')).toEqual(['CAIU1', 'MSKU1', 'TGHU1']);
    expect(order(rows, 'containerNumber', 'desc')).toEqual(['TGHU1', 'MSKU1', 'CAIU1']);
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/yard/inventory/yard-inventory-status.spec.ts`
Expected: FAIL, `Cannot find module './yard-inventory-status'`.

- [ ] **Step 4: Viết hàm thuần**

```ts
// src/modules/yard/inventory/yard-inventory-status.ts
import type { PaginationSortOrder } from '../../../common/dto/pagination-query.dto';
import { ContainerRepairStatus } from '../../../generated/prisma/client';
import type { YardInventoryRowStatus, YardInventorySortField } from './yard-inventory.types';

export const DAY_MS = 86_400_000;

const UNFINISHED_REPAIR_STATUSES: ReadonlySet<ContainerRepairStatus> = new Set([
  ContainerRepairStatus.PENDING,
  ContainerRepairStatus.IN_PROGRESS,
]);

export interface InventoryClassificationInput {
  /** Hold vận hành ACTIVE + Hold kiểm định chưa giải phóng. */
  activeHoldCount: number;
  openTroubleCaseCount: number;
  hasLocation: boolean;
  openInspectionCount: number;
  repairStatus: ContainerRepairStatus | null;
  pendingMovementCount: number;
}

/** Xét theo thứ tự HOLD → AWAITING_SLOT → ATTENTION → READY; dừng ở luật đầu tiên đúng. */
export function classifyInventoryRow(input: InventoryClassificationInput): YardInventoryRowStatus {
  if (input.activeHoldCount > 0 || input.openTroubleCaseCount > 0) return 'HOLD';
  if (!input.hasLocation) return 'AWAITING_SLOT';
  const repairUnfinished = input.repairStatus !== null && UNFINISHED_REPAIR_STATUSES.has(input.repairStatus);
  if (input.openInspectionCount > 0 || input.pendingMovementCount > 0 || repairUnfinished) return 'ATTENTION';
  return 'READY';
}

/** Cùng công thức với ReportSummaryService: số ngày tròn kể từ gate-in. */
export function computeDwellDays(gateInAt: Date | null, now: Date): number {
  if (!gateInAt) return 0;
  return Math.floor((now.getTime() - gateInAt.getTime()) / DAY_MS);
}

export interface InventorySortable {
  containerNumber: string;
  dwellDays: number;
  location: { blockCode: string; bayNo: string; rowNo: string; tierNo: string } | null;
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function compareLocations(
  a: NonNullable<InventorySortable['location']>,
  b: NonNullable<InventorySortable['location']>,
): number {
  return (
    collator.compare(a.blockCode, b.blockCode) ||
    collator.compare(a.bayNo, b.bayNo) ||
    collator.compare(a.rowNo, b.rowNo) ||
    collator.compare(a.tierNo, b.tierNo)
  );
}

/**
 * - `location`: dòng chờ xếp vị trí luôn ở cuối, bất kể chiều sắp xếp.
 * - Hoà thì so số container tăng dần (trừ khi đang sắp theo số container).
 */
export function compareInventoryRows(
  a: InventorySortable,
  b: InventorySortable,
  sortBy: YardInventorySortField,
  sortOrder: PaginationSortOrder,
): number {
  const direction = sortOrder === 'asc' ? 1 : -1;
  const byContainer = collator.compare(a.containerNumber, b.containerNumber);

  if (sortBy === 'containerNumber') return direction * byContainer;

  if (sortBy === 'location') {
    if (a.location && b.location) return direction * compareLocations(a.location, b.location) || byContainer;
    if (a.location) return -1;
    if (b.location) return 1;
    return byContainer;
  }

  return direction * (a.dwellDays - b.dwellDays) || byContainer;
}
```

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/yard/inventory/yard-inventory-status.spec.ts`
Expected: PASS, `Tests: 20 passed, 20 total` (11 classify + 4 dwell + 5 compare).

- [ ] **Step 6: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: exit 0.
File đã đổi: `inventory/yard-inventory.types.ts`, `inventory/yard-inventory-status.ts`, `inventory/yard-inventory-status.spec.ts`.

---

## Task 2: DTO `QueryYardInventoryDto`

**Files:**
- Create: `src/modules/yard/dto/query-yard-inventory.dto.ts`
- Test: `src/modules/yard/dto/query-yard-inventory.dto.spec.ts`

- [ ] **Step 1: Viết test thất bại**

```ts
// src/modules/yard/dto/query-yard-inventory.dto.spec.ts
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { QueryYardInventoryDto } from './query-yard-inventory.dto';

async function parse(plain: Record<string, unknown>) {
  const dto = plainToInstance(QueryYardInventoryDto, plain);
  const errors = await validate(dto);
  return { dto, invalid: errors.map((error) => error.property) };
}

describe('QueryYardInventoryDto', () => {
  it('applies defaults: page 1, pageSize 50, sortBy dwellDays, sortOrder desc', async () => {
    const { dto, invalid } = await parse({});
    expect(invalid).toEqual([]);
    expect(dto).toMatchObject({ page: 1, pageSize: 50, sortBy: 'dwellDays', sortOrder: 'desc' });
  });

  it('accepts a full valid query from query-string values', async () => {
    const { dto, invalid } = await parse({
      page: '2',
      pageSize: '100',
      search: 'msku 123',
      blockCode: 'A',
      zoneId: '0b6f8a9e-3c1d-4f2a-9b7e-5d4c3b2a1f00',
      status: 'HOLD',
      overstay: 'true',
      sortBy: 'location',
      sortOrder: 'asc',
    });
    expect(invalid).toEqual([]);
    expect(dto).toMatchObject({ page: 2, pageSize: 100, status: 'HOLD', overstay: true, sortBy: 'location' });
  });

  it('turns overstay "false" into false', async () => {
    const { dto, invalid } = await parse({ overstay: 'false' });
    expect(invalid).toEqual([]);
    expect(dto.overstay).toBe(false);
  });

  const invalidCases: Array<[string, Record<string, unknown>]> = [
    ['pageSize', { pageSize: '201' }],
    ['sortBy', { sortBy: 'createdAt' }],
    ['status', { status: 'BROKEN' }],
    ['overstay', { overstay: 'yes' }],
    ['zoneId', { zoneId: 'zone-1' }],
    ['search', { search: 'X'.repeat(21) }],
    ['blockCode', { blockCode: 'B'.repeat(51) }],
  ];

  it.each(invalidCases)('rejects an invalid %s', async (property, plain) => {
    const { invalid } = await parse(plain);
    expect(invalid).toContain(property);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/yard/dto/query-yard-inventory.dto.spec.ts`
Expected: FAIL, `Cannot find module './query-yard-inventory.dto'`.

- [ ] **Step 3: Viết DTO**

`blockCode` giới hạn 50 ký tự cho khớp cột `YardBlock.blockCode VarChar(50)`. `overstay` dùng mẫu `@Transform` của `master-data/dto/query-master-data.dto.ts`: giá trị lạ được giữ nguyên để `@IsBoolean` báo 400.

```ts
// src/modules/yard/dto/query-yard-inventory.dto.ts
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  YARD_INVENTORY_ROW_STATUSES,
  YARD_INVENTORY_SORT_FIELDS,
  type YardInventoryRowStatus,
  type YardInventorySortField,
} from '../inventory/yard-inventory.types';

export class QueryYardInventoryDto extends PaginationQueryDto {
  override pageSize = 50;

  @IsOptional()
  @IsIn(YARD_INVENTORY_SORT_FIELDS)
  override sortBy?: YardInventorySortField = 'dwellDays';

  @IsOptional()
  @IsString()
  @MaxLength(20)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  blockCode?: string;

  @IsOptional()
  @IsUUID()
  zoneId?: string;

  @IsOptional()
  @IsIn(YARD_INVENTORY_ROW_STATUSES)
  status?: YardInventoryRowStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  overstay?: boolean;
}
```

Ghi chú: `pageSize` và `sortBy` vẫn giữ decorator của lớp cha (`@Type(() => Number) @IsInt @Min(1) @Max(200)` và `@IsString @MaxLength(64)`). class-validator và class-transformer đọc metadata của cả lớp cha.

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/yard/dto/query-yard-inventory.dto.spec.ts`
Expected: PASS, `Tests: 10 passed, 10 total`.

Nếu test mặc định báo `pageSize: 20`: lớp con khởi tạo field sau lớp cha nên phải ra 50. Kiểm tra lại bạn có viết `override pageSize = 50;` trong thân lớp chưa (không phải chỉ khai báo kiểu).

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: exit 0.
File đã đổi: `dto/query-yard-inventory.dto.ts`, `dto/query-yard-inventory.dto.spec.ts`.

---

## Task 3: `YardInventoryQueryService` (hai pha)

**Files:**
- Create: `src/modules/yard/services/yard-inventory-query.service.ts`
- Test: `src/modules/yard/services/yard-inventory-query.service.spec.ts`

**Dữ liệu mẫu dùng trong test.** `now = 2026-12-10T00:00:00Z`, free days = 5, `capacity = 20`:

| Visit | Số container | Vị trí (block/zone/bay-row-tier) | Gate-in | Đếm / dữ kiện | rowStatus | Quá hạn | Việc chờ |
|---|---|---|---|---|---|---|---|
| v1 | MSKU0000001 | A / zone-a / 2-01-1 | 10 ngày trước | 1 Hold vận hành CUSTOMS | HOLD | có | 0 |
| v2 | MSKU0000002 | — | 2 ngày trước | — | AWAITING_SLOT | không | 0 |
| v3 | TGHU0000003 | A / zone-a / 10-01-1 | 3 ngày trước | 1 kiểm định mở | ATTENTION | không | 1 |
| v4 | TGHU0000004 | B / zone-b / 1-01-1 | 1 ngày trước | 1 booking + 2 WI; Hold kiểm định `insp-4` **đã giải phóng** | READY | không | 3 |
| v5 | CAIU0000005 | B / zone-b / 1-02-1 | 6 ngày trước | Hold kiểm định `insp-5` chưa giải phóng | HOLD | có | 0 |

Summary mong đợi: `inYard 5, capacity 20, occupied 4, utilizationPct 20, onHold 2, overstay 2, awaitingSlot 1, pendingTasks 4`.

- [ ] **Step 1: Viết test thất bại**

```ts
// src/modules/yard/services/yard-inventory-query.service.spec.ts
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import {
  ContainerCategory,
  ContainerInspectionStatus,
  ContainerSize,
  ContainerType,
  ContainerVisitStatus,
  FullEmptyStatus,
  OperationalHoldType,
} from '../../../generated/prisma/client';
import { QueryYardInventoryDto } from '../dto/query-yard-inventory.dto';
import { YardInventoryQueryService } from './yard-inventory-query.service';

const NOW = new Date('2026-12-10T00:00:00.000Z');
const ACTOR = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 86_400_000);
}

type Counts = {
  operationalHolds: number;
  inspections: number;
  yardMovements: number;
  inYardBookings: number;
  workInstructions: number;
  troubleCases: number;
};

type SlotFixture = { blockCode: string; zoneId: string; bayNo: string; rowNo: string; tierNo: string };

function lightVisit(id: string, containerNumber: string, gateInDays: number, slot: SlotFixture | null, counts: Partial<Counts> = {}) {
  return {
    id,
    gateInAt: daysAgo(gateInDays),
    repairStatus: null,
    container: { containerNumber },
    locationLogs: slot
      ? [
          {
            startedAt: daysAgo(gateInDays),
            yardSlot: {
              id: `slot-${id}`,
              bayNo: slot.bayNo,
              rowNo: slot.rowNo,
              tierNo: slot.tierNo,
              slotCode: `${slot.blockCode}-${slot.bayNo}-${slot.rowNo}-${slot.tierNo}`,
              yardBlock: { blockCode: slot.blockCode, zoneId: slot.zoneId },
            },
          },
        ]
      : [],
    _count: {
      operationalHolds: 0,
      inspections: 0,
      yardMovements: 0,
      inYardBookings: 0,
      workInstructions: 0,
      troubleCases: 0,
      ...counts,
    },
  };
}

function detailVisit(id: string, containerNumber: string) {
  return {
    id,
    state: ContainerVisitStatus.IN_YARD,
    category: ContainerCategory.IMPORT,
    createdAt: daysAgo(30),
    repairStatus: null,
    priorityFlag: false,
    fullEmptyStatus: FullEmptyStatus.FULL,
    container: { containerNumber, isoCode: '22G1', size: ContainerSize.SIZE_20, type: ContainerType.DRY },
    shippingLine: { id: 'line-1', scacCode: 'MAEU', name: 'Maersk' },
    consignee: null,
    operationalHolds: [] as Array<{ id: string; holdType: OperationalHoldType; reason: string }>,
    inspections: [] as Array<{ id: string; status: ContainerInspectionStatus }>,
    yardMovements: [] as Array<{ id: string; status: string; toSlot: { slotCode: string | null } }>,
  };
}

const LIGHT_VISITS = [
  lightVisit('v1', 'MSKU0000001', 10, { blockCode: 'A', zoneId: 'zone-a', bayNo: '2', rowNo: '01', tierNo: '1' }, {
    operationalHolds: 1,
  }),
  lightVisit('v2', 'MSKU0000002', 2, null),
  lightVisit('v3', 'TGHU0000003', 3, { blockCode: 'A', zoneId: 'zone-a', bayNo: '10', rowNo: '01', tierNo: '1' }, {
    inspections: 1,
  }),
  lightVisit('v4', 'TGHU0000004', 1, { blockCode: 'B', zoneId: 'zone-b', bayNo: '1', rowNo: '01', tierNo: '1' }, {
    inYardBookings: 1,
    workInstructions: 2,
  }),
  lightVisit('v5', 'CAIU0000005', 6, { blockCode: 'B', zoneId: 'zone-b', bayNo: '1', rowNo: '02', tierNo: '1' }),
];

function makeDetails() {
  const v1 = detailVisit('v1', 'MSKU0000001');
  v1.operationalHolds = [{ id: 'hold-1', holdType: OperationalHoldType.CUSTOMS, reason: 'Chờ thông quan' }];
  const v3 = detailVisit('v3', 'TGHU0000003');
  v3.inspections = [{ id: 'insp-3', status: ContainerInspectionStatus.PENDING }];
  return [v1, detailVisit('v2', 'MSKU0000002'), v3, detailVisit('v4', 'TGHU0000004'), detailVisit('v5', 'CAIU0000005')];
}

type VisitFindManyArgs = { where: { id?: { in: string[] } } };

function setup(lightVisits = LIGHT_VISITS) {
  const details = makeDetails();
  const prisma = {
    containerVisit: {
      findMany: jest.fn(async (args: VisitFindManyArgs) => {
        const ids = args.where.id?.in;
        return ids ? details.filter((detail) => ids.includes(detail.id)) : lightVisits;
      }),
    },
    containerInspection: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'insp-5', containerVisitId: 'v5', notes: 'Niêm chì không khớp' },
        { id: 'insp-4', containerVisitId: 'v4', notes: null },
      ]),
    },
    containerEvent: {
      findMany: jest.fn().mockResolvedValue([
        {
          createdAt: daysAgo(0),
          metadata: { inspectionId: 'insp-4', reason: 'Đã kiểm tra lại', resolvedById: 'user-9' },
        },
      ]),
    },
    yardSlot: { count: jest.fn().mockResolvedValue(20) },
    icdSetting: { findUnique: jest.fn().mockResolvedValue({ value: '5' }) },
  };
  const workflowStageService = {
    annotateVisits: jest.fn(async (_icdId: string, visits: Array<{ id: string }>) =>
      visits.map((visit) => ({ ...visit, workflowStage: 'IN_YARD' as const, hasOpenTroubleCase: false })),
    ),
  };
  const service = new YardInventoryQueryService(prisma as never, workflowStageService as never);
  return { prisma, workflowStageService, service };
}

function query(overrides: Partial<QueryYardInventoryDto> = {}): QueryYardInventoryDto {
  return Object.assign(new QueryYardInventoryDto(), overrides);
}

const FULL_SUMMARY = {
  inYard: 5,
  capacity: 20,
  occupied: 4,
  utilizationPct: 20,
  onHold: 2,
  overstay: 2,
  awaitingSlot: 1,
  pendingTasks: 4,
};

describe('YardInventoryQueryService.listInventory', () => {
  it('loads only IN_YARD visits of the actor ICD and counts capacity from operational slots', async () => {
    const { prisma, service } = setup();
    await service.listInventory(query(), ACTOR, NOW);

    expect(prisma.containerVisit.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { icdId: 'icd-1', state: ContainerVisitStatus.IN_YARD } }),
    );
    expect(prisma.yardSlot.count).toHaveBeenCalledWith({
      where: { operational: true, yardBlock: { icdId: 'icd-1', operational: true } },
    });
    expect(prisma.icdSetting.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { icdId_key: { icdId: 'icd-1', key: 'BILLING_FREE_STORAGE_DAYS' } } }),
    );
  });

  it('sorts by dwell days descending by default and returns page details in that order', async () => {
    const { service } = setup();
    const result = await service.listInventory(query(), ACTOR, NOW);

    expect(result.items.map((item) => item.containerNumber)).toEqual([
      'MSKU0000001',
      'CAIU0000005',
      'TGHU0000003',
      'MSKU0000002',
      'TGHU0000004',
    ]);
    expect(result.items.map((item) => item.rowStatus)).toEqual(['HOLD', 'HOLD', 'ATTENTION', 'AWAITING_SLOT', 'READY']);
    expect(result.meta).toEqual({ page: 1, pageSize: 50, total: 5, totalPages: 1 });
    expect(result.summary).toEqual(FULL_SUMMARY);
  });

  it('keeps the summary independent of filters', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ status: 'READY' }), ACTOR, NOW);

    expect(result.items.map((item) => item.visitId)).toEqual(['v4']);
    expect(result.meta.total).toBe(1);
    expect(result.summary).toEqual(FULL_SUMMARY);
  });

  const filterCases: Array<[string, Partial<QueryYardInventoryDto>, string[]]> = [
    ['status HOLD', { status: 'HOLD' }, ['v1', 'v5']],
    ['overstay', { overstay: true }, ['v1', 'v5']],
    ['blockCode B', { blockCode: 'B' }, ['v5', 'v4']],
    ['zoneId zone-a', { zoneId: 'zone-a' }, ['v1', 'v3']],
    ['search with spaces and lower case', { search: ' tghu 0000 ' }, ['v3', 'v4']],
  ];

  it.each(filterCases)('filters by %s', async (_label, overrides, expectedIds) => {
    const { service } = setup();
    const result = await service.listInventory(query(overrides), ACTOR, NOW);
    expect(result.items.map((item) => item.visitId)).toEqual(expectedIds);
  });

  it('paginates and loads details and workflow stages only for the page', async () => {
    const { prisma, workflowStageService, service } = setup();
    const result = await service.listInventory(
      query({ page: 2, pageSize: 2, sortBy: 'containerNumber', sortOrder: 'asc' }),
      ACTOR,
      NOW,
    );

    expect(result.items.map((item) => item.visitId)).toEqual(['v2', 'v3']);
    expect(result.meta).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(prisma.containerVisit.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: { in: ['v2', 'v3'] }, icdId: 'icd-1' } }),
    );
    expect(workflowStageService.annotateVisits).toHaveBeenCalledTimes(1);
    expect(workflowStageService.annotateVisits).toHaveBeenCalledWith('icd-1', [
      expect.objectContaining({ id: 'v2' }),
      expect.objectContaining({ id: 'v3' }),
    ]);
  });

  it('sorts by location with awaiting rows last', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ sortBy: 'location', sortOrder: 'asc' }), ACTOR, NOW);
    expect(result.items.map((item) => item.visitId)).toEqual(['v1', 'v3', 'v4', 'v5', 'v2']);
  });

  it('maps a row with operational and inspection holds, location and overstay', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ status: 'HOLD' }), ACTOR, NOW);
    const [v1, v5] = result.items;

    expect(v1).toMatchObject({
      visitId: 'v1',
      isoCode: '22G1',
      size: ContainerSize.SIZE_20,
      type: ContainerType.DRY,
      shippingLine: { id: 'line-1', scacCode: 'MAEU', name: 'Maersk' },
      location: { slotId: 'slot-v1', blockCode: 'A', zoneId: 'zone-a', bayNo: '2', rowNo: '01', tierNo: '1' },
      dwellDays: 10,
      freeDaysLimit: 5,
      isOverstay: true,
      holds: [{ id: 'hold-1', source: 'OPERATIONAL', holdType: OperationalHoldType.CUSTOMS, reason: 'Chờ thông quan' }],
      workflowStage: 'IN_YARD',
      hasOpenTroubleCase: false,
      pendingWorkCount: 0,
    });
    expect(v5).toMatchObject({
      visitId: 'v5',
      dwellDays: 6,
      isOverstay: true,
      holds: [{ id: 'insp-5', source: 'INSPECTION', holdType: 'INSPECTION', reason: 'Niêm chì không khớp' }],
    });
  });

  it('maps the open inspection and the pending work count', async () => {
    const { service } = setup();
    const result = await service.listInventory(query({ search: 'TGHU' }), ACTOR, NOW);
    const [v3, v4] = result.items;

    expect(v3).toMatchObject({ visitId: 'v3', openInspection: { id: 'insp-3', status: 'PENDING' }, pendingWorkCount: 1 });
    expect(v4).toMatchObject({ visitId: 'v4', rowStatus: 'READY', holds: [], pendingWorkCount: 3, pendingMovement: null });
  });

  it('returns zeros and skips the detail query for an empty ICD', async () => {
    const { prisma, workflowStageService, service } = setup([]);
    prisma.yardSlot.count.mockResolvedValue(0);
    prisma.containerInspection.findMany.mockResolvedValue([]);

    const result = await service.listInventory(query(), ACTOR, NOW);

    expect(result).toEqual({
      items: [],
      meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
      summary: {
        inYard: 0,
        capacity: 0,
        occupied: 0,
        utilizationPct: 0,
        onHold: 0,
        overstay: 0,
        awaitingSlot: 0,
        pendingTasks: 0,
      },
    });
    expect(prisma.containerVisit.findMany).toHaveBeenCalledTimes(1);
    expect(workflowStageService.annotateVisits).not.toHaveBeenCalled();
  });
});
```

Ghi chú về dữ liệu mẫu:
- Lọc `blockCode B` ra `['v5', 'v4']` vì mặc định sắp `dwellDays desc` (v5 6 ngày, v4 1 ngày).
- `containerEvent.findMany` được gọi qua `findInspectionHoldResolutions`, giải phóng `insp-4`. Vì vậy v4 vẫn READY.

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/yard/services/yard-inventory-query.service.spec.ts`
Expected: FAIL, `Cannot find module './yard-inventory-query.service'`.

- [ ] **Step 3: Viết service**

```ts
// src/modules/yard/services/yard-inventory-query.service.ts
import { Injectable } from '@nestjs/common';

import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import {
  ContainerInspectionResult,
  ContainerInspectionStatus,
  ContainerVisitStatus,
  InYardBookingStatus,
  OperationalHoldStatus,
  Prisma,
  TroubleCaseStatus,
  WorkInstructionStatus,
  YardMovementStatus,
} from '../../../generated/prisma/client';
import { settingNumber } from '../../settings/operational-settings';
import { WorkflowStageService } from '../../workflow/services/workflow-stage.service';
import type { WorkflowAnnotation } from '../../workflow/types/workflow-dto.types';
import type { QueryYardInventoryDto } from '../dto/query-yard-inventory.dto';
import { classifyInventoryRow, compareInventoryRows, computeDwellDays } from '../inventory/yard-inventory-status';
import type {
  YardInventoryHold,
  YardInventoryLocation,
  YardInventoryResponse,
  YardInventoryRow,
  YardInventoryRowStatus,
  YardInventorySummary,
} from '../inventory/yard-inventory.types';
import { findInspectionHoldResolutions } from '../utils/inspection-hold-resolution.util';

const OPEN_INSPECTION_STATUSES = [ContainerInspectionStatus.PENDING, ContainerInspectionStatus.IN_PROGRESS];
const OPEN_MOVEMENT_STATUSES = [YardMovementStatus.PENDING, YardMovementStatus.IN_PROGRESS];
const OPEN_BOOKING_STATUSES = [InYardBookingStatus.PENDING, InYardBookingStatus.IN_PROGRESS];
const OPEN_WORK_INSTRUCTION_STATUSES = [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS];

/** Pha 1: chỉ những gì cần để phân loại, lọc, sắp xếp và tính summary. */
const INVENTORY_LIGHT_SELECT = {
  id: true,
  gateInAt: true,
  repairStatus: true,
  container: { select: { containerNumber: true } },
  locationLogs: {
    where: { endedAt: null },
    orderBy: { startedAt: 'desc' },
    take: 1,
    select: {
      startedAt: true,
      yardSlot: {
        select: {
          id: true,
          bayNo: true,
          rowNo: true,
          tierNo: true,
          slotCode: true,
          yardBlock: { select: { blockCode: true, zoneId: true } },
        },
      },
    },
  },
  _count: {
    select: {
      operationalHolds: { where: { status: OperationalHoldStatus.ACTIVE } },
      inspections: { where: { status: { in: OPEN_INSPECTION_STATUSES } } },
      yardMovements: { where: { status: { in: OPEN_MOVEMENT_STATUSES } } },
      inYardBookings: { where: { status: { in: OPEN_BOOKING_STATUSES } } },
      workInstructions: { where: { status: { in: OPEN_WORK_INSTRUCTION_STATUSES } } },
      troubleCases: { where: { status: TroubleCaseStatus.OPEN } },
    },
  },
} satisfies Prisma.ContainerVisitSelect;

/** Pha 2: chi tiết cho các dòng của trang. Có đủ trường mà WorkflowVisitLike yêu cầu. */
const INVENTORY_DETAIL_SELECT = {
  id: true,
  state: true,
  category: true,
  createdAt: true,
  repairStatus: true,
  priorityFlag: true,
  fullEmptyStatus: true,
  container: { select: { containerNumber: true, isoCode: true, size: true, type: true } },
  shippingLine: { select: { id: true, scacCode: true, name: true } },
  consignee: { select: { id: true, name: true } },
  operationalHolds: {
    where: { status: OperationalHoldStatus.ACTIVE },
    orderBy: { placedAt: 'asc' },
    select: { id: true, holdType: true, reason: true },
  },
  inspections: {
    where: { status: { in: OPEN_INSPECTION_STATUSES } },
    orderBy: { createdAt: 'asc' },
    take: 1,
    select: { id: true, status: true },
  },
  yardMovements: {
    where: { status: { in: OPEN_MOVEMENT_STATUSES } },
    orderBy: { createdAt: 'asc' },
    take: 1,
    select: { id: true, status: true, toSlot: { select: { slotCode: true } } },
  },
} satisfies Prisma.ContainerVisitSelect;

type InventoryLightVisit = Prisma.ContainerVisitGetPayload<{ select: typeof INVENTORY_LIGHT_SELECT }>;
type InventoryDetailVisit = Prisma.ContainerVisitGetPayload<{ select: typeof INVENTORY_DETAIL_SELECT }>;

interface InventoryBaseRow {
  visitId: string;
  containerNumber: string;
  location: YardInventoryLocation | null;
  gateInAt: Date | null;
  dwellDays: number;
  isOverstay: boolean;
  pendingWorkCount: number;
  hasOpenTroubleCase: boolean;
  inspectionHolds: YardInventoryHold[];
  rowStatus: YardInventoryRowStatus;
}

/**
 * Truy vấn lưới Tồn bãi (chỉ đọc, không audit).
 *
 * Pha 1 tải bản ghi gọn của toàn bộ container IN_YARD trong ICD. Từ đó tính trạng thái,
 * summary (không phụ thuộc bộ lọc), rồi lọc, sắp xếp và cắt trang trong bộ nhớ. Pha 2 chỉ
 * tải chi tiết và workflow stage cho các dòng của trang.
 *
 * Giới hạn đã biết: pha 1 tải toàn bộ IN_YARD. Nếu một ICD vượt khoảng 5.000 container
 * trong bãi, nên chuyển lọc và sắp xếp xuống SQL.
 */
@Injectable()
export class YardInventoryQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowStageService: WorkflowStageService,
  ) {}

  async listInventory(
    query: QueryYardInventoryDto,
    actor: AuthenticatedUser,
    now: Date = new Date(),
  ): Promise<YardInventoryResponse> {
    const icdId = actor.icdId;
    const visits = await this.prisma.containerVisit.findMany({
      where: { icdId, state: ContainerVisitStatus.IN_YARD },
      select: INVENTORY_LIGHT_SELECT,
    });
    const visitIds = visits.map((visit) => visit.id);

    const [holdInspections, resolutions, capacity, freeDaysSetting] = await Promise.all([
      this.prisma.containerInspection.findMany({
        where: {
          containerVisitId: { in: visitIds },
          status: ContainerInspectionStatus.COMPLETED,
          result: ContainerInspectionResult.HOLD,
        },
        select: { id: true, containerVisitId: true, notes: true },
      }),
      findInspectionHoldResolutions(this.prisma, visitIds),
      this.prisma.yardSlot.count({
        where: { operational: true, yardBlock: { icdId, operational: true } },
      }),
      this.prisma.icdSetting.findUnique({
        where: { icdId_key: { icdId, key: 'BILLING_FREE_STORAGE_DAYS' } },
        select: { value: true },
      }),
    ]);

    const freeDaysLimit = settingNumber('BILLING_FREE_STORAGE_DAYS', freeDaysSetting?.value);
    const inspectionHoldsByVisit = groupUnresolvedInspectionHolds(holdInspections, resolutions);
    const rows = visits.map((visit) =>
      toBaseRow(visit, inspectionHoldsByVisit.get(visit.id) ?? [], freeDaysLimit, now),
    );
    const summary = summarize(rows, capacity);

    const sortBy = query.sortBy ?? 'dwellDays';
    const sortOrder = query.sortOrder ?? 'desc';
    const filtered = filterRows(rows, query).sort((a, b) => compareInventoryRows(a, b, sortBy, sortOrder));
    const start = (query.page - 1) * query.pageSize;
    const pageRows = filtered.slice(start, start + query.pageSize);

    return {
      items: await this.loadPageItems(icdId, pageRows, freeDaysLimit),
      meta: getPaginationMeta(query.page, query.pageSize, filtered.length),
      summary,
    };
  }

  private async loadPageItems(
    icdId: string,
    pageRows: InventoryBaseRow[],
    freeDaysLimit: number,
  ): Promise<YardInventoryRow[]> {
    if (pageRows.length === 0) return [];

    const details = await this.prisma.containerVisit.findMany({
      where: { id: { in: pageRows.map((row) => row.visitId) }, icdId },
      select: INVENTORY_DETAIL_SELECT,
    });
    const annotated = await this.workflowStageService.annotateVisits(icdId, details);
    const detailsById = new Map(annotated.map((detail) => [detail.id, detail]));

    return pageRows.flatMap((row) => {
      const detail = detailsById.get(row.visitId);
      return detail ? [toInventoryRow(row, detail, freeDaysLimit)] : [];
    });
  }
}

function groupUnresolvedInspectionHolds(
  inspections: Array<{ id: string; containerVisitId: string; notes: string | null }>,
  resolutions: ReadonlyMap<string, unknown>,
): Map<string, YardInventoryHold[]> {
  const byVisit = new Map<string, YardInventoryHold[]>();
  for (const inspection of inspections) {
    if (resolutions.has(inspection.id)) continue;
    const holds = byVisit.get(inspection.containerVisitId) ?? [];
    holds.push({ id: inspection.id, source: 'INSPECTION', holdType: 'INSPECTION', reason: inspection.notes });
    byVisit.set(inspection.containerVisitId, holds);
  }
  return byVisit;
}

function toLocation(visit: InventoryLightVisit): YardInventoryLocation | null {
  const log = visit.locationLogs[0];
  if (!log) return null;
  return {
    slotId: log.yardSlot.id,
    blockCode: log.yardSlot.yardBlock.blockCode,
    zoneId: log.yardSlot.yardBlock.zoneId,
    bayNo: log.yardSlot.bayNo,
    rowNo: log.yardSlot.rowNo,
    tierNo: log.yardSlot.tierNo,
    slotCode: log.yardSlot.slotCode,
    since: log.startedAt,
  };
}

function toBaseRow(
  visit: InventoryLightVisit,
  inspectionHolds: YardInventoryHold[],
  freeDaysLimit: number,
  now: Date,
): InventoryBaseRow {
  const counts = visit._count;
  const location = toLocation(visit);
  const dwellDays = computeDwellDays(visit.gateInAt, now);
  return {
    visitId: visit.id,
    containerNumber: visit.container.containerNumber,
    location,
    gateInAt: visit.gateInAt,
    dwellDays,
    isOverstay: dwellDays > freeDaysLimit,
    pendingWorkCount: counts.yardMovements + counts.inspections + counts.inYardBookings + counts.workInstructions,
    hasOpenTroubleCase: counts.troubleCases > 0,
    inspectionHolds,
    rowStatus: classifyInventoryRow({
      activeHoldCount: counts.operationalHolds + inspectionHolds.length,
      openTroubleCaseCount: counts.troubleCases,
      hasLocation: location !== null,
      openInspectionCount: counts.inspections,
      repairStatus: visit.repairStatus,
      pendingMovementCount: counts.yardMovements,
    }),
  };
}

function summarize(rows: InventoryBaseRow[], capacity: number): YardInventorySummary {
  const occupied = rows.filter((row) => row.location !== null).length;
  return {
    inYard: rows.length,
    capacity,
    occupied,
    utilizationPct: capacity > 0 ? Math.round((occupied / capacity) * 100) : 0,
    onHold: rows.filter((row) => row.rowStatus === 'HOLD').length,
    overstay: rows.filter((row) => row.isOverstay).length,
    awaitingSlot: rows.filter((row) => row.rowStatus === 'AWAITING_SLOT').length,
    pendingTasks: rows.reduce((total, row) => total + row.pendingWorkCount, 0),
  };
}

function filterRows(rows: InventoryBaseRow[], query: QueryYardInventoryDto): InventoryBaseRow[] {
  const search = query.search?.replace(/\s+/g, '').toUpperCase();
  return rows.filter((row) => {
    if (search && !row.containerNumber.toUpperCase().includes(search)) return false;
    if (query.blockCode && row.location?.blockCode !== query.blockCode) return false;
    if (query.zoneId && row.location?.zoneId !== query.zoneId) return false;
    if (query.status && row.rowStatus !== query.status) return false;
    if (query.overstay !== undefined && row.isOverstay !== query.overstay) return false;
    return true;
  });
}

function toInventoryRow(
  row: InventoryBaseRow,
  detail: InventoryDetailVisit & WorkflowAnnotation,
  freeDaysLimit: number,
): YardInventoryRow {
  const inspection = detail.inspections[0];
  const movement = detail.yardMovements[0];
  const operationalHolds: YardInventoryHold[] = detail.operationalHolds.map((hold) => ({
    id: hold.id,
    source: 'OPERATIONAL',
    holdType: hold.holdType,
    reason: hold.reason,
  }));

  return {
    visitId: row.visitId,
    containerNumber: row.containerNumber,
    isoCode: detail.container.isoCode,
    size: detail.container.size,
    type: detail.container.type,
    fullEmptyStatus: detail.fullEmptyStatus,
    category: detail.category,
    shippingLine: detail.shippingLine,
    consignee: detail.consignee,
    location: row.location,
    gateInAt: row.gateInAt,
    dwellDays: row.dwellDays,
    freeDaysLimit,
    isOverstay: row.isOverstay,
    holds: [...operationalHolds, ...row.inspectionHolds],
    openInspection: inspection ? { id: inspection.id, status: inspection.status } : null,
    repairStatus: detail.repairStatus,
    pendingMovement: movement
      ? { id: movement.id, status: movement.status, toSlotCode: movement.toSlot.slotCode }
      : null,
    pendingWorkCount: row.pendingWorkCount,
    hasOpenTroubleCase: row.hasOpenTroubleCase,
    workflowStage: detail.workflowStage,
    priorityFlag: detail.priorityFlag,
    rowStatus: row.rowStatus,
  };
}
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/yard/services/yard-inventory-query.service.spec.ts`
Expected: PASS, `Tests: 13 passed, 13 total`.

Nếu lỗi type:
- `Prisma.ContainerVisitGetPayload` không có: kiểm tra `auth.service.ts` (dùng `Prisma.UserGetPayload`) để xem cách import `Prisma` hiện hành.
- `findInspectionHoldResolutions(this.prisma, …)` báo không khớp kiểu: `YardOperationReadService` cũng gọi đúng như vậy. Hãy so lại đường dẫn import.

- [ ] **Step 5: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: exit 0.
File đã đổi: `services/yard-inventory-query.service.ts`, `services/yard-inventory-query.service.spec.ts`.

---

## Task 4: Route `GET yard/inventory` và đăng ký module

**Files:**
- Modify: `src/modules/yard/yard.controller.ts` (import, constructor dòng 34–41, thêm route sau `findMovements` khoảng dòng 163)
- Modify: `src/modules/yard/yard.module.ts`
- Test: `src/modules/yard/yard.controller.inventory.spec.ts`

- [ ] **Step 1: Viết test thất bại**

```ts
// src/modules/yard/yard.controller.inventory.spec.ts
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';

import { REQUIRED_PERMISSIONS_KEY } from '../../common/constants/auth-metadata.constants';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { QueryYardInventoryDto } from './dto/query-yard-inventory.dto';
import { YardController } from './yard.controller';

const actor = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;

describe('YardController inventory route', () => {
  it('serves GET yard/inventory and requires yard.read', () => {
    const reflector = new Reflector();
    const handler = YardController.prototype.findInventory;
    expect(reflector.get(PATH_METADATA, handler)).toBe('yard/inventory');
    expect(reflector.get(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
    expect(reflector.get(REQUIRED_PERMISSIONS_KEY, handler)).toEqual([PERMISSION_CODES.YARD_READ]);
  });

  it('passes the query and the actor to the inventory service and returns its result unwrapped', async () => {
    const response = {
      items: [],
      meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
      summary: {
        inYard: 0,
        capacity: 0,
        occupied: 0,
        utilizationPct: 0,
        onHold: 0,
        overstay: 0,
        awaitingSlot: 0,
        pendingTasks: 0,
      },
    };
    const inventoryQueryService = { listInventory: jest.fn().mockResolvedValue(response) };
    const unused = {} as never;
    const controller = new YardController(
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      inventoryQueryService as never,
    );
    const query = Object.assign(new QueryYardInventoryDto(), { status: 'HOLD' as const });

    await expect(controller.findInventory(query, actor)).resolves.toBe(response);
    expect(inventoryQueryService.listInventory).toHaveBeenCalledWith(query, actor);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `pnpm --filter @icd/api test -- src/modules/yard/yard.controller.inventory.spec.ts`
Expected: FAIL. ts-jest báo `Property 'findInventory' does not exist on type 'YardController'` và `Expected 6 arguments, but got 7`.

- [ ] **Step 3: Sửa controller**

Thêm import cạnh các DTO và service khác:

```ts
import { QueryYardInventoryDto } from './dto/query-yard-inventory.dto';
```

```ts
import { YardInventoryQueryService } from './services/yard-inventory-query.service';
```

Thay constructor (dòng 34–41) bằng:

```ts
  constructor(
    private readonly catalogService: YardCatalogService,
    private readonly assignmentService: YardAssignmentService,
    private readonly movementService: YardMovementService,
    private readonly inspectionService: ContainerInspectionService,
    private readonly bookingService: InYardBookingService,
    private readonly operationReadService: YardOperationReadService,
    private readonly inventoryQueryService: YardInventoryQueryService,
  ) {}
```

Thêm route ngay **sau** `findMovements` (sau dòng `}` kết thúc `findMovements`, khoảng dòng 163). Route có đường dẫn tĩnh nên không xung đột với `yard/movements/:id`.

```ts
  @Permissions(PERMISSION_CODES.YARD_READ)
  @Get('yard/inventory')
  findInventory(@Query() query: QueryYardInventoryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.inventoryQueryService.listInventory(query, actor);
  }
```

Route trả thẳng `{ items, meta, summary }`, không bọc `{ data }`. Đây là cùng cách với `findMovements` cho danh sách phân trang.

- [ ] **Step 4: Đăng ký service và import `WorkflowModule`**

Trong `src/modules/yard/yard.module.ts`, thêm hai import:

```ts
import { WorkflowModule } from '../workflow/workflow.module';
```

```ts
import { YardInventoryQueryService } from './services/yard-inventory-query.service';
```

Đổi dòng `imports`:

```ts
  imports: [PrismaModule, ContainersModule, NotificationsModule, WorkInstructionsModule, WorkflowModule],
```

Thêm `YardInventoryQueryService,` vào cuối mảng `providers`, ngay sau `YardRecommendationService,`. Không thêm vào `exports` vì chỉ controller của module này dùng.

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `pnpm --filter @icd/api test -- src/modules/yard/yard.controller.inventory.spec.ts`
Expected: PASS, `Tests: 2 passed, 2 total`.

- [ ] **Step 6: Kiểm tra khởi động thật**

Server `main-api` (3002, watch) tự nạp lại. Xem log preview `main-api` hoặc terminal đang chạy API:
- Đạt: có dòng `Mapped {/api/yard/inventory, GET} route` và `Nest application successfully started`.
- Không đạt: `Nest can't resolve dependencies of the YardInventoryQueryService (PrismaService, ?)`. Khi đó đổi dòng `imports` thành `forwardRef(() => WorkflowModule)` (thêm `forwardRef` vào import từ `@nestjs/common`). Đổi tham số constructor của service thành `@Inject(forwardRef(() => WorkflowStageService)) private readonly workflowStageService: WorkflowStageService` (import `Inject`, `forwardRef` từ `@nestjs/common`). Rồi xem log lại.

Thử route không cần token (cwd bất kỳ):

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3002/api/yard/inventory
```

Expected: `401` (route tồn tại, guard chặn vì thiếu token). `404` nghĩa là route chưa được nạp.

- [ ] **Step 7: Checkpoint**

Run: `pnpm --filter @icd/api typecheck`
Expected: exit 0.
File đã đổi: `yard.controller.ts`, `yard.module.ts`, `yard.controller.inventory.spec.ts`.

---

## Task 5: Kiểm tra cuối plan 01

**Files:** không đổi file.

- [ ] **Step 1: Chạy toàn bộ spec của module bãi**

Run: `pnpm --filter @icd/api test -- src/modules/yard`
Expected: mọi suite PASS, gồm 4 spec mới (`yard-inventory-status`, `query-yard-inventory.dto`, `yard-inventory-query.service`, `yard.controller.inventory`).

- [ ] **Step 2: Chạy toàn bộ jest API**

Run: `pnpm --filter @icd/api test`
Expected: không có suite FAIL mới so với trước khi bắt đầu plan. Lúc viết plan, ngoài spec mới của Task 4 không có spec nào gọi `new YardController(...)`. Nếu có suite FAIL, ghi tên suite và lỗi rồi dừng lại báo cáo; đừng sửa spec cũ cho qua.

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @icd/api typecheck`
Expected: exit 0.

- [ ] **Step 4: Gọi thử endpoint có đăng nhập**

Đăng nhập web 5174 bằng tài khoản dev. Mở DevTools của trình duyệt và chạy trong Console. Token nằm ở `localStorage['icd_access_token']`, xem `apps/web/src/services/api/client.ts`.

```js
await (await fetch('http://localhost:3002/api/yard/inventory?pageSize=5', {
  headers: { Authorization: `Bearer ${localStorage.getItem('icd_access_token')}` },
})).json()
```

Expected: object có `items` (tối đa 5 dòng, mỗi dòng có `rowStatus`), `meta.pageSize = 5`, `summary.inYard ≥ meta.total`.
Nếu nhận `403`: tài khoản thiếu quyền `yard.read`. Ghi lại và báo; đừng tự chạy seed quyền.

- [ ] **Step 5: Checkpoint tổng**

File mới:
- `src/modules/yard/inventory/yard-inventory.types.ts`
- `src/modules/yard/inventory/yard-inventory-status.ts`
- `src/modules/yard/inventory/yard-inventory-status.spec.ts`
- `src/modules/yard/dto/query-yard-inventory.dto.ts`
- `src/modules/yard/dto/query-yard-inventory.dto.spec.ts`
- `src/modules/yard/services/yard-inventory-query.service.ts`
- `src/modules/yard/services/yard-inventory-query.service.spec.ts`
- `src/modules/yard/yard.controller.inventory.spec.ts`

File sửa: `src/modules/yard/yard.controller.ts`, `src/modules/yard/yard.module.ts`.

Không có migration, không đổi schema, không thêm package.
