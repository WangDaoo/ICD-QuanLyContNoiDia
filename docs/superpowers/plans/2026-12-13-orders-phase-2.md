# Lệnh đợt 2 (Lệnh kho depot) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nâng cấp API danh sách Lệnh kho depot (thêm bộ lọc `orderType`, trim `referenceNumber`, `sortBy` whitelist, `statusCounts`); xây dựng tab "Lệnh kho depot" trên web với DenseTable, StatusTabs, drawer Xem, form tạo; viết lại `DepotOrdersView.tsx`.

**Architecture:** API mở rộng tại chỗ endpoint `GET /depot-orders`: thêm `orderType`, `sortBy` whitelist, trả `meta.statusCounts` qua `groupBy`. Web dùng khung bảng từ Cổng đợt 1 (`data-table/*`, `useTableQuery`); tab theo mẫu phase-1: service → mapper → actions → table → Detail → CreateForm → View.

**Tech Stack:** NestJS + Prisma 7 (MySQL) + class-validator + Jest (ts-jest, diagnostics bật); React 19 + Vite + Tailwind v4; test web bằng `node:test` + `tsx` + `react-dom/server`.

**Spec:** `docs/superpowers/specs/2026-12-13-orders-module-contpark-design.md` (§6, §8, §9, §10).

---

## Quy ước chung (đọc trước khi làm bất kỳ task nào)

- **Thư mục làm việc:** worktree `D:\Project\Đồ Án 4 +Mobile\icd-management\.claude\worktrees\bypass-auth-login-bb9019` (gọi tắt `$WT`). Mọi lệnh dùng đường dẫn tuyệt đối hoặc `cd "$WT"` ở đầu lệnh — cwd của shell hay bị trôi.
- **Main checkout** `D:\Project\Đồ Án 4 +Mobile\icd-management` (gọi tắt `$MAIN`) chỉ được **đọc** cho tới Task 11. Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore` ở bất kỳ đâu, không tạo worktree, không `pnpm install`, không migration, không seed.
- **Không commit ở worktree.** (Riêng main: commit + push một lần ở Task 11 Step 7, sau khi đã áp patch và kiểm xanh.) Bước cuối mỗi task là "Checkpoint (không commit)": ghi lại file thay đổi bằng `GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "$WT" status --short -- <files của task>`, không gì khác.
- Lệnh shell trong máy người dùng nên có tiền tố `rtk`. Ngoại lệ: `pnpm --filter … typecheck` và lệnh `node … tsx` chạy trực tiếp (rtk làm hỏng đầu ra).
- **Lệnh chuẩn:**
  - Web test 1 file: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/<đường-dẫn-tới-file>`
  - Web test toàn bộ: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx"` → Expected `fail 0`
  - API test: `cd "$WT" && rtk pnpm --filter @icd/api test -- <mẫu tên file>`
  - Typecheck API: `cd "$WT" && pnpm --filter @icd/api typecheck`
  - Typecheck web: `cd "$WT" && pnpm --filter @icd/web typecheck`
  - Lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts` được phép bỏ qua.
- **Jest:** `rootDir: 'src'`, `testRegex: '.*\\.spec\\.ts$'`, ts-jest với diagnostics bật — lỗi kiểu trong spec làm spec fail. Dùng `toHaveBeenCalledWith`/`expect.objectContaining`, không đọc `mock.calls`.
- **Web test:** `node:test` + `assert from 'node:assert/strict'`, chỉ `test()` cấp cao nhất, `renderToStaticMarkup`, không jsdom/testing-library. Effect không chạy trong `renderToStaticMarkup` nên test render không cần stub fetch.
- **File mới:** LF, không BOM. **ESLint:** không `any`, không biến thừa (tiền tố `_` được bỏ qua).
- Văn bản giao diện tiếng Việt; định danh tiếng Anh. Không dùng mã, hình ảnh, logo hay bảng màu của ContPark.
- **Index tạm:** `D:/tmp/orders-phase2.index` — dựng ở Task 0, chụp trạng thái WT trước khi bắt đầu. Không chạy plan này song song với plan khác trong cùng WT.
- **Patch đích:** `docs/superpowers/patches/2026-12-13-orders-phase-2.patch` — xuất ở Task 11 sau khi người dùng đồng ý.
- Plan này áp **sau** khi patch đợt 1 đã được áp vào main.

---

## Bản đồ file

**API (`apps/api/src`)**

| File | Việc |
|---|---|
| `modules/depot-orders/dtos/query-depot-orders.dto.ts` | **Sửa** — thêm `orderType`, trim `referenceNumber`, `sortBy` whitelist |
| `modules/depot-orders/dtos/query-depot-orders.dto.spec.ts` | **Tạo** — test DTO |
| `modules/depot-orders/utils/depot-order-list-query.util.ts` | **Tạo** — `buildDepotOrderListWhere` + `buildDepotOrderListOrderBy` |
| `modules/depot-orders/utils/depot-order-list-query.util.spec.ts` | **Tạo** — test util |
| `modules/depot-orders/services/depot-order.service.ts` | **Sửa** — `findMany` dùng util + `statusCounts` qua `groupBy` |
| `modules/depot-orders/services/depot-order.service.spec.ts` | **Sửa** — thêm `groupBy: jest.fn()` vào MockPrisma |
| `modules/depot-orders/services/depot-order-list.spec.ts` | **Tạo** — test riêng cho `findMany` |

**Web (`apps/web/src`)**

| File | Việc |
|---|---|
| `services/api/depot-orders.service.ts` | **Sửa** — thêm `fetchDepotOrderPage`, `fetchDepotOrderById` |
| `services/mappers/depot-order-row.mapper.ts` | **Tạo** — `mapDepotOrderRow`, `DepotOrderRow`, `DEPOT_ORDER_STATUSES` |
| `services/mappers/depot-order-row.mapper.test.ts` | **Tạo** — test mapper |
| `components/depot-orders/depot-order-actions.ts` | **Tạo** — `depotOrderActions`, `DEPOT_ORDER_ACTIVE_STATUSES`, `DEPOT_ORDER_ACTION_LABELS` |
| `components/depot-orders/depot-order-actions.test.ts` | **Tạo** — test thuần |
| `components/depot-orders/depot-orders-table.tsx` | **Tạo** — `DEPOT_ORDERS_TABLE` config, `depotOrderColumns`, `DEPOT_ORDER_STATUS_OPTIONS`, `WORK_INSTRUCTION_LABELS`, `depotOrderRowTone` |
| `components/depot-orders/depot-orders-table.test.tsx` | **Tạo** — test bảng |
| `components/depot-orders/DepotOrderDetail.tsx` | **Tạo** — RowDrawer Xem |
| `components/depot-orders/DepotOrderDetail.render.test.tsx` | **Tạo** — render test |
| `components/depot-orders/DepotOrderCreateForm.tsx` | **Tạo** — form tạo trong RowDrawer |
| `components/depot-orders/DepotOrderCreateForm.render.test.tsx` | **Tạo** — render test + pure validation tests |
| `components/DepotOrdersView.tsx` | **Viết lại** — DenseTable + useTableQuery + wiring |
| `components/DepotOrdersView.render.test.tsx` | **Tạo** — render test cho DepotOrdersView (Task 10) |

**Không đổi:** `App.tsx`, `AppContext.tsx`, `types.ts`, `navigation-modules.ts`, `row-tone.ts`, `ConfirmDialog.tsx`, schema Prisma.

---

### Task 0: Mốc so sánh (baseline) trong index tạm

Mục đích: cuối đợt (Task 11) xuất được patch chỉ chứa thay đổi của đợt này để áp lên main. Không đụng index thật của worktree.

**Files:** không sửa file nào.

- [ ] **Step 1: Kiểm các file tracked sẽ sửa trong worktree giống hệt main**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
for f in \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.ts \
  apps/api/src/modules/depot-orders/services/depot-order.service.ts \
  apps/api/src/modules/depot-orders/services/depot-order.service.spec.ts \
  apps/web/src/services/api/depot-orders.service.ts \
  apps/web/src/components/DepotOrdersView.tsx; do
  diff -q --strip-trailing-cr "$WT/$f" "$MAIN/$f" && echo "SAME $f" || echo "DIFF $f"
done
```

Expected: tất cả `SAME`. Nếu có file nào `DIFF`: **dừng ngay**, báo người dùng — main chưa áp patch đợt 1, hoặc có thay đổi chưa đồng bộ.

> **Ghi chú (§6.1):** Sau khi kiểm tra SAME, đọc hằng `DEPOT_ORDER_INCLUDE` trong `apps/api/src/modules/depot-orders/services/depot-order.service.ts` và xác nhận nó include `shippingLine` và `_count: { visits: true }` trước khi chạy Task 3.

- [ ] **Step 2: Tạo index tạm làm mốc**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
export GIT_INDEX_FILE="D:/tmp/orders-phase2.index"
rm -f "$GIT_INDEX_FILE"
cd "$WT"
git read-tree HEAD
git add -A -- apps/api/src apps/api/prisma/seed apps/web/src
unset GIT_INDEX_FILE
```

Expected: lệnh chạy không có lỗi. File `D:/tmp/orders-phase2.index` tồn tại (kiểm bằng `ls -la D:/tmp/orders-phase2.index`). `rtk git status` của index thật không đổi.

- [ ] **Step 3: Đo mốc baseline**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
# Web test toàn bộ — ghi lại số pass/fail
cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx" 2>&1 | tail -8
```

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
# API test depot-orders — ghi lại kết quả
cd "$WT" && rtk pnpm --filter @icd/api test -- depot-order 2>&1 | tail -5
```

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$WT" && pnpm --filter @icd/api typecheck 2>&1 | tail -5
cd "$WT" && pnpm --filter @icd/web typecheck 2>&1 | tail -5
```

Ghi lại số test web (`pass N fail 0`) và kết quả API test + typecheck làm mốc.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/api/src apps/web/src
```

Expected: không có dòng nào (index vừa tạo khớp với trạng thái WT hiện tại).

---

### Task 1: DTO Lệnh kho depot — orderType + trim referenceNumber + sortBy whitelist

**Files:**
- Sửa: `apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.ts`
- Tạo (Test): `apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts
import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryDepotOrdersDto } from './query-depot-orders.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryDepotOrdersDto, raw);
  return { dto, errors: validateSync(dto).map((e) => e.property) };
}

describe('QueryDepotOrdersDto', () => {
  it('từ chối orderType không thuộc WorkInstructionType', () => {
    expect(check({ orderType: 'UNKNOWN' }).errors).toContain('orderType');
  });

  it('chấp nhận orderType hợp lệ', () => {
    const { errors, dto } = check({ orderType: 'REPAIR' });
    expect(errors).not.toContain('orderType');
    expect(dto.orderType).toBe('REPAIR');
  });

  it('từ chối sortBy ngoài whitelist', () => {
    expect(check({ sortBy: 'status' }).errors).toContain('sortBy');
  });

  it('chấp nhận sortBy hợp lệ', () => {
    const { errors, dto } = check({ sortBy: 'dueDate' });
    expect(errors).not.toContain('sortBy');
    expect(dto.sortBy).toBe('dueDate');
  });

  it('từ chối referenceNumber dài hơn 50 ký tự', () => {
    expect(check({ referenceNumber: 'X'.repeat(51) }).errors).toContain('referenceNumber');
  });

  it('trim referenceNumber trước khi validate', () => {
    const { errors, dto } = check({ referenceNumber: '  DEMO-01  ' });
    expect(errors).not.toContain('referenceNumber');
    expect(dto.referenceNumber).toBe('DEMO-01');
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-depot-orders.dto`

Expected FAIL — test 1 nhận `[]` thay vì `['orderType']` (DTO chưa có trường `orderType`); test 3 nhận `[]` thay vì `['sortBy']` (`sortBy` kế thừa từ `PaginationQueryDto` chỉ có `@IsString()`, không có `@IsIn`); test 5 trả `[]` (MaxLength có nhưng chưa có Transform trim nên test 6 vẫn pass — sẽ kiểm sau khi implement).

- [ ] **Step 3: Cài đặt — thay toàn bộ file DTO**

```ts
// apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.ts
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { DepotOrderStatus, WorkInstructionType } from '../../../generated/prisma/client';

export const DEPOT_ORDER_SORT_FIELDS = ['createdAt', 'dueDate', 'referenceNumber'] as const;
export type DepotOrderSortField = (typeof DEPOT_ORDER_SORT_FIELDS)[number];

export class QueryDepotOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DepotOrderStatus)
  status?: DepotOrderStatus;

  @IsOptional()
  @IsUUID()
  shippingLineId?: string;

  @IsOptional()
  @IsEnum(WorkInstructionType)
  orderType?: WorkInstructionType;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(50)
  referenceNumber?: string;

  @IsOptional()
  @IsIn([...DEPOT_ORDER_SORT_FIELDS])
  override sortBy?: DepotOrderSortField = undefined;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-depot-orders.dto`

Expected PASS, 6 tests.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.ts \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts
```

Expected: `query-depot-orders.dto.ts` (sửa) và `query-depot-orders.dto.spec.ts` (mới).

---

### Task 2: where/orderBy cho danh sách Lệnh kho depot

**Files:**
- Tạo: `apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.ts`
- Tạo (Test): `apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts
import 'reflect-metadata';

import { DepotOrderStatus, WorkInstructionType } from '../../../generated/prisma/client';
import { QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';
import {
  buildDepotOrderListOrderBy,
  buildDepotOrderListWhere,
} from './depot-order-list-query.util';

const query = (values: Partial<QueryDepotOrdersDto>) =>
  Object.assign(new QueryDepotOrdersDto(), values);

describe('buildDepotOrderListWhere', () => {
  it('phạm vi theo siteId khi không có bộ lọc', () => {
    expect(buildDepotOrderListWhere('site-1', query({}))).toEqual({ siteId: 'site-1' });
  });

  it('thêm status khi includeStatus không phải false', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ status: DepotOrderStatus.ACTIVE })),
    ).toEqual({ siteId: 'site-1', status: 'ACTIVE' });
  });

  it('không có status trong where khi includeStatus: false', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ status: DepotOrderStatus.ACTIVE }), {
        includeStatus: false,
      }),
    ).toEqual({ siteId: 'site-1' });
  });

  it('lọc shippingLineId đúng', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ shippingLineId: 'sl-1' })),
    ).toEqual({ siteId: 'site-1', shippingLineId: 'sl-1' });
  });

  it('lọc orderType đúng', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ orderType: WorkInstructionType.REPAIR })),
    ).toEqual({ siteId: 'site-1', orderType: 'REPAIR' });
  });

  it('lọc referenceNumber với contains', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ referenceNumber: 'DEMO' })),
    ).toEqual({ siteId: 'site-1', referenceNumber: { contains: 'DEMO' } });
  });

  it('kết hợp nhiều bộ lọc cùng lúc', () => {
    const result = buildDepotOrderListWhere(
      'site-1',
      query({ status: DepotOrderStatus.DRAFT, orderType: WorkInstructionType.WASH }),
    );
    expect(result).toEqual({ siteId: 'site-1', status: 'DRAFT', orderType: 'WASH' });
  });
});

describe('buildDepotOrderListOrderBy', () => {
  it('mặc định createdAt desc + id tiebreaker', () => {
    expect(buildDepotOrderListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('dueDate asc + id asc', () => {
    expect(
      buildDepotOrderListOrderBy(query({ sortBy: 'dueDate', sortOrder: 'asc' })),
    ).toEqual([{ dueDate: 'asc' }, { id: 'asc' }]);
  });

  it('referenceNumber desc + id desc', () => {
    expect(buildDepotOrderListOrderBy(query({ sortBy: 'referenceNumber' }))).toEqual([
      { referenceNumber: 'desc' },
      { id: 'desc' },
    ]);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- depot-order-list-query.util`

Expected FAIL — `Cannot find module './depot-order-list-query.util'` hoặc tương đương.

- [ ] **Step 3: Cài đặt**

```ts
// apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.ts
import type { Prisma } from '../../../generated/prisma/client';
import type { DepotOrderSortField, QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';

type SortOrder = 'asc' | 'desc';

export function buildDepotOrderListWhere(
  siteId: string,
  query: QueryDepotOrdersDto,
  options: { includeStatus?: boolean } = {},
): Prisma.DepotOrderWhereInput {
  const where: Prisma.DepotOrderWhereInput = { siteId };
  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.shippingLineId) where.shippingLineId = query.shippingLineId;
  if (query.orderType) where.orderType = query.orderType;
  if (query.referenceNumber) where.referenceNumber = { contains: query.referenceNumber };
  return where;
}

const ORDER_BY: Record<
  DepotOrderSortField,
  (order: SortOrder) => Prisma.DepotOrderOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  dueDate: (order) => ({ dueDate: order }),
  referenceNumber: (order) => ({ referenceNumber: order }),
};

export function buildDepotOrderListOrderBy(
  query: QueryDepotOrdersDto,
): Prisma.DepotOrderOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- depot-order-list-query.util`

Expected PASS, 10 tests.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.ts \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts
```

Expected: cả hai file xuất hiện dưới dạng mới (chưa có trong index).

---

### Task 3: Service danh sách dùng util + statusCounts

**Files:**
- Sửa: `apps/api/src/modules/depot-orders/services/depot-order.service.ts`
- Sửa: `apps/api/src/modules/depot-orders/services/depot-order.service.spec.ts`
- Tạo (Test): `apps/api/src/modules/depot-orders/services/depot-order-list.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/depot-orders/services/depot-order-list.spec.ts
import 'reflect-metadata';

import { DepotOrderStatus } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';
import { DepotOrderService } from './depot-order.service';

const mockActor = { id: 'user-1', icdId: 'site-1' } as unknown as AuthenticatedUser;

function setup() {
  const depotOrder = {
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(2),
    create: jest.fn(),
    update: jest.fn(),
    groupBy: jest.fn().mockResolvedValue([
      { status: 'DRAFT', _count: { _all: 2 } },
    ]),
  };
  const shippingLine = { findFirst: jest.fn() };
  const service = Reflect.construct(DepotOrderService, [
    { depotOrder, shippingLine, $transaction: jest.fn(), $queryRaw: jest.fn() },
  ]) as DepotOrderService;
  return { service, depotOrder };
}

const query = (values: Partial<QueryDepotOrdersDto>) =>
  Object.assign(new QueryDepotOrdersDto(), values);

describe('DepotOrderService.findMany', () => {
  it('meta có statusCounts đủ 4 trạng thái + ALL; trạng thái không có bản ghi = 0', async () => {
    const { service } = setup();
    const result = await service.findMany(query({}), mockActor);
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 2,
      totalPages: 1,
      statusCounts: {
        ALL: 2,
        DRAFT: 2,
        ACTIVE: 0,
        COMPLETED: 0,
        CANCELLED: 0,
      },
    });
  });

  it('count nhận where có status; groupBy nhận where không có status', async () => {
    const { service, depotOrder } = setup();
    await service.findMany(query({ status: DepotOrderStatus.ACTIVE }), mockActor);
    expect(depotOrder.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ siteId: 'site-1', status: 'ACTIVE' }),
    });
    expect(depotOrder.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { siteId: 'site-1' },
      _count: { _all: true },
    });
  });

  it('findMany nhận orderBy mảng + skip/take đúng', async () => {
    const { service, depotOrder } = setup();
    await service.findMany(query({ sortBy: 'dueDate', sortOrder: 'asc' }), mockActor);
    expect(depotOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
      }),
    );
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- depot-order-list.spec`

Expected FAIL — test 1: `meta` thiếu `statusCounts`; test 2: `depotOrder.groupBy` không được gọi; test 3: `findMany` nhận `orderBy: { createdAt: 'desc' }` (plain object) thay vì mảng.

- [ ] **Step 3a: Sửa `depot-order.service.spec.ts` — thêm `groupBy` vào MockPrisma**

Thay đoạn `interface MockPrisma` cũ:

```ts
interface MockPrisma {
  depotOrder: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock; create: jest.Mock; update: jest.Mock };
  shippingLine: { findFirst: jest.Mock };
  containerVisit: { update: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
}
```

bằng:

```ts
interface MockPrisma {
  depotOrder: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock; create: jest.Mock; update: jest.Mock; groupBy: jest.Mock };
  shippingLine: { findFirst: jest.Mock };
  containerVisit: { update: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
}
```

Thay đoạn `function makePrisma()` cũ (khối `depotOrder: { ... }`):

```ts
    depotOrder: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
```

bằng:

```ts
    depotOrder: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
    },
```

- [ ] **Step 3b: Sửa `depot-order.service.ts` — thêm imports**

Thêm hai dòng import sau dòng `import { QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';`:

```ts
import { buildDepotOrderListOrderBy, buildDepotOrderListWhere } from '../utils/depot-order-list-query.util';
import { toStatusCounts } from '../../../common/utils/status-counts.util';
```

- [ ] **Step 3c: Sửa `depot-order.service.ts` — thay toàn bộ method `findMany`**

Thay method `findMany` cũ (từ `async findMany(query: QueryDepotOrdersDto, actor: AuthenticatedUser) {` đến dấu `}` đóng ngay trước `async findById(`):

```ts
  async findMany(query: QueryDepotOrdersDto, actor: AuthenticatedUser) {
    const { page, pageSize } = query;
    const skip = (page - 1) * pageSize;
    const where = buildDepotOrderListWhere(actor.icdId, query);
    const countWhere = buildDepotOrderListWhere(actor.icdId, query, { includeStatus: false });

    const [data, total] = await Promise.all([
      this.prisma.depotOrder.findMany({
        where,
        include: DEPOT_ORDER_INCLUDE,
        skip,
        take: pageSize,
        orderBy: buildDepotOrderListOrderBy(query),
      }),
      this.prisma.depotOrder.count({ where }),
    ]);
    const groups = await this.prisma.depotOrder.groupBy({
      by: ['status'],
      where: countWhere,
      _count: { _all: true },
    });

    return {
      data,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(DepotOrderStatus), groups),
      },
    };
  }
```

> **Lưu ý:** `groupBy` tách khỏi `Promise.all` để tránh lỗi TypeScript "Type instantiation is excessively deep".

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- depot-order-list.spec`

Expected PASS, 3 tests.

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- depot-order`

Expected PASS tất cả tests depot-order (bao gồm cả `depot-order.service.spec.ts` đã sửa và `depot-order-list.spec.ts` mới).

Run: `cd "$WT" && pnpm --filter @icd/api typecheck`

Expected: không có lỗi mới (chỉ TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`, nếu còn).

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/depot-orders/services/depot-order.service.ts \
  apps/api/src/modules/depot-orders/services/depot-order.service.spec.ts \
  apps/api/src/modules/depot-orders/services/depot-order-list.spec.ts
```

Expected: `depot-order.service.ts` (sửa), `depot-order.service.spec.ts` (sửa), `depot-order-list.spec.ts` (mới).

---


---

### Task 4: Mapper dòng + service đọc danh sách Lệnh kho depot

**Files:**
- Tạo: `apps/web/src/services/mappers/depot-order-row.mapper.ts`
- Tạo (Test): `apps/web/src/services/mappers/depot-order-row.mapper.test.ts`
- Sửa: `apps/web/src/services/api/depot-orders.service.ts`

Ghi chú: `fetchDepotOrderById` trả `Record<string, unknown>` (nội dung bên trong `response.data`) để `DepotOrderDetail` tự extract mảng `visits`. Không viết test riêng cho `depot-orders.service.ts` vì `apiClient` dùng `localStorage` và `import.meta.env` — không khởi tạo được trong `node:test`. Mẫu giống `movement-orders.service.ts` trong phase-1.

- [ ] **Step 1: Viết test fail cho mapper**

```ts
// apps/web/src/services/mappers/depot-order-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEPOT_ORDER_STATUSES, mapDepotOrderRow } from './depot-order-row.mapper';

test('ánh xạ trường cơ bản từ record đầy đủ', () => {
  const record = {
    id: 'abcd1234-5678-90ab-cdef-1234567890ab',
    status: 'ACTIVE',
    orderType: 'REPAIR',
    quantity: 5,
    referenceNumber: 'DEMO-DO-04',
    dueDate: '2026-12-20T00:00:00.000Z',
    notes: 'Ghi chú',
    createdAt: '2026-12-13T00:00:00.000Z',
    shippingLine: { id: 'sl-01', name: 'COSCO', scacCode: 'COSU' },
    _count: { visits: 3 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.id, 'abcd1234-5678-90ab-cdef-1234567890ab');
  assert.equal(row.code, 'ABCD1234');
  assert.equal(row.status, 'ACTIVE');
  assert.equal(row.shippingLineName, 'COSCO');
  assert.equal(row.shippingLineId, 'sl-01');
  assert.equal(row.orderType, 'REPAIR');
  assert.equal(row.quantity, 5);
  assert.equal(row.visitCount, 3);
  assert.equal(row.referenceNumber, 'DEMO-DO-04');
  assert.equal(row.dueDate, '2026-12-20T00:00:00.000Z');
  assert.equal(row.notes, 'Ghi chú');
  assert.equal(row.createdAt, '2026-12-13T00:00:00.000Z');
});

test('shippingLineName lấy từ shippingLine.name, không phải shippingLineId', () => {
  const record = {
    id: 'aaaaaaaa-0000-0000-0000-000000000001',
    shippingLine: { id: 'sl-99', name: 'Hãng A', scacCode: 'HAAA' },
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.shippingLineName, 'Hãng A');
  assert.notEqual(row.shippingLineName, row.shippingLineId);
});

test('referenceNumber null khi trường vắng', () => {
  const record = {
    id: 'bbbbbbbb-0000-0000-0000-000000000002',
    shippingLine: {},
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.referenceNumber, null);
});

test('visitCount lấy từ _count.visits', () => {
  const record = {
    id: 'cccccccc-0000-0000-0000-000000000003',
    shippingLine: {},
    _count: { visits: 7 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.visitCount, 7);
});

test('dueDate null khi vắng', () => {
  const record = {
    id: 'dddddddd-0000-0000-0000-000000000004',
    shippingLine: {},
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.dueDate, null);
});

test('status không hợp lệ dùng fallback DRAFT; DEPOT_ORDER_STATUSES đủ 4 giá trị', () => {
  const record = {
    id: 'eeeeeeee-0000-0000-0000-000000000005',
    status: 'UNKNOWN_X',
    shippingLine: {},
    _count: { visits: 0 },
  };
  const row = mapDepotOrderRow(record);
  assert.equal(row.status, 'DRAFT');
  assert.deepEqual([...DEPOT_ORDER_STATUSES], ['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED']);
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/services/mappers/depot-order-row.mapper.test.ts`

Expected FAIL — `Cannot find module './depot-order-row.mapper'`

- [ ] **Step 3: Cài đặt `depot-order-row.mapper.ts`**

```ts
// apps/web/src/services/mappers/depot-order-row.mapper.ts
import { asEnum, asNumber, asOptionalString, asRecord, asString } from './api-response.mapper';

export type DepotOrderStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type WorkInstructionType = 'MOVE' | 'INSPECT' | 'STRIP_STUFF' | 'REPAIR' | 'WASH' | 'SURVEY';

export const DEPOT_ORDER_STATUSES: readonly DepotOrderStatus[] = [
  'DRAFT',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
];

const WORK_INSTRUCTION_TYPES: readonly WorkInstructionType[] = [
  'MOVE', 'INSPECT', 'STRIP_STUFF', 'REPAIR', 'WASH', 'SURVEY',
];

export interface DepotOrderRow {
  id: string;
  code: string;             // id.slice(0,8).toUpperCase()
  status: DepotOrderStatus;
  referenceNumber: string | null;
  shippingLineId: string;
  shippingLineName: string;
  orderType: WorkInstructionType;
  quantity: number;
  visitCount: number;       // từ _count.visits
  dueDate: string | null;
  notes: string | null;
  createdAt: string;
}

export function mapDepotOrderRow(record: Record<string, unknown>): DepotOrderRow {
  const shippingLine = asRecord(record.shippingLine);
  const count = asRecord(record._count);
  const id = asString(record.id);
  return {
    id,
    code: id.slice(0, 8).toUpperCase(),
    status: asEnum(record.status, DEPOT_ORDER_STATUSES, 'DRAFT'),
    referenceNumber: asOptionalString(record.referenceNumber) ?? null,
    shippingLineId: asString(shippingLine.id),
    shippingLineName: asString(shippingLine.name),
    orderType: asEnum(record.orderType, WORK_INSTRUCTION_TYPES, 'MOVE'),
    quantity: asNumber(record.quantity),
    visitCount: asNumber(count.visits),
    dueDate: asOptionalString(record.dueDate) ?? null,
    notes: asOptionalString(record.notes) ?? null,
    createdAt: asString(record.createdAt),
  };
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/services/mappers/depot-order-row.mapper.test.ts`

Expected PASS, 6 tests.

- [ ] **Step 5: Sửa `depot-orders.service.ts` — thêm imports và hàm mới**

Thay đoạn import ở đầu file (cũ → mới):

```ts
// cũ:
import { apiClient } from './client';
import type { PaginationParams } from './dto';
```

```ts
// mới:
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { asRecord } from '../mappers/api-response.mapper';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapDepotOrderRow, type DepotOrderRow } from '../mappers/depot-order-row.mapper';
import { apiClient } from './client';
import type { PaginationParams } from './dto';
```

Thêm vào **cuối file** (sau dấu `};` đóng khối `depotOrdersService`):

```ts
export type { DepotOrderRow };

export function fetchDepotOrderPage(params: TableApiParams): Promise<TablePage<DepotOrderRow>> {
  return apiClient
    .get<unknown>('/depot-orders', { params })
    .then((body) => mapTablePage(body, mapDepotOrderRow));
}

export function fetchDepotOrderById(id: string): Promise<Record<string, unknown>> {
  return apiClient
    .get<unknown>(`/depot-orders/${id}`)
    .then((body) => {
      const wrapper = asRecord(body);
      return 'data' in wrapper ? asRecord(wrapper.data) : wrapper;
    });
}
```

- [ ] **Step 6: Typecheck web**

Run: `cd "$WT" && pnpm --filter @icd/web typecheck`

Expected: exit 0 (ngoại lệ duy nhất: TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`).

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/services/mappers/depot-order-row.mapper.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.test.ts \
  apps/web/src/services/api/depot-orders.service.ts
```

Expected: `depot-order-row.mapper.ts` (??) mới, `depot-order-row.mapper.test.ts` (??) mới, `depot-orders.service.ts` (M) đã sửa.

---

### Task 5: Nút thao tác

**Files:**
- Tạo: `apps/web/src/components/depot-orders/depot-order-actions.ts`
- Tạo (Test): `apps/web/src/components/depot-orders/depot-order-actions.test.ts`

Ghi chú: `DEPOT_ORDER_ACTIVE_STATUSES` đặt trong file này (không phải trong `depot-orders-table.tsx`) để tránh vòng import `actions → table → actions`. `depot-orders-table.tsx` (Task 6) re-export lại từ đây.

- [ ] **Step 1: Viết test fail**

```ts
// apps/web/src/components/depot-orders/depot-order-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEPOT_ORDER_ACTION_LABELS,
  DEPOT_ORDER_ACTIVE_STATUSES,
  depotOrderActions,
} from './depot-order-actions';

const manage = { permissionCodes: ['depot_order.manage', 'depot_order.read'] };
const manageOnly = { permissionCodes: ['depot_order.manage'] };
const readOnly = { permissionCodes: ['depot_order.read'] };
const noPerms = { permissionCodes: [] };

test('DRAFT + manage + read: activate, cancel, view', () => {
  assert.deepEqual(depotOrderActions({ status: 'DRAFT' }, manage), ['activate', 'cancel', 'view']);
});

test('DRAFT + chỉ manage, không read: activate, cancel', () => {
  assert.deepEqual(depotOrderActions({ status: 'DRAFT' }, manageOnly), ['activate', 'cancel']);
});

test('ACTIVE + manage + read: cancel, view', () => {
  assert.deepEqual(depotOrderActions({ status: 'ACTIVE' }, manage), ['cancel', 'view']);
});

test('ACTIVE + chỉ read: view', () => {
  assert.deepEqual(depotOrderActions({ status: 'ACTIVE' }, readOnly), ['view']);
});

test('COMPLETED + read: view', () => {
  assert.deepEqual(depotOrderActions({ status: 'COMPLETED' }, readOnly), ['view']);
});

test('COMPLETED không có quyền gì: []', () => {
  assert.deepEqual(depotOrderActions({ status: 'COMPLETED' }, noPerms), []);
});

test('CANCELLED + read: view', () => {
  assert.deepEqual(depotOrderActions({ status: 'CANCELLED' }, readOnly), ['view']);
});

test('DEPOT_ORDER_ACTIVE_STATUSES gồm DRAFT và ACTIVE', () => {
  assert.deepEqual([...DEPOT_ORDER_ACTIVE_STATUSES], ['DRAFT', 'ACTIVE']);
});

test('DEPOT_ORDER_ACTION_LABELS đầy đủ 3 key', () => {
  assert.equal(DEPOT_ORDER_ACTION_LABELS.activate, 'Kích hoạt');
  assert.equal(DEPOT_ORDER_ACTION_LABELS.cancel, 'Huỷ');
  assert.equal(DEPOT_ORDER_ACTION_LABELS.view, 'Xem');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/depot-orders/depot-order-actions.test.ts`

Expected FAIL — `Cannot find module './depot-order-actions'`

- [ ] **Step 3: Cài đặt**

```ts
// apps/web/src/components/depot-orders/depot-order-actions.ts
import { hasWebPermission } from '../../services/permissions';
import type { DepotOrderRow } from '../../services/mappers/depot-order-row.mapper';

export type DepotOrderActionKind = 'activate' | 'cancel' | 'view';

/** Trạng thái còn hiệu lực — đặt tại đây để tránh vòng import với depot-orders-table.tsx. */
export const DEPOT_ORDER_ACTIVE_STATUSES = ['DRAFT', 'ACTIVE'] as const;

export const DEPOT_ORDER_ACTION_LABELS: Record<DepotOrderActionKind, string> = {
  activate: 'Kích hoạt',
  cancel: 'Huỷ',
  view: 'Xem',
};

/** Nút nào hiện trên dòng lệnh kho depot, theo đúng thứ tự (spec §6.3). */
export function depotOrderActions(
  row: Pick<DepotOrderRow, 'status'>,
  user: { permissionCodes?: string[] },
): DepotOrderActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: DepotOrderActionKind[] = [];
  if (row.status === 'DRAFT' && can('depot_order.manage')) actions.push('activate');
  if ((row.status === 'DRAFT' || row.status === 'ACTIVE') && can('depot_order.manage')) {
    actions.push('cancel');
  }
  if (can('depot_order.read')) actions.push('view');
  return actions;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/depot-orders/depot-order-actions.test.ts`

Expected PASS, 8 tests.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/depot-orders/depot-order-actions.ts \
  apps/web/src/components/depot-orders/depot-order-actions.test.ts
```

Expected: cả hai file xuất hiện dưới dạng mới (??) chưa có trong index.

---

### Task 6: Cấu hình bảng + cột

**Files:**
- Tạo: `apps/web/src/components/depot-orders/depot-orders-table.tsx`
- Tạo (Test): `apps/web/src/components/depot-orders/depot-orders-table.test.tsx`

Ghi chú: Cột "Số tham chiếu" dùng `key: 'referenceNumber'` (không phải 'code') để khớp với `filterKeys` trong `DEPOT_ORDERS_TABLE` và với param API mà `QueryDepotOrdersDto` nhận. Hàm render hiện `row.referenceNumber ?? row.code` (fallback `id.slice(0,8).toUpperCase()`). `depotOrderColumns` nhận tham số `shippingLines` tùy chọn để render filter select theo danh sách hãng tàu từ `useApp()`. `depotOrderRowTone` DRAFT không overdue trả `'neutral'` (rowToneFor('DRAFT') = 'neutral' vì DRAFT không có trong STATUS_TONE map của `row-tone.ts`).

- [ ] **Step 1: Viết test fail**

```tsx
// apps/web/src/components/depot-orders/depot-orders-table.test.tsx
import assert from 'node:assert/strict';
import React from 'react';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DepotOrderRow } from '../../services/mappers/depot-order-row.mapper';
import {
  DEPOT_ORDERS_TABLE,
  WORK_INSTRUCTION_LABELS,
  depotOrderColumns,
  depotOrderRowTone,
} from './depot-orders-table';

const PAST = '2020-01-01T00:00:00.000Z';
const FAR_FUTURE = '2099-01-01T00:00:00.000Z';

const makeRow = (overrides: Partial<DepotOrderRow> = {}): DepotOrderRow => ({
  id: 'aaaabbbb-cccc-dddd-eeee-ffffffffffff',
  code: 'AAAABBBB',
  status: 'ACTIVE',
  referenceNumber: null,
  shippingLineId: 'sl-1',
  shippingLineName: 'COSCO',
  orderType: 'REPAIR',
  quantity: 10,
  visitCount: 2,
  dueDate: null,
  notes: null,
  createdAt: '2026-12-13T00:00:00.000Z',
  ...overrides,
});

test('depotOrderColumns() trả 7 cột', () => {
  assert.equal(depotOrderColumns().length, 7);
});

test('cột referenceNumber dùng referenceNumber khi có', () => {
  const cols = depotOrderColumns();
  const col = cols.find((c) => c.key === 'referenceNumber')!;
  const html = renderToStaticMarkup(col.render(makeRow({ referenceNumber: 'DEMO-DO-01' })) as React.ReactElement);
  assert.ok(html.includes('DEMO-DO-01'));
});

test('cột referenceNumber fallback id.slice(0,8).toUpperCase() khi null', () => {
  const cols = depotOrderColumns();
  const col = cols.find((c) => c.key === 'referenceNumber')!;
  const html = renderToStaticMarkup(col.render(makeRow({ referenceNumber: null })) as React.ReactElement);
  assert.ok(html.includes('AAAABBBB'));
});

test('cột progress hiện visitCount/quantity', () => {
  const cols = depotOrderColumns();
  const progress = cols.find((c) => c.key === 'progress')!;
  const result = String(progress.render(makeRow({ visitCount: 3, quantity: 10 })));
  assert.equal(result, '3/10');
});

test('cột progress hiện 0/0 khi quantity=0', () => {
  const cols = depotOrderColumns();
  const progress = cols.find((c) => c.key === 'progress')!;
  const result = String(progress.render(makeRow({ visitCount: 0, quantity: 0 })));
  assert.equal(result, '0/0');
});

test('depotOrderRowTone ACTIVE + overdue → alert', () => {
  const now = Date.now();
  assert.equal(depotOrderRowTone(makeRow({ status: 'ACTIVE', dueDate: PAST }), now), 'alert');
});

test('depotOrderRowTone ACTIVE + tương lai → active', () => {
  const now = Date.now();
  assert.equal(depotOrderRowTone(makeRow({ status: 'ACTIVE', dueDate: FAR_FUTURE }), now), 'active');
});

test('depotOrderRowTone DRAFT không overdue → neutral', () => {
  const now = Date.now();
  assert.equal(depotOrderRowTone(makeRow({ status: 'DRAFT', dueDate: FAR_FUTURE }), now), 'neutral');
});

test('depotOrderRowTone COMPLETED → done', () => {
  assert.equal(depotOrderRowTone(makeRow({ status: 'COMPLETED' })), 'done');
});

test('depotOrderRowTone CANCELLED → muted', () => {
  assert.equal(depotOrderRowTone(makeRow({ status: 'CANCELLED' })), 'muted');
});

test('DEPOT_ORDERS_TABLE.defaultStatus === ACTIVE', () => {
  assert.equal(DEPOT_ORDERS_TABLE.defaultStatus, 'ACTIVE');
});

test('WORK_INSTRUCTION_LABELS đủ 6 key với nhãn tiếng Việt', () => {
  assert.equal(Object.keys(WORK_INSTRUCTION_LABELS).length, 6);
  assert.equal(WORK_INSTRUCTION_LABELS.MOVE, 'Di chuyển');
  assert.equal(WORK_INSTRUCTION_LABELS.REPAIR, 'Sửa chữa');
  assert.equal(WORK_INSTRUCTION_LABELS.STRIP_STUFF, 'Rút/Đóng hàng');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/depot-orders/depot-orders-table.test.tsx`

Expected FAIL — `Cannot find module './depot-orders-table'`

- [ ] **Step 3: Cài đặt `depot-orders-table.tsx`**

```tsx
// apps/web/src/components/depot-orders/depot-orders-table.tsx
import React from 'react';
import { isOverdue } from '../../lib/order-deadline';
import { formatVietnamDateTime } from '../../lib/time';
import {
  DEPOT_ORDER_STATUSES,
  type DepotOrderRow,
  type DepotOrderStatus,
  type WorkInstructionType,
} from '../../services/mappers/depot-order-row.mapper';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import { DEPOT_ORDER_ACTIVE_STATUSES } from './depot-order-actions';

export { DEPOT_ORDER_ACTIVE_STATUSES } from './depot-order-actions';

export const DEPOT_ORDERS_TABLE: TableConfig = {
  view: 'depot-orders',
  statuses: DEPOT_ORDER_STATUSES,
  defaultStatus: 'ACTIVE',
  filterKeys: ['referenceNumber', 'shippingLineId', 'orderType'],
  sortKeys: ['createdAt', 'dueDate', 'referenceNumber'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export const DEPOT_ORDER_STATUS_LABELS: Record<DepotOrderStatus, string> = {
  DRAFT: 'Nháp',
  ACTIVE: 'Đang thực hiện',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã huỷ',
};

export const DEPOT_ORDER_STATUS_OPTIONS: readonly StatusTabOption[] = [
  { value: 'DRAFT', label: 'Nháp' },
  { value: 'ACTIVE', label: 'Đang thực hiện' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã huỷ' },
  { value: '', label: 'Tất cả' },
];

export const WORK_INSTRUCTION_LABELS: Record<WorkInstructionType, string> = {
  MOVE: 'Di chuyển',
  INSPECT: 'Giám định/Kiểm tra',
  STRIP_STUFF: 'Rút/Đóng hàng',
  REPAIR: 'Sửa chữa',
  WASH: 'Vệ sinh',
  SURVEY: 'Khảo sát',
};

export function depotOrderRowTone(
  row: Pick<DepotOrderRow, 'status' | 'dueDate'>,
  now?: number,
): RowTone {
  if (isOverdue(row.status, row.dueDate, DEPOT_ORDER_ACTIVE_STATUSES, now)) return 'alert';
  return rowToneFor(row.status);
}

const dateCsv = (value: string | null): string => (value ? formatVietnamDateTime(value) : '');

export function depotOrderColumns(
  shippingLines: Array<{ id: string; name: string }> = [],
  now?: number,
): Column<DepotOrderRow>[] {
  return [
    {
      key: 'referenceNumber',
      header: 'Số tham chiếu',
      filter: { kind: 'text', placeholder: 'Số tham chiếu' },
      sortKey: 'referenceNumber',
      render: (row) => (
        <span className="font-mono font-semibold">
          {row.referenceNumber ?? row.code}
        </span>
      ),
      csv: (row) => row.referenceNumber ?? row.code,
    },
    {
      key: 'shippingLineId',
      header: 'Hãng tàu',
      filter: shippingLines.length > 0
        ? { kind: 'select', options: shippingLines.map((s) => ({ value: s.id, label: s.name })) }
        : undefined,
      render: (row) => row.shippingLineName || '—',
      csv: (row) => row.shippingLineName,
    },
    {
      key: 'orderType',
      header: 'Loại',
      filter: {
        kind: 'select',
        options: (Object.entries(WORK_INSTRUCTION_LABELS) as [WorkInstructionType, string][]).map(
          ([value, label]) => ({ value, label }),
        ),
      },
      render: (row) => WORK_INSTRUCTION_LABELS[row.orderType] ?? row.orderType,
      csv: (row) => WORK_INSTRUCTION_LABELS[row.orderType] ?? row.orderType,
    },
    {
      key: 'progress',
      header: 'Tiến độ',
      render: (row) => `${row.visitCount}/${row.quantity}`,
      csv: (row) => `${row.visitCount}/${row.quantity}`,
    },
    {
      key: 'dueDate',
      header: 'Hạn',
      sortKey: 'dueDate',
      render: (row) => {
        const overdue = isOverdue(row.status, row.dueDate, DEPOT_ORDER_ACTIVE_STATUSES, now);
        return (
          <>
            {formatVietnamDateTime(row.dueDate)}
            {overdue && (
              <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
                Quá hạn
              </span>
            )}
          </>
        );
      },
      csv: (row) => {
        const overdue = isOverdue(row.status, row.dueDate, DEPOT_ORDER_ACTIVE_STATUSES, now);
        if (!row.dueDate) return '';
        return overdue
          ? `${formatVietnamDateTime(row.dueDate)} (Quá hạn)`
          : dateCsv(row.dueDate);
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => DEPOT_ORDER_STATUS_LABELS[row.status],
      csv: (row) => DEPOT_ORDER_STATUS_LABELS[row.status],
    },
    {
      key: 'createdAt',
      header: 'Ngày tạo',
      sortKey: 'createdAt',
      render: (row) => formatVietnamDateTime(row.createdAt),
      csv: (row) => dateCsv(row.createdAt),
    },
  ];
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/depot-orders/depot-orders-table.test.tsx`

Expected PASS, 12 tests.

- [ ] **Step 5: Typecheck web**

Run: `cd "$WT" && pnpm --filter @icd/web typecheck`

Expected: exit 0 (ngoại lệ duy nhất: TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`).

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/depot-orders/depot-orders-table.tsx \
  apps/web/src/components/depot-orders/depot-orders-table.test.tsx
```

Expected: cả hai file xuất hiện dưới dạng mới (??) chưa có trong index.

---

### Task 7: `DepotOrderDetail` — drawer Xem

**Files:**
- Create: `apps/web/src/components/depot-orders/DepotOrderDetail.tsx`
- Test: `apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx`

Ghi chú: Component nhận `record: Record<string, unknown>` (kết quả `fetchDepotOrderById`) và render thông tin + danh sách visit. `RowDrawer` do `DepotOrdersView` (Task 9) bọc bên ngoài. `fetchDepotOrderById` gọi từ Task 9 khi người dùng click "Xem" và kết quả lưu vào state trước khi mở drawer.

- [ ] **Step 1: Viết test render (failing)**

```tsx
// apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DepotOrderDetail } from './DepotOrderDetail';

const baseRecord: Record<string, unknown> = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  orderType: 'REPAIR',
  quantity: 5,
  notes: 'Ghi chú test',
  status: 'ACTIVE',
  shippingLine: { id: 'sl-1', name: 'Hãng A', scacCode: 'HA' },
  referenceNumber: 'REF-001',
  dueDate: '2027-06-01T00:00:00.000Z',
  createdAt: '2026-12-01T01:00:00.000Z',
  visits: [],
};

test('detail hiển thị thông tin cơ bản', () => {
  const html = renderToStaticMarkup(<DepotOrderDetail record={baseRecord} />);
  assert.ok(html.includes('Hãng A'), 'shippingLineName');
  assert.ok(html.includes('Sửa chữa'), 'orderType label REPAIR');
  assert.ok(html.includes('5'), 'quantity');
  assert.ok(html.includes('Ghi chú test'), 'notes');
  assert.ok(html.includes('REF-001'), 'referenceNumber');
});

test('detail hiển thị "Container trong lệnh (0)" khi visits rỗng', () => {
  const html = renderToStaticMarkup(<DepotOrderDetail record={baseRecord} />);
  assert.ok(html.includes('Container trong lệnh (0)'), 'nhãn số container');
  assert.ok(html.includes('Chưa có container nào được gắn vào lệnh này.'), 'thông báo danh sách rỗng');
});

test('detail hiển thị số container của visit', () => {
  const recordWithVisit: Record<string, unknown> = {
    ...baseRecord,
    visits: [
      { id: 'v1', container: { containerNumber: 'MSCU0000001' }, state: 'IN_YARD' },
    ],
  };
  const html = renderToStaticMarkup(<DepotOrderDetail record={recordWithVisit} />);
  assert.ok(html.includes('MSCU0000001'), 'containerNumber trong visit list');
  assert.ok(html.includes('IN_YARD'), 'trạng thái visit');
  assert.ok(html.includes('Container trong lệnh (1)'), 'nhãn số container');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/depot-orders/DepotOrderDetail.render.test.tsx
```

Expected FAIL: `Cannot find module './DepotOrderDetail'`

- [ ] **Step 3: Cài đặt**

```tsx
// apps/web/src/components/depot-orders/DepotOrderDetail.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import { asNumber, asOptionalString, asRecord, asRecords, asString } from '../../services/mappers/api-response.mapper';
import { WORK_INSTRUCTION_LABELS } from './depot-orders-table';

export function DepotOrderDetail({ record }: { record: Record<string, unknown> }) {
  const shippingLine = asRecord(record.shippingLine);
  const shippingLineName = asString(shippingLine.name) || '—';
  const orderTypeRaw = asString(record.orderType);
  // Ngoặc bắt buộc: trộn `??` với `||` không có ngoặc là lỗi cú pháp (TS5076).
  const orderTypeLabel =
    ((WORK_INSTRUCTION_LABELS as Record<string, string>)[orderTypeRaw] ?? orderTypeRaw) || '—';
  const quantity = asNumber(record.quantity, 0);
  const referenceNumber = asOptionalString(record.referenceNumber) ?? null;
  const dueDate = asOptionalString(record.dueDate) ?? null;
  const notes = asOptionalString(record.notes) ?? null;
  const createdAt = asString(record.createdAt);
  const visits = asRecords(record.visits);

  const fields: readonly { label: string; value: React.ReactNode }[] = [
    { label: 'Số tham chiếu', value: <span className="font-mono font-semibold">{referenceNumber ?? '—'}</span> },
    { label: 'Hãng tàu', value: shippingLineName },
    { label: 'Loại lệnh', value: orderTypeLabel },
    { label: 'Số lượng', value: quantity },
    { label: 'Hạn hoàn thành', value: formatVietnamDateTime(dueDate) },
    { label: 'Ghi chú', value: notes ?? '—' },
    { label: 'Ngày tạo', value: formatVietnamDateTime(createdAt) },
  ];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
        {fields.map(({ label, value }) => (
          <React.Fragment key={label}>
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-medium text-slate-800">{value}</dd>
          </React.Fragment>
        ))}
      </dl>

      <div>
        {/* Một chuỗi duy nhất: ghép `{n} chữ` sẽ bị renderToStaticMarkup chèn `<!-- -->` giữa các text node. */}
        <h4 className="mb-2 text-sm font-semibold text-slate-700">
          {`Container trong lệnh (${visits.length})`}
        </h4>
        {visits.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có container nào được gắn vào lệnh này.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded border border-slate-200 text-sm">
            {visits.map((visit) => {
              const container = asRecord(visit.container);
              const containerNumber = asString(container.containerNumber) || '—';
              const state = asString(visit.state);
              return (
                <li key={asString(visit.id)} className="flex items-center justify-between px-3 py-2">
                  <span className="font-mono font-semibold">{containerNumber}</span>
                  <span className="text-xs text-slate-500">{state}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.

Expected: PASS, 3 tests.

- [ ] **Step 5: Typecheck + lint**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`

Expected: exit 0 (ngoại lệ duy nhất: TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`).

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint src/components/depot-orders/DepotOrderDetail.tsx src/components/depot-orders/DepotOrderDetail.render.test.tsx`

Expected: không lỗi.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/depot-orders/DepotOrderDetail.tsx \
  apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx
```

Expected: cả hai file xuất hiện dưới dạng mới (`??`).


---

### Task 8: `DepotOrderCreateForm` — form tạo trong drawer

**Files:**
- Create: `apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx`
- Test: `apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx`

Ghi chú: `RowDrawer` do `DepotOrdersView` (Task 9) bọc bên ngoài. `validateDepotOrderForm` được export từ file component để test trực tiếp không cần render. Khi API trả lỗi, hiện thông báo lỗi bên trong form, giữ drawer mở.

- [ ] **Step 1: Viết test (failing)**

```tsx
// apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { validateDepotOrderForm, DepotOrderCreateForm } from './DepotOrderCreateForm';

// --- Hàm thuần validateDepotOrderForm ---

const now = new Date('2026-12-01T00:00:00.000Z').getTime();

test('validateDepotOrderForm: báo lỗi khi shippingLineId và orderType rỗng', () => {
  const errors = validateDepotOrderForm({ shippingLineId: '', orderType: '', quantity: '', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('shippingLineId' in errors, 'lỗi shippingLineId');
  assert.ok('orderType' in errors, 'lỗi orderType');
  assert.ok('quantity' in errors, 'lỗi quantity');
});

test('validateDepotOrderForm: báo lỗi quantity ngoài 1–10000', () => {
  const e0 = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '0', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in e0, 'quantity = 0 không hợp lệ');
  const e10001 = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '10001', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in e10001, 'quantity = 10001 không hợp lệ');
});

test('validateDepotOrderForm: báo lỗi quantity không phải số nguyên', () => {
  const eDecimal = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '1.5', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in eDecimal, 'quantity = 1.5 không hợp lệ');
  const eText = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '3a', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in eText, 'quantity = 3a không hợp lệ');
});

test('validateDepotOrderForm: báo lỗi dueDate không ở tương lai', () => {
  const errors = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '1', referenceNumber: '', dueDate: '2020-01-01T00:00', notes: '' }, now);
  assert.ok('dueDate' in errors, 'dueDate quá khứ bị từ chối');
});

test('validateDepotOrderForm: báo lỗi referenceNumber dài hơn 50 ký tự', () => {
  const errors = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '1', referenceNumber: 'x'.repeat(51), dueDate: '', notes: '' }, now);
  assert.ok('referenceNumber' in errors, 'referenceNumber > 50 bị từ chối');
});

test('validateDepotOrderForm: trả {} khi tất cả hợp lệ', () => {
  const errors = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'WASH', quantity: '3', referenceNumber: 'REF', dueDate: '', notes: '' }, now);
  assert.deepEqual(errors, {});
});

// --- Render test ---

function makeCtx(shippingLines: Array<{ id: string; name: string; active: boolean; createdAt: string }> = []): AppContextType {
  return {
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes: ['depot_order.manage'] },
    shippingLines,
  } as unknown as AppContextType;
}

test('form tạo có các nhãn trường bắt buộc', () => {
  const html = renderToStaticMarkup(
    <AppContext.Provider value={makeCtx()}>
      <DepotOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
  assert.ok(html.includes('Hãng tàu'), 'label Hãng tàu');
  assert.ok(html.includes('Loại lệnh'), 'label Loại lệnh');
  assert.ok(html.includes('Số lượng'), 'label Số lượng');
  assert.ok(html.includes('Hạn hoàn thành'), 'label Hạn hoàn thành');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/depot-orders/DepotOrderCreateForm.render.test.tsx
```

Expected FAIL: `Cannot find module './DepotOrderCreateForm'`


- [ ] **Step 3: Cài đặt**

```tsx
// apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { futureDateTimeError } from '../../lib/order-deadline';
import { vietnamDateTimeToIso } from '../../lib/time';
import { depotOrdersService } from '../../services/api/depot-orders.service';
import { toTableError } from '../data-table/table-query';
import { WORK_INSTRUCTION_LABELS } from './depot-orders-table';

export interface DepotOrderFormFields {
  shippingLineId: string;
  orderType: string;
  quantity: string;
  referenceNumber: string;
  dueDate: string;
  notes: string;
}

const WORK_INSTRUCTION_TYPES = Object.keys(WORK_INSTRUCTION_LABELS) as Array<keyof typeof WORK_INSTRUCTION_LABELS>;

export function validateDepotOrderForm(
  fields: DepotOrderFormFields,
  now?: number,
): Partial<Record<keyof DepotOrderFormFields, string>> {
  const errors: Partial<Record<keyof DepotOrderFormFields, string>> = {};
  if (!fields.shippingLineId) errors.shippingLineId = 'Vui lòng chọn hãng tàu.';
  if (!fields.orderType || !WORK_INSTRUCTION_TYPES.includes(fields.orderType as keyof typeof WORK_INSTRUCTION_LABELS)) {
    errors.orderType = 'Vui lòng chọn loại lệnh.';
  }
  // Chỉ nhận chữ số: `parseInt('1.5')` = 1 sẽ lọt qua nếu chỉ dùng parseInt.
  const qtyText = fields.quantity.trim();
  const qty = /^\d+$/.test(qtyText) ? Number(qtyText) : NaN;
  if (Number.isNaN(qty) || qty < 1 || qty > 10000) {
    errors.quantity = 'Số lượng phải là số nguyên từ 1 đến 10 000.';
  }
  if (fields.referenceNumber && fields.referenceNumber.length > 50) {
    errors.referenceNumber = 'Số tham chiếu tối đa 50 ký tự.';
  }
  if (fields.dueDate) {
    const dtErr = futureDateTimeError(fields.dueDate, now);
    if (dtErr) errors.dueDate = dtErr;
  }
  if (fields.notes && fields.notes.length > 2000) {
    errors.notes = 'Ghi chú tối đa 2 000 ký tự.';
  }
  return errors;
}

export const DEPOT_ORDER_CREATE_EMPTY: DepotOrderFormFields = {
  shippingLineId: '',
  orderType: '',
  quantity: '',
  referenceNumber: '',
  dueDate: '',
  notes: '',
};

export interface DepotOrderCreateFormProps {
  onCreated: () => void;
  onCancel: () => void;
}

const FIELD = 'mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm';
const LABEL = 'block text-sm font-medium text-slate-700';
const ERR = 'mt-0.5 text-xs text-rose-600';

export function DepotOrderCreateForm({ onCreated, onCancel }: DepotOrderCreateFormProps) {
  const { shippingLines } = useApp();
  const [fields, setFields] = useState<DepotOrderFormFields>(DEPOT_ORDER_CREATE_EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof DepotOrderFormFields, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = (k: keyof DepotOrderFormFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFields((f) => ({ ...f, [k]: e.target.value }));
    setErrors((er) => { const next = { ...er }; delete next[k]; return next; });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateDepotOrderForm(fields);
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setPending(true);
    setServerError(null);
    try {
      await depotOrdersService.create({
        shippingLineId: fields.shippingLineId,
        orderType: fields.orderType as 'MOVE' | 'INSPECT' | 'STRIP_STUFF' | 'REPAIR' | 'WASH' | 'SURVEY',
        quantity: Number(fields.quantity.trim()),
        referenceNumber: fields.referenceNumber.trim() || undefined,
        // Cùng cách quy đổi giờ VN với form Lệnh xuất hàng (release-order-form.ts).
        dueDate: fields.dueDate ? vietnamDateTimeToIso(fields.dueDate) ?? undefined : undefined,
        notes: fields.notes || undefined,
      });
      onCreated();
    } catch (reason) {
      setServerError(toTableError(reason).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {serverError && (
        <p className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {serverError}
        </p>
      )}

      <div>
        <label className={LABEL}>Hãng tàu <span className="text-rose-500">*</span></label>
        <select className={FIELD} value={fields.shippingLineId} onChange={set('shippingLineId')} disabled={pending}>
          <option value="">— Chọn hãng tàu —</option>
          {shippingLines.filter((s) => s.active).map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        {errors.shippingLineId && <p className={ERR}>{errors.shippingLineId}</p>}
      </div>

      <div>
        <label className={LABEL}>Loại lệnh <span className="text-rose-500">*</span></label>
        <select className={FIELD} value={fields.orderType} onChange={set('orderType')} disabled={pending}>
          <option value="">— Chọn loại lệnh —</option>
          {WORK_INSTRUCTION_TYPES.map((t) => (
            <option key={t} value={t}>{WORK_INSTRUCTION_LABELS[t]}</option>
          ))}
        </select>
        {errors.orderType && <p className={ERR}>{errors.orderType}</p>}
      </div>

      <div>
        <label className={LABEL}>Số lượng <span className="text-rose-500">*</span></label>
        <input type="number" min={1} max={10000} className={FIELD} value={fields.quantity} onChange={set('quantity')} disabled={pending} placeholder="1–10 000" />
        {errors.quantity && <p className={ERR}>{errors.quantity}</p>}
      </div>

      <div>
        <label className={LABEL}>Số tham chiếu</label>
        <input type="text" maxLength={50} className={FIELD} value={fields.referenceNumber} onChange={set('referenceNumber')} disabled={pending} placeholder="Tối đa 50 ký tự" />
        {errors.referenceNumber && <p className={ERR}>{errors.referenceNumber}</p>}
      </div>

      <div>
        <label className={LABEL}>Hạn hoàn thành</label>
        <input type="datetime-local" className={FIELD} value={fields.dueDate} onChange={set('dueDate')} disabled={pending} />
        {errors.dueDate && <p className={ERR}>{errors.dueDate}</p>}
      </div>

      <div>
        <label className={LABEL}>Ghi chú</label>
        <textarea rows={3} maxLength={2000} className={FIELD} value={fields.notes} onChange={set('notes')} disabled={pending} placeholder="Tối đa 2 000 ký tự" />
        {errors.notes && <p className={ERR}>{errors.notes}</p>}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onCancel} disabled={pending}
          className="rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          Huỷ
        </button>
        <button type="submit" disabled={pending}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {pending ? 'Đang tạo…' : 'Tạo lệnh'}
        </button>
      </div>
    </form>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.

Expected: PASS, 7 tests.

- [ ] **Step 5: Typecheck + lint**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`

Expected: exit 0.

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint src/components/depot-orders/DepotOrderCreateForm.tsx src/components/depot-orders/DepotOrderCreateForm.render.test.tsx`

Expected: không lỗi.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx
```

Expected: cả hai file xuất hiện dưới dạng mới (`??`).


---

### Task 9: Viết lại `DepotOrdersView.tsx`

**Files:**
- Modify (thay toàn bộ): `apps/web/src/components/DepotOrdersView.tsx`

Ghi chú: File hiện tại dùng `window.prompt`/`window.confirm`/`window.alert`, `useCommandAction`, hộp hổ phách thủ công. Tất cả bị thay bằng `useTableQuery` + `DenseTable` + `ConfirmDialog` theo đúng mẫu `MovementOrdersView.tsx`. Không có TDD trong task này — file test `DepotOrdersView.render.test.tsx` được tạo ở Task 10. Activate không cần input (không có hạn); cancel dùng `tone: 'danger'` không có ô lý do (brief B4 "cancel danger without reason").

- [ ] **Step 1: Cài đặt — Toàn bộ file `DepotOrdersView.tsx` mới**

```tsx
// apps/web/src/components/DepotOrdersView.tsx
import React, { useCallback, useMemo, useState } from 'react';
import { Building2, Download, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { depotOrdersService, fetchDepotOrderById, fetchDepotOrderPage } from '../services/api/depot-orders.service';
import type { DepotOrderRow } from '../services/mappers/depot-order-row.mapper';
import { hasWebPermission } from '../services/permissions';
import { ConfirmDialog } from './data-table/ConfirmDialog';
import {
  CSV_TRUNCATED_NOTICE,
  csvColumnsOf,
  csvFileName,
  downloadCsv,
  exportAllPages,
  toCsv,
} from './data-table/csv';
import { DenseTable, type RowActionItem } from './data-table/DenseTable';
import { RowDrawer } from './data-table/RowDrawer';
import { StatusTabs } from './data-table/StatusTabs';
import { TableNotice, type TableNoticeProps } from './data-table/TableNotice';
import { TablePager } from './data-table/TablePager';
import { toApiParams, toTableError } from './data-table/table-query';
import { useTableQuery } from './data-table/useTableQuery';
import {
  DEPOT_ORDER_ACTION_LABELS,
  depotOrderActions,
  type DepotOrderActionKind,
} from './depot-orders/depot-order-actions';
import { DepotOrderCreateForm } from './depot-orders/DepotOrderCreateForm';
import { DepotOrderDetail } from './depot-orders/DepotOrderDetail';
import {
  DEPOT_ORDERS_TABLE,
  DEPOT_ORDER_STATUS_OPTIONS,
  depotOrderColumns,
  depotOrderRowTone,
} from './depot-orders/depot-orders-table';

type Drawer =
  | { kind: 'create' }
  | { kind: 'view'; record: Record<string, unknown> };

interface PendingConfirm {
  kind: 'activate' | 'cancel';
  row: DepotOrderRow;
}

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

export function DepotOrdersView() {
  const { currentUser, shippingLines } = useApp();
  const table = useTableQuery(DEPOT_ORDERS_TABLE, fetchDepotOrderPage);
  const { patchState, reload } = table;
  const columns = useMemo(() => depotOrderColumns(shippingLines), [shippingLines]);
  const canManage = hasWebPermission(currentUser, 'depot_order.manage');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const closeNotice = useCallback(() => setNotice(null), []);

  const handleView = async (row: DepotOrderRow) => {
    try {
      const record = await fetchDepotOrderById(row.id);
      setDrawer({ kind: 'view', record });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    }
  };

  const actionFor = (
    kind: DepotOrderActionKind,
    row: DepotOrderRow,
  ): Pick<RowActionItem, 'onSelect' | 'tone'> => {
    if (kind === 'activate') return { onSelect: () => setConfirm({ kind: 'activate', row }) };
    if (kind === 'cancel') return { tone: 'danger', onSelect: () => setConfirm({ kind: 'cancel', row }) };
    return { onSelect: () => void handleView(row) };
  };

  const rowActions = (row: DepotOrderRow): RowActionItem[] =>
    depotOrderActions(row, currentUser).map((kind) => ({
      key: kind,
      label: DEPOT_ORDER_ACTION_LABELS[kind],
      ...actionFor(kind, row),
    }));

  const runConfirm = async (_value: string) => {
    if (!confirm || confirmPending) return;
    const { kind, row } = confirm;
    setConfirmPending(true);
    try {
      if (kind === 'activate') {
        await depotOrdersService.activate(row.id);
      } else {
        await depotOrdersService.cancel(row.id);
      }
      setNotice({
        tone: 'success',
        message: kind === 'activate'
          ? `Đã kích hoạt lệnh ${row.code}.`
          : `Đã huỷ lệnh ${row.code}.`,
      });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setConfirmPending(false);
      setConfirm(null);
      reload();
    }
  };

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows, truncated } = await exportAllPages(
        fetchDepotOrderPage,
        toApiParams(DEPOT_ORDERS_TABLE, table.state),
      );
      downloadCsv(csvFileName('depot-orders'), toCsv(csvColumnsOf(columns), rows));
      if (truncated) setNotice({ tone: 'info', message: CSV_TRUNCATED_NOTICE });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
          <Building2 className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lệnh kho depot
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={exporting}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Đang xuất…' : 'Xuất CSV'}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setDrawer({ kind: 'create' })}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              + Tạo lệnh depot
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice
          tone={notice.tone}
          message={notice.message}
          action={notice.action}
          onClose={closeNotice}
        />
      )}

      <StatusTabs
        label="Trạng thái lệnh kho depot"
        options={DEPOT_ORDER_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách lệnh kho depot"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => depotOrderRowTone(row)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(k, v) => table.setFilter(k, v)}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có lệnh kho depot nào khớp bộ lọc."
      />

      {table.meta && (
        <TablePager
          page={table.state.page}
          pageSize={table.state.pageSize}
          total={table.meta.total}
          onPageChange={table.setPage}
          onPageSizeChange={table.setPageSize}
        />
      )}

      {drawer?.kind === 'create' && (
        <RowDrawer title="Tạo lệnh depot" onClose={() => setDrawer(null)}>
          <DepotOrderCreateForm
            onCreated={() => {
              setDrawer(null);
              setNotice({ tone: 'success', message: 'Đã tạo lệnh kho depot.' });
              reload();
            }}
            onCancel={() => setDrawer(null)}
          />
        </RowDrawer>
      )}

      {drawer?.kind === 'view' && (
        <RowDrawer title="Chi tiết lệnh kho depot" onClose={() => setDrawer(null)}>
          <DepotOrderDetail record={drawer.record} />
        </RowDrawer>
      )}

      {confirm?.kind === 'activate' && (
        <ConfirmDialog
          key={confirm.row.id + '-activate'}
          title={`Kích hoạt lệnh ${confirm.row.code}?`}
          message={`Lệnh ${confirm.row.referenceNumber ?? confirm.row.code} sẽ chuyển sang trạng thái Đang thực hiện.`}
          confirmLabel="Kích hoạt"
          pending={confirmPending}
          onConfirm={(v) => void runConfirm(v)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm?.kind === 'cancel' && (
        <ConfirmDialog
          key={confirm.row.id + '-cancel'}
          title={`Huỷ lệnh ${confirm.row.code}?`}
          message={`Lệnh ${confirm.row.referenceNumber ?? confirm.row.code} sẽ bị huỷ và không thể khôi phục.`}
          confirmLabel="Huỷ lệnh"
          tone="danger"
          pending={confirmPending}
          onConfirm={(v) => void runConfirm(v)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Typecheck web**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`

Expected: exit 0 (ngoại lệ duy nhất: TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`).

- [ ] **Step 3: Lint**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint src/components/DepotOrdersView.tsx`

Expected: không lỗi.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/DepotOrdersView.tsx
```

Expected: một dòng `DepotOrdersView.tsx` có **cột thứ hai là `M`** (thường là `AM`: file đã nằm trong index tạm từ Task 0, nay nội dung khác index). Cột thứ hai trống nghĩa là file chưa được ghi đè — kiểm lại Step 1.


---

### Task 10: Kiểm tra toàn bộ đợt 2

**Files:**
- Tạo (Test): `apps/web/src/components/DepotOrdersView.render.test.tsx`

Lỗi phát sinh ở bất kỳ bước nào: quay lại task tương ứng sửa, rồi chạy lại toàn bộ Task 10.

- [ ] **Step 1: Viết test render (failing)**

```tsx
// apps/web/src/components/DepotOrdersView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { DepotOrdersView } from './DepotOrdersView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes },
    shippingLines: [],
    containerVisits: [],
    movementOrders: [],
    consignees: [],
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <DepotOrdersView />
    </AppContext.Provider>,
  );
}

test('trang Lệnh kho depot có khung bảng chung và loading skeleton', () => {
  const html = render(['depot_order.manage', 'depot_order.read']);
  assert.ok(html.includes('Lệnh kho depot'), 'tiêu đề');
  assert.ok(html.includes('+ Tạo lệnh depot'), 'nút Tạo lệnh depot');
  assert.ok(html.includes('Xuất CSV'), 'nút Xuất CSV');
  for (const tab of ['Nháp', 'Đang thực hiện', 'Hoàn thành', 'Đã huỷ', 'Tất cả']) {
    assert.ok(html.includes(tab), `tab trạng thái: ${tab}`);
  }
  assert.ok(html.includes('Danh sách lệnh kho depot'), 'caption bảng');
  assert.ok(html.includes('data-skeleton-row'), 'skeleton row khi loading=true');
});

test('người dùng chỉ đọc không thấy nút Tạo lệnh depot', () => {
  const html = render(['depot_order.read']);
  assert.ok(!html.includes('+ Tạo lệnh depot'), 'không có nút tạo');
  assert.ok(html.includes('Xuất CSV'), 'vẫn có xuất CSV');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/DepotOrdersView.render.test.tsx
```

Expected FAIL: lỗi import vì `DepotOrdersView.tsx` chưa có (hoặc chưa export đúng symbol). Nếu Task 9 đã cài và export `DepotOrdersView`, thì fail vì thiếu tab "Đang thực hiện" (file cũ dùng tên khác).

- [ ] **Step 3: Xác nhận PASS sau khi Task 9 cài xong**

Task 10 phụ thuộc Task 9. Sau khi Task 9 viết lại `DepotOrdersView.tsx` đúng theo plan, chạy lại:

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/DepotOrdersView.render.test.tsx
```

Expected PASS: `pass 2 fail 0`.

- [ ] **Step 4: Toàn bộ test web**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx"
```

Expected: dòng tổng kết `fail 0` (số test tăng so với mốc Task 0, bao gồm tất cả test của đợt 2).


- [ ] **Step 5: Test API của phần đã đổi**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && rtk pnpm --filter @icd/api test -- depot-order
```

Expected: mọi suite PASS, bao gồm `query-depot-orders.dto.spec`, `depot-order-list-query.util.spec`, `depot-order-list.spec` và `depot-order.service.spec` (đã sửa).

- [ ] **Step 6: Typecheck hai app**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck
```

Expected: exit 0.

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/api typecheck
```

Expected: chỉ còn lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`, không có lỗi mới.

- [ ] **Step 7: Lint file web mới/đã sửa**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint \
  src/services/api/depot-orders.service.ts \
  src/services/mappers/depot-order-row.mapper.ts \
  src/services/mappers/depot-order-row.mapper.test.ts \
  src/components/depot-orders/depot-order-actions.ts \
  src/components/depot-orders/depot-order-actions.test.ts \
  src/components/depot-orders/depot-orders-table.tsx \
  src/components/depot-orders/depot-orders-table.test.tsx \
  src/components/depot-orders/DepotOrderDetail.tsx \
  src/components/depot-orders/DepotOrderDetail.render.test.tsx \
  src/components/depot-orders/DepotOrderCreateForm.tsx \
  src/components/depot-orders/DepotOrderCreateForm.render.test.tsx \
  src/components/DepotOrdersView.tsx \
  src/components/DepotOrdersView.render.test.tsx
```

Expected: không có error.

- [ ] **Step 8: Lint file API mới/đã sửa**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/api" && npx eslint \
  src/modules/depot-orders/dtos/query-depot-orders.dto.ts \
  src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts \
  src/modules/depot-orders/utils/depot-order-list-query.util.ts \
  src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts \
  src/modules/depot-orders/services/depot-order.service.ts \
  src/modules/depot-orders/services/depot-order.service.spec.ts \
  src/modules/depot-orders/services/depot-order-list.spec.ts
```

Expected: không có error.

- [ ] **Step 9: Rà nhanh phạm vi**

Run:
```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/api/src apps/web/src
```

Expected:
- dòng có **cột thứ hai `M`** (thường `AM`, vì ở WT các file này chưa có trong HEAD nhưng đã vào index tạm từ Task 0) chỉ ở các file Modify trong Bản đồ file;
- dòng `??` là các file Create mới của đợt này; không có file lạ ngoài danh sách.

- [ ] **Step 10: Grep kiểm tra không còn mã cũ**

Run:
```bash
grep -n "window\.prompt\|window\.confirm\|window\.alert\|useCommandAction" \
  "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web/src/components/DepotOrdersView.tsx"
```

Expected: không có dòng nào.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase2.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/depot-orders \
  apps/web/src/services/api/depot-orders.service.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.ts \
  apps/web/src/components/depot-orders \
  apps/web/src/components/DepotOrdersView.tsx \
  apps/web/src/components/DepotOrdersView.render.test.tsx
```

Expected:
- cột thứ hai `M` (thường `AM`) ở các file sửa: `query-depot-orders.dto.ts`, `depot-order.service.ts`, `depot-order.service.spec.ts`, `depot-orders.service.ts` (web), `DepotOrdersView.tsx`;
- `??` ở các file mới: `query-depot-orders.dto.spec.ts`, `depot-order-list-query.util.ts`, `depot-order-list-query.util.spec.ts`, `depot-order-list.spec.ts`, `depot-order-row.mapper.ts`, `depot-order-row.mapper.test.ts`, `depot-order-actions.ts`, `depot-order-actions.test.ts`, `depot-orders-table.tsx`, `depot-orders-table.test.tsx`, `DepotOrderDetail.tsx`, `DepotOrderDetail.render.test.tsx`, `DepotOrderCreateForm.tsx`, `DepotOrderCreateForm.render.test.tsx`, `DepotOrdersView.render.test.tsx`.

---

### Task 11: Đóng gói patch và áp vào main (chỉ khi người dùng đồng ý)

**Files:**
- Tạo: `docs/superpowers/patches/2026-12-13-orders-phase-2.patch` (ngoài repo — nằm trong worktree `docs/` nhưng không được index bởi patch)

Ghi chú:
- Dùng index tạm `D:/tmp/orders-phase2.index` từ Task 0, **không** đụng index thật của worktree, không commit.
- Chỉ `git add -N` danh sách file Create tường minh. Worktree còn nhiều file untracked từ các phiên trước (Cổng, bãi, đợt 1…), không được lọt vào patch.
- Các file tracked có sẵn từ trước (vd `DepotOrdersView.tsx`, `depot-order.service.ts`, `depot-orders.service.ts` web) nằm trong index từ Task 0 — diff của chúng là phần sửa đợt này, không cần `add -N`.
- Áp vào main **chỉ** khi người dùng trả lời đồng ý. Ở main: chỉ `commit` + `push` ở Step 7 (danh sách file tường minh, theo yêu cầu "xong tới đâu up git tới đó"); không `stash`, `checkout`, `reset`, `clean`, `restore`, không `pnpm install`.
- Trước khi áp: kiểm tra symbol trong các file sửa có phụ thuộc symbol chỉ tồn tại ở WT (không có ở main). Nếu có, dừng và báo người dùng.

- [ ] **Step 1: Đánh dấu file mới trong index tạm**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$WT"
export GIT_INDEX_FILE=D:/tmp/orders-phase2.index
git add -N -- \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.ts \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts \
  apps/api/src/modules/depot-orders/services/depot-order-list.spec.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.test.ts \
  apps/web/src/components/depot-orders/depot-order-actions.ts \
  apps/web/src/components/depot-orders/depot-order-actions.test.ts \
  apps/web/src/components/depot-orders/depot-orders-table.tsx \
  apps/web/src/components/depot-orders/depot-orders-table.test.tsx \
  apps/web/src/components/depot-orders/DepotOrderDetail.tsx \
  apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx \
  apps/web/src/components/DepotOrdersView.render.test.tsx
git diff --binary --stat -- \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.ts \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.ts \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts \
  apps/api/src/modules/depot-orders/services/depot-order.service.ts \
  apps/api/src/modules/depot-orders/services/depot-order.service.spec.ts \
  apps/api/src/modules/depot-orders/services/depot-order-list.spec.ts \
  apps/web/src/services/api/depot-orders.service.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.test.ts \
  apps/web/src/components/depot-orders/depot-order-actions.ts \
  apps/web/src/components/depot-orders/depot-order-actions.test.ts \
  apps/web/src/components/depot-orders/depot-orders-table.tsx \
  apps/web/src/components/depot-orders/depot-orders-table.test.tsx \
  apps/web/src/components/depot-orders/DepotOrderDetail.tsx \
  apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx \
  apps/web/src/components/DepotOrdersView.tsx \
  apps/web/src/components/DepotOrdersView.render.test.tsx
unset GIT_INDEX_FILE
```

Expected từ `--stat`: chỉ liệt kê các file trong Bản đồ file (§B1 của brief). Nếu thấy file lạ ngoài danh sách: dừng, báo người dùng.

- [ ] **Step 2: Xuất patch và kiểm tra**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
mkdir -p "$WT/docs/superpowers/patches"
cd "$WT"
export GIT_INDEX_FILE=D:/tmp/orders-phase2.index
git diff --binary -- \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.ts \
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.ts \
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts \
  apps/api/src/modules/depot-orders/services/depot-order.service.ts \
  apps/api/src/modules/depot-orders/services/depot-order.service.spec.ts \
  apps/api/src/modules/depot-orders/services/depot-order-list.spec.ts \
  apps/web/src/services/api/depot-orders.service.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.ts \
  apps/web/src/services/mappers/depot-order-row.mapper.test.ts \
  apps/web/src/components/depot-orders/depot-order-actions.ts \
  apps/web/src/components/depot-orders/depot-order-actions.test.ts \
  apps/web/src/components/depot-orders/depot-orders-table.tsx \
  apps/web/src/components/depot-orders/depot-orders-table.test.tsx \
  apps/web/src/components/depot-orders/DepotOrderDetail.tsx \
  apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx \
  apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx \
  apps/web/src/components/DepotOrdersView.tsx \
  apps/web/src/components/DepotOrdersView.render.test.tsx \
  > "$WT/docs/superpowers/patches/2026-12-13-orders-phase-2.patch"
unset GIT_INDEX_FILE
git -C "$MAIN" apply --check "$WT/docs/superpowers/patches/2026-12-13-orders-phase-2.patch"
```

Expected: `apply --check` im lặng, exit 0. Nếu báo lỗi whitespace/CRLF: báo người dùng và hỏi có được thử `--ignore-whitespace` không. Chỉ thử sau khi người dùng đồng ý. Nếu còn lỗi: dừng, không ép áp.

- [ ] **Step 3: Kiểm symbol WT-only**

Mã mới của đợt 2 import các symbol có sẵn dưới đây. Kiểm từng symbol có thật ở main, để tránh lặp lại lỗi `NavigationContext.containerNumber` của đợt 1 (file có ở main nhưng thiếu symbol):

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
check() { # $1 = file (tương đối từ $MAIN); các tham số sau = symbol phải được export
  local rel="$1"; shift
  [ -f "$MAIN/$rel" ] || { echo "MISSING file $rel"; return; }
  for sym in "$@"; do
    grep -Eq "export[^=]*\b$sym\b" "$MAIN/$rel" && echo "OK $sym" || echo "MISSING $sym ($rel)"
  done
}
check apps/api/src/common/dto/pagination-query.dto.ts PaginationQueryDto
check apps/api/src/common/utils/status-counts.util.ts toStatusCounts
check apps/api/src/common/types/authenticated-user.types.ts AuthenticatedUser
check apps/web/src/components/data-table/ConfirmDialog.tsx ConfirmDialog
check apps/web/src/components/data-table/DenseTable.tsx Column DenseTable RowActionItem
check apps/web/src/components/data-table/RowDrawer.tsx RowDrawer
check apps/web/src/components/data-table/StatusTabs.tsx StatusTabOption StatusTabs
check apps/web/src/components/data-table/TableNotice.tsx TableNotice TableNoticeProps
check apps/web/src/components/data-table/TablePager.tsx TablePager
check apps/web/src/components/data-table/csv.ts CSV_TRUNCATED_NOTICE csvColumnsOf csvFileName downloadCsv exportAllPages toCsv
check apps/web/src/components/data-table/row-tone.ts RowTone rowToneFor
check apps/web/src/components/data-table/table-query.ts TableApiParams TableConfig TablePage toApiParams toTableError
check apps/web/src/components/data-table/useTableQuery.ts useTableQuery
check apps/web/src/context/AppContext.tsx useApp AppContextType
check apps/web/src/context/app-context.shared.ts AppContext
check apps/web/src/lib/order-deadline.ts futureDateTimeError isOverdue
check apps/web/src/lib/time.ts formatVietnamDateTime vietnamDateTimeToIso
check apps/web/src/services/mappers/api-response.mapper.ts asEnum asNumber asOptionalString asRecord asRecords asString
check apps/web/src/services/mappers/table-page.mapper.ts mapTablePage
check apps/web/src/services/permissions.ts hasWebPermission
check apps/web/src/services/api/depot-orders.service.ts depotOrdersService
grep -Eq "\b(DepotOrderStatus|WorkInstructionType)\b" "$MAIN/apps/api/src/generated/prisma/enums.ts" && echo "OK prisma enums" || echo "MISSING prisma enums DepotOrderStatus/WorkInstructionType"
```

Expected: mọi dòng bắt đầu bằng `OK`. Nếu có dòng `MISSING`: dừng, báo người dùng **"STOPPED — main thiếu `<symbol>` trong `<file>`"** (thường do patch đợt 1 chưa áp hoặc main lệch WT). Không tiếp tục.

- [ ] **Step 4: Hỏi người dùng**

Báo:
- Đường dẫn patch: `$WT/docs/superpowers/patches/2026-12-13-orders-phase-2.patch`
- Số file thay đổi (từ `--stat`)
- Kết quả `apply --check` (thành công hay lỗi gì)

Hỏi: **"Áp patch Lệnh đợt 2 vào main?"** Dừng ở đây cho tới khi người dùng trả lời.

- [ ] **Step 5: Áp vào main (chỉ sau khi người dùng đồng ý)**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
git -C "$MAIN" apply "$WT/docs/superpowers/patches/2026-12-13-orders-phase-2.patch"
rtk git -C "$MAIN" status --short
```

Expected: exit 0. `status` cho thấy các file đã sửa/thêm khớp Bản đồ file.

- [ ] **Step 6: Kiểm lại trên main**

Run:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$MAIN/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx"
```

Expected: `fail 0`.

Nếu đường dẫn tsx ở main khác phiên bản, tìm bằng:
```bash
ls "$MAIN/node_modules/.pnpm" | grep '^tsx@'
```
Không cài thêm gì.

Run:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$MAIN" && pnpm --filter @icd/web typecheck
```

Expected: exit 0.

Run:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$MAIN" && rtk pnpm --filter @icd/api test -- depot-order
```

Expected: mọi suite PASS.

Run:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$MAIN" && pnpm --filter @icd/api typecheck
```

Expected: chỉ còn lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`.

- [ ] **Step 7: Commit + push trên main (chỉ sau khi Step 6 xanh)**

Người dùng đã yêu cầu ngày 2026-12-14: "cứ xong tới đâu up git giúp tôi tới đó", trên nhánh `feat/logistics-interface-refresh` của main checkout. Chỉ commit **đúng danh sách file của patch** cộng file patch; không commit ở worktree; không đụng nhánh `main` trên GitHub; không `stash`/`checkout`/`reset`/`clean`/`restore`.

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$MAIN"
[ "$(git rev-parse --abbrev-ref HEAD)" = "feat/logistics-interface-refresh" ] || { echo "STOPPED — main không ở nhánh feat/logistics-interface-refresh"; exit 1; }
mkdir -p docs/superpowers/patches
cp "$WT/docs/superpowers/patches/2026-12-13-orders-phase-2.patch" docs/superpowers/patches/
FILES=(
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.ts
  apps/api/src/modules/depot-orders/dtos/query-depot-orders.dto.spec.ts
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.ts
  apps/api/src/modules/depot-orders/utils/depot-order-list-query.util.spec.ts
  apps/api/src/modules/depot-orders/services/depot-order.service.ts
  apps/api/src/modules/depot-orders/services/depot-order.service.spec.ts
  apps/api/src/modules/depot-orders/services/depot-order-list.spec.ts
  apps/web/src/services/api/depot-orders.service.ts
  apps/web/src/services/mappers/depot-order-row.mapper.ts
  apps/web/src/services/mappers/depot-order-row.mapper.test.ts
  apps/web/src/components/depot-orders/depot-order-actions.ts
  apps/web/src/components/depot-orders/depot-order-actions.test.ts
  apps/web/src/components/depot-orders/depot-orders-table.tsx
  apps/web/src/components/depot-orders/depot-orders-table.test.tsx
  apps/web/src/components/depot-orders/DepotOrderDetail.tsx
  apps/web/src/components/depot-orders/DepotOrderDetail.render.test.tsx
  apps/web/src/components/depot-orders/DepotOrderCreateForm.tsx
  apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx
  apps/web/src/components/DepotOrdersView.tsx
  apps/web/src/components/DepotOrdersView.render.test.tsx
  docs/superpowers/patches/2026-12-13-orders-phase-2.patch
)
git add -- "${FILES[@]}"
git commit -m "feat(orders): Lệnh kho depot dạng bảng ContPark (đợt 2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- "${FILES[@]}"
rtk git push origin feat/logistics-interface-refresh
git rev-parse HEAD
git rev-parse origin/feat/logistics-interface-refresh
```

Expected: commit báo `21 files changed` (hoặc ít hơn nếu có file không đổi); push thành công; hai dòng `rev-parse` cuối in **cùng một SHA**. `git commit -- <paths>` chỉ ghi các path đã liệt kê, nên thay đổi khác đang có ở main không bị kéo theo. Nếu push bị từ chối (non-fast-forward): dừng, báo người dùng, **không** `--force`.

- [ ] **Step 8: Checkpoint** — báo người dùng SHA commit và trạng thái push. Worktree vẫn không commit.

---

### Task 12: Dữ liệu demo + xem giao diện (chỉ khi người dùng đồng ý)

**Files:**
- Tạo: `D:/tmp/orders-demo/demo_depot_orders.py` (ngoài repo)

Ghi chú:
- API main chạy trên cổng 3002 (`http://localhost:3002/api`), web main trên cổng 5174.
- Script dùng Python thuần (`urllib`), không cần thư viện ngoài, chạy với `python -I`.
- Script **không in** email, mật khẩu hay token.
- Nếu API từ chối: in `STOPPED — <bước + thông báo API>` và thoát non-zero. Không tự chèn dữ liệu nền.
- Idempotent: kiểm tra lệnh `DEMO-DO-*` đã có trước khi tạo — dừng ngay nếu đã tồn tại.
- Không đụng bản ghi MSCU4626149, VFCU7482910, DEMO-RO-01..04 hay bất kỳ bản ghi không thuộc demo đợt này.
- Tab "Hoàn thành" sẽ trống vì không có cách đặt `COMPLETED` qua API (spec §10.1).

- [ ] **Step 1: Viết script**

```python
# D:/tmp/orders-demo/demo_depot_orders.py
"""Demo data for depot orders (orders phase 2).

Usage: python -I demo_depot_orders.py <root .env> check|apply

- check: read-only, prints what would be created.
- apply: creates depot orders through the real API (main, port 3002).
Never prints email, password or tokens.
"""
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

sys.stdout.reconfigure(encoding='utf-8')

API = 'http://localhost:3002/api'
REF_PREFIX = 'DEMO-DO-'

env = {}
for raw in open(sys.argv[1], encoding='utf-8'):
    line = raw.strip()
    if not line or line.startswith('#') or '=' not in line:
        continue
    k, v = line.split('=', 1)
    env[k.strip()] = v.strip().strip('"').strip("'")

mode = sys.argv[2] if len(sys.argv) > 2 else 'check'
if mode not in ('check', 'apply'):
    sys.exit('mode must be check or apply')


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(API + path, data=data, headers=headers, method=method)
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e:
        raw_body = e.read() or b'{}'
        try:
            parsed = json.loads(raw_body)
        except ValueError:
            parsed = {}
        return {'HTTP_ERROR': e.code, 'body': parsed}


def error_of(res):
    body = res.get('body', {}) if isinstance(res.get('body'), dict) else {}
    err = body.get('error') if isinstance(body.get('error'), dict) else {}
    msg = body.get('message') or err.get('message') or ''
    if isinstance(msg, list):
        msg = '; '.join(str(m) for m in msg)
    return f"HTTP {res['HTTP_ERROR']} {msg}".strip()


login = call('POST', '/auth/login', {
    'email': env.get('BOOTSTRAP_ADMIN_EMAIL', ''),
    'password': env.get('BOOTSTRAP_ADMIN_PASSWORD', ''),
})
if 'HTTP_ERROR' in login:
    sys.exit('login failed (' + str(login['HTTP_ERROR']) + ') - API chua chay hoac .env thieu tai khoan admin.')
d = login.get('data', login)
TOKEN = d.get('accessToken') or d.get('access_token')
if not TOKEN:
    sys.exit('login failed - khong nhan duoc access token.')


def get(path):
    res = call('GET', path, token=TOKEN)
    if 'HTTP_ERROR' in res:
        sys.exit(f'STOPPED — GET {path}: {error_of(res)}')
    return res


def write(method, path, body=None):
    res = call(method, path, body, token=TOKEN)
    return (None, error_of(res)) if 'HTTP_ERROR' in res else (res.get('data', res), None)


def iso_now_plus(seconds):
    dt = datetime.now(tz=timezone.utc) + timedelta(seconds=seconds)
    return dt.strftime('%Y-%m-%dT%H:%M:%S.000Z')


# (suffix, orderType, quantity, dueDate_seconds_or_None, final_status, note)
PLAN = [
    ('01', 'REPAIR',      5, 7 * 86400,  'DRAFT',     'Demo: lenh sua chua, nhap'),
    ('02', 'WASH',        3, 2 * 86400,  'DRAFT',     'Demo: lenh ve sinh, nhap'),
    ('03', 'MOVE',       10, 180,        'DRAFT',     'Demo: lenh di chuyen, han 3 phut (se hien Qua han)'),
    ('04', 'INSPECT',     2, 5 * 86400,  'ACTIVE',    'Demo: lenh giam dinh, dang thuc hien'),
    ('05', 'STRIP_STUFF', 4, 10 * 86400, 'ACTIVE',    'Demo: lenh rut hang, dang thuc hien'),
    ('06', 'SURVEY',      1, None,       'ACTIVE',    'Demo: lenh khao sat, khong co han'),
    ('07', 'REPAIR',      8, 3 * 86400,  'CANCELLED', 'Demo: lenh da huy'),
]

# ── CHECK ─────────────────────────────────────────────────────────────────────

do_list = get('/depot-orders?pageSize=200')
do_meta = do_list.get('meta', {})
existing = do_list.get('data', [])
# Lọc phía server (referenceNumber contains, thêm ở Task 2) để không sót bản demo nằm ngoài 200 dòng đầu.
demo_found = get('/depot-orders?pageSize=200&referenceNumber=' + REF_PREFIX).get('data', [])
demo_existing = [r for r in demo_found if str(r.get('referenceNumber') or '').startswith(REF_PREFIX)]

master = get('/admin/master-data')
shipping_lines = (
    master.get('shippingLines')
    or (master.get('data') or {}).get('shippingLines')
    or []
)
first_sl = shipping_lines[0] if shipping_lines else None

print('--- Lenh kho depot statusCounts:', json.dumps(do_meta.get('statusCounts', {}), ensure_ascii=False))
print(f'--- Lenh kho depot dang co: {len(existing)} (trong do demo {REF_PREFIX}*: {len(demo_existing)})')
print(f'--- Hang tau trong master data: {len(shipping_lines)}')
print(f'--- Hang tau dau tien: {first_sl["name"] if first_sl else "(khong co)"}')
print('--- Se tao:')
for suffix, otype, qty, due_secs, final, note in PLAN:
    ref = REF_PREFIX + suffix
    due_str = f'+{due_secs // 60} phut' if due_secs is not None else 'khong co han'
    print(f'    {ref}: orderType={otype} qty={qty} dueDate={due_str} -> {final}')

if mode == 'check':
    sys.exit(0)

# ── APPLY ─────────────────────────────────────────────────────────────────────

if demo_existing:
    refs = [r.get('referenceNumber') for r in demo_existing]
    print(f'STOPPED — da co {len(demo_existing)} lenh {REF_PREFIX}* trong DB ({refs}). Khong tao trung.')
    sys.exit(1)
if not first_sl:
    print('STOPPED — khong co hang tau trong master data. Khong tu chen du lieu nen.')
    sys.exit(1)

sl_id = first_sl['id']
print(f'\n=== Tao lenh kho depot (hang tau: {first_sl["name"]}) ===')

created = {}
for suffix, otype, qty, due_secs, final, note in PLAN:
    ref = REF_PREFIX + suffix
    body = {
        'shippingLineId': sl_id,
        'orderType': otype,
        'quantity': qty,
        'referenceNumber': ref,
        'notes': note,
    }
    if due_secs is not None:
        body['dueDate'] = iso_now_plus(due_secs)
    do, err = write('POST', '/depot-orders', body)
    if err:
        print(f'STOPPED — tao {ref}: {err}')
        sys.exit(1)
    created[suffix] = do['id']
    print(f'  tao {ref} ({otype} qty={qty}): OK -> id {do["id"][:8].upper()}')

for suffix, otype, qty, due_secs, final, note in PLAN:
    ref = REF_PREFIX + suffix
    do_id = created[suffix]
    if final == 'ACTIVE':
        _, err = write('PUT', f'/depot-orders/{do_id}/activate')
        if err:
            print(f'STOPPED — kich hoat {ref}: {err}')
            sys.exit(1)
        print(f'  kich hoat {ref}: OK')
    elif final == 'CANCELLED':
        _, err = write('PUT', f'/depot-orders/{do_id}/cancel')
        if err:
            print(f'STOPPED — huy {ref}: {err}')
            sys.exit(1)
        print(f'  huy {ref}: OK')
    else:
        print(f'  {ref} giu o DRAFT')

after = get('/depot-orders?pageSize=1').get('meta', {}).get('statusCounts', {})
print('\nstatusCounts sau:', json.dumps(after, ensure_ascii=False))
print('Hoan tat.')
```


- [ ] **Step 2: Chạy `check` (chỉ đọc)**

Tạo thư mục nếu chưa có:
```bash
mkdir -p D:/tmp/orders-demo
```

Run:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
python -I D:/tmp/orders-demo/demo_depot_orders.py "$MAIN/.env" check
```

Expected:
- in ra `statusCounts` lệnh kho depot hiện tại;
- in ra số lệnh demo đã có, số hãng tàu, hãng tàu đầu tiên;
- in ra danh sách sẽ tạo (7 lệnh DEMO-DO-01..07);
- không ghi gì vào DB.

Nếu `login failed`: API main (`http://localhost:3002/api`) chưa chạy hoặc `$MAIN/.env` chưa có `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD`. Báo người dùng, **không** in nội dung `.env`.

Nếu `khong co hang tau trong master data`: báo người dùng để tạo dữ liệu hãng tàu trước (seed hoặc UI admin), không tự thêm.

- [ ] **Step 3: Hỏi người dùng**

Báo kết quả `check`: statusCounts hiện tại, hãng tàu dùng, danh sách 7 lệnh sẽ tạo. Hỏi: **"Tạo dữ liệu demo cho tab Lệnh kho depot?"** Dừng tới khi người dùng trả lời.

- [ ] **Step 4: Chạy `apply` (chỉ sau khi người dùng đồng ý)**

Run:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
python -I D:/tmp/orders-demo/demo_depot_orders.py "$MAIN/.env" apply
```

Expected:
- 7 lệnh được tạo lần lượt (DEMO-DO-01..07);
- 3 lệnh được activate (04, 05, 06); 1 lệnh được cancel (07); 3 lệnh giữ DRAFT (01, 02, 03);
- `statusCounts` sau: `DRAFT: 3, ACTIVE: 3, CANCELLED: 1` (COMPLETED: 0 vì không thể đặt qua API).

Nếu có dòng `STOPPED — …`: dừng ở bước đó. Báo nguyên văn dòng cho người dùng, không tự chèn dữ liệu.

- [ ] **Step 5: Xem giao diện trên main**

Mở web main cổng 5174. Tự đăng nhập bằng `D:/tmp/yardmap/login_inject_main.py`:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
python -I D:/tmp/yardmap/login_inject_main.py "$MAIN/.env" D:/tmp/orders-demo/login_out_depot.js
```

Đọc nội dung file `D:/tmp/orders-demo/login_out_depot.js`, đưa vào `javascript_tool` trong tab main-web, rồi xoá file.

Kiểm và chụp màn hình tab **Lệnh kho depot** (`http://localhost:5174/app/depot-orders`):

1. Tab mặc định "Đang thực hiện" hiện 3 lệnh (DEMO-DO-04, 05, 06).
2. Tab "Nháp" hiện 3 lệnh (DEMO-DO-01, 02, 03); DEMO-DO-03 có nhãn "Quá hạn" do hạn 3 phút.
3. Tab "Đã huỷ" hiện 1 lệnh (DEMO-DO-07).
4. Tab "Hoàn thành" trống (không có lệnh COMPLETED — đúng per spec §10.1).
5. Tab "Tất cả" hiện đủ 7 lệnh.
6. Cột "Loại" hiển thị nhãn tiếng Việt (vd "Sửa chữa", "Giám định/Kiểm tra", "Rút/Đóng hàng").
7. Nút thao tác dòng: DRAFT có "Kích hoạt" và "Huỷ"; ACTIVE có "Huỷ"; mọi dòng có "Xem".

**Không** bấm nút thực hiện thao tác (Kích hoạt, Huỷ, Tạo lệnh depot) trên giao diện nếu người dùng chưa yêu cầu.

- [ ] **Step 6: Checkpoint** — báo người dùng kết quả kèm ảnh chụp. Không commit.

---

## Sai khác so với spec (đã cân nhắc, giữ nguyên)

| Spec nói | Plan làm | Lý do |
|---|---|---|
| §6.4 Số lượng bắt buộc khi tạo lệnh | DTO `quantity` optional (default 0); form web validate `quantity >= 1` | DTO hiện tại đang hoạt động với default 0; thêm `@Min(1)` vào DTO có thể gây breaking change cho các client cũ. Việc validate chặt ở form web đủ bảo vệ trên giao diện |
| §6 `DepotOrdersView.tsx` hiện có (phase-1 output) | File bị viết lại hoàn toàn ở Task 9 | Phase-2 thay thế toàn bộ bằng DenseTable + useTableQuery; không có cách tái dùng khung cũ dùng `window.prompt`/`window.confirm` |
| §6.2 cột "Số tham chiếu" trỏ trực tiếp `referenceNumber` | Cột `code` hiện `referenceNumber` nếu có; fallback `id.slice(0,8).toUpperCase()` | API không trả `orderCode`; `DepotOrder` không có cột đó trong schema Prisma; spec §6.2 đồng thời nói "8 ký tự đầu ID" làm mã ngắn khi không có số tham chiếu |
| §6 không đề cập `orderType` filter là select | Cột `orderType` dùng `{ kind: 'select' }` với tất cả enum values | UX tốt hơn khi người dùng chọn từ danh sách cố định thay vì nhập tự do; đồng bộ với `shippingLineId` filter |
| §10.1 không có endpoint đặt COMPLETED | Tab "Hoàn thành" trống trong demo, không có placeholder | Đúng theo spec §10.1; note rõ trong Task 12 Step 4 |
| §6.4 `dueDate` không bắt buộc theo DTO | Form web cho phép để trống `dueDate`; nếu điền thì validate là thời điểm tương lai | DTO `dueDate` optional; spec §6.4 cũng nói optional. Validation tương lai chỉ áp trên form, không ở API |
| §6.5 — không có spec cho drawer Xem visits | `DepotOrderDetail` hiện tối đa 50 visit, hiển thị `container.containerNumber` + `state` | 50 là giới hạn hợp lý; spec không nói rõ nên chọn số nhỏ tránh over-fetch |
| §3.5 đặt `statusCounts` trong cùng `Promise.all` | `groupBy` gọi tách rời sau `Promise.all([findMany, count])` | Tránh lỗi TypeScript "Type instantiation is excessively deep" khi `groupBy` nằm trong tuple inference của `Promise.all` |
| §9.2 "nút Tạo chuyến xe ẩn khi lệnh quá hạn" (web test) | Không có test cho bullet này ở phase 2 | Lệnh kho depot không có thao tác "Tạo chuyến xe"; bullet §9.2 chỉ áp cho module có truck-visit action (vd. manifest phase 3). Không cần test ở phase này |
