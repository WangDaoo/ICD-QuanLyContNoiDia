# Lệnh đợt 1 (Lệnh di chuyển + Lệnh xuất hàng) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nâng cấp API danh sách Lệnh di chuyển và Lệnh xuất hàng (thêm bộ lọc cột, `sortBy` whitelist, `statusCounts`); bổ sung nhỏ cho khung bảng (row-tone, ConfirmDialog, hàm thuần `order-deadline`, `iso6346`); viết lại `MovementOrdersView` và `ReleaseOrdersView` trên khung bảng dày (DenseTable, useTableQuery); thêm form tạo trong drawer cho cả hai loại lệnh.

**Architecture:** API mở rộng tại chỗ hai endpoint `GET /movement-orders` và `GET /release-orders`: thêm tham số lọc, `sortBy` whitelist, trả `meta.statusCounts` qua `groupBy`. Web dùng lại khung bảng từ Cổng đợt 1 (`data-table/*`, `useTableQuery`); mỗi tab theo mẫu Chuyến xe: service → mapper → actions → table → Detail → CreateForm → View.

**Tech Stack:** NestJS + Prisma 7 (MySQL) + class-validator + Jest (ts-jest, diagnostics bật); React 19 + Vite + Tailwind v4; test web bằng `node:test` + `tsx` + `react-dom/server`.

**Spec:** `docs/superpowers/specs/2026-12-13-orders-module-contpark-design.md` (§1–§5, §8, §9).

---

## Quy ước chung (đọc trước khi làm bất kỳ task nào)

- **Thư mục làm việc:** worktree `D:\Project\Đồ Án 4 +Mobile\icd-management\.claude\worktrees\bypass-auth-login-bb9019` (gọi tắt `$WT`). Mọi lệnh dùng đường dẫn tuyệt đối hoặc `cd "$WT"` ở đầu lệnh — cwd của shell hay bị trôi.
- **Main checkout** `D:\Project\Đồ Án 4 +Mobile\icd-management` (gọi tắt `$MAIN`) chỉ được **đọc** cho tới Task 24. Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore` ở bất kỳ đâu, không tạo worktree, không `pnpm install`, không migration, không seed.
- **Không commit.** Bước cuối mỗi task là "Checkpoint (không commit)": ghi lại file thay đổi bằng `GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "$WT" status --short -- <files của task>`, không gì khác.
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
- **Index tạm:** `D:/tmp/orders-phase1.index` — dựng ở Task 0, chụp trạng thái WT trước khi bắt đầu (gồm cả file untracked của Cổng). Không chạy plan này song song với plan Cổng đợt 2/3 trong cùng WT.
- **Patch đích:** `docs/superpowers/patches/2026-12-13-orders-phase-1.patch` — xuất ở Task 24 sau khi người dùng đồng ý.
- Plan này áp **sau** khi patch Cổng đợt 1 đã được áp vào main. Nếu patch Cổng đợt 2/3 cũng chạm `row-tone.ts` hoặc `ConfirmDialog.tsx`, hãy gộp thủ công khi áp vào main (cả hai phía đều chỉ **thêm** vào, không xóa dòng hiện có).

---

## Bản đồ file

**API (`apps/api/src`)**

| File | Việc |
|---|---|
| `modules/movement-orders/dto/query-movement-orders.dto.ts` | Sửa — thêm 4 bộ lọc cột + `sortBy` whitelist |
| `modules/movement-orders/dto/query-movement-orders.dto.spec.ts` | Tạo — test DTO mới |
| `modules/movement-orders/utils/movement-order-list-query.util.ts` | Tạo — dựng `where`/`orderBy` |
| `modules/movement-orders/utils/movement-order-list-query.util.spec.ts` | Tạo — test util |
| `modules/movement-orders/movement-orders.service.ts` | Sửa `findAll` — dùng util + `statusCounts` |
| `modules/movement-orders/movement-order-list.spec.ts` | Tạo — test `findAll` |
| `modules/release-orders/dtos/query-release-orders.dto.ts` | Sửa (untracked) — thêm `containerNumber` + `sortBy` whitelist |
| `modules/release-orders/dtos/query-release-orders.dto.spec.ts` | Tạo — test DTO mới |
| `modules/release-orders/utils/release-order-list-query.util.ts` | Tạo — dựng `where`/`orderBy` |
| `modules/release-orders/utils/release-order-list-query.util.spec.ts` | Tạo — test util |
| `modules/release-orders/services/release-order.service.ts` | Sửa (untracked) `findMany` — dùng util + `statusCounts` |
| `modules/release-orders/services/release-order.service.spec.ts` | Sửa (untracked) — thêm mock `groupBy` + test mới |

**Web (`apps/web/src`)**

| File | Việc |
|---|---|
| `components/data-table/row-tone.ts` | Sửa — thêm 4 trạng thái (PENDING, AUTHORIZED, FULFILLED, SUBMITTED) |
| `components/data-table/row-tone.test.ts` | Sửa (untracked) — thêm test cho 4 trạng thái mới |
| `components/data-table/ConfirmDialog.tsx` | Sửa — thêm `type`, `validate`, export `confirmInputError` |
| `components/data-table/table-overlays.render.test.tsx` | Sửa (untracked) — thêm test cho `confirmInputError` và `type="datetime-local"` |
| `lib/order-deadline.ts` | Tạo — `isOverdue` + `futureDateTimeError` |
| `lib/order-deadline.test.ts` | Tạo — test thuần |
| `lib/iso6346.ts` | Tạo — chuyển `validateISO6346` từ ManifestsView |
| `lib/iso6346.test.ts` | Tạo — test thuần |
| `components/ManifestsView.tsx` | Sửa — xóa thân hàm `validateISO6346`, re-export từ `../lib/iso6346` |
| `services/mappers/movement-order-row.mapper.ts` | Tạo — ánh xạ response → `MovementOrderRow` phẳng |
| `services/mappers/movement-order-row.mapper.test.ts` | Tạo — test mapper |
| `services/api/movement-orders.service.ts` | Tạo — `fetchMovementOrderPage` |
| `components/movement-orders/movement-order-actions.ts` | Tạo — `movementOrderActions`, `MOVEMENT_ORDER_ACTIVE_STATUSES` |
| `components/movement-orders/movement-order-actions.test.ts` | Tạo — test thuần |
| `components/movement-orders/movement-orders-table.tsx` | Tạo — `TableConfig`, cột, hàm thuần |
| `components/movement-orders/movement-orders-table.test.tsx` | Tạo — test bảng |
| `components/movement-orders/MovementOrderDetail.tsx` | Tạo — drawer Xem |
| `components/movement-orders/MovementOrderDetail.render.test.tsx` | Tạo — render test |
| `components/movement-orders/MovementOrderCreateForm.tsx` | Tạo — form tạo |
| `components/movement-orders/MovementOrderCreateForm.render.test.tsx` | Tạo — render test |
| `components/MovementOrdersView.tsx` | Viết lại — ghép bảng, drawer, actions |
| `components/MovementOrdersView.render.test.tsx` | Tạo — render test |
| `services/mappers/release-order-row.mapper.ts` | Tạo — ánh xạ response → `ReleaseOrderRow` phẳng |
| `services/mappers/release-order-row.mapper.test.ts` | Tạo — test mapper |
| `services/api/release-orders.service.ts` | Sửa (untracked) — thêm `fetchReleaseOrderPage`, `fetchReleaseOrderRow`, mở rộng types |
| `components/release-orders/release-order-actions.ts` | Tạo — `releaseOrderActions`, `RELEASE_ORDER_ACTIVE_STATUSES` |
| `components/release-orders/release-order-actions.test.ts` | Tạo — test thuần |
| `components/release-orders/release-orders-table.tsx` | Tạo — `TableConfig`, cột |
| `components/release-orders/release-orders-table.test.tsx` | Tạo — test bảng |
| `components/release-orders/ReleaseOrderDetail.tsx` | Tạo — drawer Xem có bảng dòng hàng |
| `components/release-orders/ReleaseOrderDetail.render.test.tsx` | Tạo — render test |
| `components/release-orders/container-lines.ts` | Tạo — `parseContainerLines` |
| `components/release-orders/container-lines.test.ts` | Tạo — test thuần |
| `components/release-orders/release-order-form.ts` | Tạo — `validateReleaseOrderForm` |
| `components/release-orders/release-order-form.test.ts` | Tạo — test thuần |
| `components/release-orders/ReleaseOrderCreateForm.tsx` | Tạo — form tạo |
| `components/release-orders/ReleaseOrderCreateForm.render.test.tsx` | Tạo — render test |
| `components/ReleaseOrdersView.tsx` | Viết lại (untracked) |
| `components/ReleaseOrdersView.render.test.tsx` | Tạo — render test |

Không đổi: `App.tsx`, `AppContext.tsx`, `types.ts`, `navigation-modules.ts`, schema Prisma.

---

### Task 0: Mốc so sánh (baseline) trong index tạm

Mục đích: cuối đợt (Task 24) xuất được patch chỉ chứa thay đổi của đợt này để áp lên main. Không đụng index thật của worktree.

**Files:** không sửa file nào.

- [ ] **Step 1: Kiểm các file tracked sẽ sửa trong worktree giống hệt main**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$WT"
for f in \
  apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.ts \
  apps/api/src/modules/movement-orders/movement-orders.service.ts \
  apps/web/src/components/data-table/row-tone.ts \
  apps/web/src/components/data-table/ConfirmDialog.tsx \
  apps/web/src/components/ManifestsView.tsx \
  apps/web/src/components/MovementOrdersView.tsx; do
  diff -q --strip-trailing-cr "$WT/$f" "$MAIN/$f" && echo "SAME $f" || echo "DIFF $f"
done
```

Expected: tất cả `SAME`. Nếu có file nào `DIFF`: **dừng ngay**, báo người dùng — main chưa áp patch Cổng đợt 1, hoặc có thay đổi chưa đồng bộ giữa WT và main.

- [ ] **Step 2: Tạo index tạm làm mốc**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$WT"
export GIT_INDEX_FILE="D:/tmp/orders-phase1.index"
rm -f "$GIT_INDEX_FILE"
git read-tree HEAD
git add -A -- apps/api/src apps/api/prisma/seed apps/web/src
unset GIT_INDEX_FILE
```

Expected: lệnh chạy không có lỗi. File `D:/tmp/orders-phase1.index` tồn tại (kiểm bằng `ls -la D:/tmp/orders-phase1.index`). `rtk git status` của index thật không đổi.

- [ ] **Step 3: Đo mốc baseline**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
# Web test toàn bộ — ghi lại số pass/fail
cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx" 2>&1 | tail -8
```

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
# API test movement-orders — ghi lại kết quả
cd "$WT" && rtk pnpm --filter @icd/api test -- movement-orders 2>&1 | tail -5
```

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
# Typecheck cả hai package
cd "$WT" && pnpm --filter @icd/api typecheck 2>&1 | tail -5
cd "$WT" && pnpm --filter @icd/web typecheck 2>&1 | tail -5
```

Ghi lại số test web (`pass N fail 0`) và kết quả API test + typecheck làm mốc. Các task tiếp theo không được làm giảm số pass hoặc thêm lỗi typecheck mới.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/api/src apps/web/src
```

Expected: không có dòng nào (index vừa tạo khớp với trạng thái WT hiện tại).

---

### Task 1: DTO Lệnh di chuyển — bộ lọc cột + `sortBy` whitelist

**Files:**
- Modify: `apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.ts`
- Create (Test): `apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.spec.ts
import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryMovementOrdersDto } from './query-movement-orders.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryMovementOrdersDto, raw);
  return { dto, errors: validateSync(dto).map((e) => e.property) };
}

describe('QueryMovementOrdersDto', () => {
  it('nhận đủ 4 bộ lọc cột và sortBy hợp lệ', () => {
    const { dto, errors } = check({
      containerNumber: 'MSCU',
      manifestNo: 'MNF-01',
      hblNumber: 'HBL-01',
      consigneeName: 'Công ty A',
      sortBy: 'expiresAt',
      sortOrder: 'asc',
      page: '1',
      pageSize: '20',
    });
    expect(errors).toEqual([]);
    expect(dto.containerNumber).toBe('MSCU');
    expect(dto.sortBy).toBe('expiresAt');
  });

  it('từ chối sortBy ngoài whitelist', () => {
    expect(check({ sortBy: 'status' }).errors).toEqual(['sortBy']);
  });

  it('từ chối bộ lọc containerNumber dài hơn 50 ký tự', () => {
    expect(check({ containerNumber: 'X'.repeat(51) }).errors).toEqual(['containerNumber']);
  });

  it('giữ search và containerVisitId hợp lệ như cũ', () => {
    const { errors, dto } = check({
      search: 'test',
      containerVisitId: '00000000-0000-4000-8000-000000000001',
    });
    expect(errors).toEqual([]);
    expect(dto.search).toBe('test');
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-movement-orders.dto`

Expected FAIL — test 2 nhận `[]` thay vì `['sortBy']` (PaginationQueryDto chỉ có `@IsString() @MaxLength(64)` cho `sortBy`, không có `@IsIn`, nên `sortBy: 'status'` vẫn hợp lệ); test 3 nhận `[]` thay vì `['containerNumber']` (trường chưa tồn tại trong DTO nên không có validator nào kiểm tra).

- [ ] **Step 3: Cài đặt — thay toàn bộ file DTO**

```ts
// apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.ts
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { MovementOrderStatus } from '../../../generated/prisma/client';

export const MOVEMENT_ORDER_SORT_FIELDS = ['createdAt', 'expiresAt', 'authorizedAt'] as const;
export type MovementOrderSortField = (typeof MOVEMENT_ORDER_SORT_FIELDS)[number];
export const MOVEMENT_ORDER_FILTER_MAX_LENGTH = 50;

export class QueryMovementOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(MovementOrderStatus)
  status?: MovementOrderStatus;

  @IsOptional()
  @IsUUID('4')
  containerVisitId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  containerNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  manifestNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  hblNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  consigneeName?: string;

  @IsOptional()
  @IsIn([...MOVEMENT_ORDER_SORT_FIELDS])
  override sortBy?: MovementOrderSortField = undefined;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-movement-orders.dto`

Expected PASS, 4 tests.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.ts \
  apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.spec.ts
```

Expected: thấy `query-movement-orders.dto.ts` (sửa, so với index) và `query-movement-orders.dto.spec.ts` (mới, chưa có trong index).

---

### Task 2: `where`/`orderBy` cho danh sách Lệnh di chuyển

**Files:**
- Create: `apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.ts`
- Create (Test): `apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.spec.ts
import 'reflect-metadata';

import { MovementOrderStatus, Prisma } from '../../../generated/prisma/client';
import { QueryMovementOrdersDto } from '../dto/query-movement-orders.dto';
import {
  buildMovementOrderListOrderBy,
  buildMovementOrderListWhere,
} from './movement-order-list-query.util';

const query = (values: Partial<QueryMovementOrdersDto>) =>
  Object.assign(new QueryMovementOrdersDto(), values);

describe('buildMovementOrderListWhere', () => {
  it('phạm vi theo icdId khi không có bộ lọc', () => {
    expect(buildMovementOrderListWhere('icd-1', query({}))).toEqual({
      containerVisit: { icdId: 'icd-1' },
    });
  });

  it('thêm status và containerVisitId ở cấp cao nhất', () => {
    expect(
      buildMovementOrderListWhere(
        'icd-1',
        query({ status: MovementOrderStatus.DRAFT, containerVisitId: 'cv-1' }),
      ),
    ).toEqual({
      containerVisit: { icdId: 'icd-1' },
      status: 'DRAFT',
      containerVisitId: 'cv-1',
    });
  });

  it('bỏ status khi includeStatus: false', () => {
    expect(
      buildMovementOrderListWhere(
        'icd-1',
        query({ status: MovementOrderStatus.DRAFT }),
        { includeStatus: false },
      ),
    ).toEqual({ containerVisit: { icdId: 'icd-1' } });
  });

  it('đưa search vào AND dưới dạng OR 3 nhánh, không đặt OR ở gốc', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ search: 'MSCU' }));
    expect(where.AND).toEqual([
      {
        OR: [
          { containerVisit: { container: { containerNumber: { contains: 'MSCU' } } } },
          { containerVisit: { houseBl: { hblNumber: { contains: 'MSCU' } } } },
          {
            containerVisit: {
              houseBl: { masterBl: { manifest: { manifestNo: { contains: 'MSCU' } } } },
            },
          },
        ],
      },
    ]);
    expect(where).not.toHaveProperty('OR');
  });

  it('containerNumber tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ containerNumber: 'MSCU1234' }));
    expect(where.AND).toEqual([
      { containerVisit: { container: { containerNumber: { contains: 'MSCU1234' } } } },
    ]);
  });

  it('manifestNo tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ manifestNo: 'MNF-01' }));
    expect(where.AND).toEqual([
      {
        containerVisit: {
          houseBl: { masterBl: { manifest: { manifestNo: { contains: 'MNF-01' } } } },
        },
      },
    ]);
  });

  it('hblNumber tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ hblNumber: 'HBL-01' }));
    expect(where.AND).toEqual([
      { containerVisit: { houseBl: { hblNumber: { contains: 'HBL-01' } } } },
    ]);
  });

  it('consigneeName tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ consigneeName: 'Công ty A' }));
    expect(where.AND).toEqual([
      { containerVisit: { houseBl: { consignee: { name: { contains: 'Công ty A' } } } } },
    ]);
  });

  it('search + containerNumber cùng lúc → AND có 2 phần tử; OR nằm trong AND', () => {
    const where = buildMovementOrderListWhere(
      'icd-1',
      query({ search: 'MSCU', containerNumber: 'MSCU12' }),
    );
    const and = where.AND as Prisma.MovementOrderWhereInput[];
    expect(and).toHaveLength(2);
    expect(and[0]).toHaveProperty('OR');
    expect(and[1]).toEqual({
      containerVisit: { container: { containerNumber: { contains: 'MSCU12' } } },
    });
  });

  it('chuỗi toàn khoảng trắng bị bỏ', () => {
    expect(
      buildMovementOrderListWhere('icd-1', query({ search: '   ', containerNumber: '  ' })),
    ).toEqual({ containerVisit: { icdId: 'icd-1' } });
  });
});

describe('buildMovementOrderListOrderBy', () => {
  it('mặc định createdAt desc + id tiebreaker', () => {
    expect(buildMovementOrderListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('dùng sortBy + sortOrder được truyền', () => {
    expect(
      buildMovementOrderListOrderBy(query({ sortBy: 'expiresAt', sortOrder: 'asc' })),
    ).toEqual([{ expiresAt: 'asc' }, { id: 'asc' }]);
  });

  it('authorizedAt mặc định desc', () => {
    expect(buildMovementOrderListOrderBy(query({ sortBy: 'authorizedAt' }))).toEqual([
      { authorizedAt: 'desc' },
      { id: 'desc' },
    ]);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- movement-order-list-query.util`

Expected FAIL — `Cannot find module './movement-order-list-query.util'` hoặc tương đương.

- [ ] **Step 3: Cài đặt**

```ts
// apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.ts
import type { Prisma } from '../../../generated/prisma/client';
import type {
  MovementOrderSortField,
  QueryMovementOrdersDto,
} from '../dto/query-movement-orders.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildMovementOrderListWhere(
  icdId: string,
  query: QueryMovementOrdersDto,
  options: { includeStatus?: boolean } = {},
): Prisma.MovementOrderWhereInput {
  const where: Prisma.MovementOrderWhereInput = { containerVisit: { icdId } };
  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.containerVisitId) where.containerVisitId = query.containerVisitId;

  const and: Prisma.MovementOrderWhereInput[] = [];

  const search = text(query.search);
  if (search) {
    and.push({
      OR: [
        { containerVisit: { container: { containerNumber: { contains: search } } } },
        { containerVisit: { houseBl: { hblNumber: { contains: search } } } },
        {
          containerVisit: {
            houseBl: { masterBl: { manifest: { manifestNo: { contains: search } } } },
          },
        },
      ],
    });
  }

  const containerNumber = text(query.containerNumber);
  if (containerNumber) {
    and.push({
      containerVisit: { container: { containerNumber: { contains: containerNumber } } },
    });
  }

  const manifestNo = text(query.manifestNo);
  if (manifestNo) {
    and.push({
      containerVisit: {
        houseBl: { masterBl: { manifest: { manifestNo: { contains: manifestNo } } } },
      },
    });
  }

  const hblNumber = text(query.hblNumber);
  if (hblNumber) {
    and.push({ containerVisit: { houseBl: { hblNumber: { contains: hblNumber } } } });
  }

  const consigneeName = text(query.consigneeName);
  if (consigneeName) {
    and.push({
      containerVisit: { houseBl: { consignee: { name: { contains: consigneeName } } } },
    });
  }

  if (and.length > 0) where.AND = and;
  return where;
}

const ORDER_BY: Record<
  MovementOrderSortField,
  (order: SortOrder) => Prisma.MovementOrderOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  expiresAt: (order) => ({ expiresAt: order }),
  authorizedAt: (order) => ({ authorizedAt: order }),
};

export function buildMovementOrderListOrderBy(
  query: QueryMovementOrdersDto,
): Prisma.MovementOrderOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- movement-order-list-query.util`

Expected PASS, 13 tests.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.ts \
  apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.spec.ts
```

Expected: cả hai file xuất hiện dưới dạng mới (chưa có trong index).

---

### Task 3: `MovementOrdersService.findAll` dùng util + `statusCounts`

**Files:**
- Modify: `apps/api/src/modules/movement-orders/movement-orders.service.ts`
- Create (Test): `apps/api/src/modules/movement-orders/movement-order-list.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/movement-orders/movement-order-list.spec.ts
import 'reflect-metadata';

import { MovementOrderStatus } from '../../generated/prisma/client';
import { MOVEMENT_ORDER_LIST_INCLUDE } from './constants/movement-order-includes.constants';
import { QueryMovementOrdersDto } from './dto/query-movement-orders.dto';
import { MovementOrderStatePolicy } from './policies/movement-order-state.policy';
import { MovementOrdersService } from './movement-orders.service';

function setup() {
  const movementOrder = {
    count: jest.fn(async () => 2),
    findMany: jest.fn(async () => []),
    groupBy: jest.fn(async () => [{ status: 'DRAFT', _count: { _all: 2 } }]),
  };
  const service = Reflect.construct(MovementOrdersService, [
    { movementOrder },
    new MovementOrderStatePolicy(),
    {},
    {},
  ]) as MovementOrdersService;
  return { service, movementOrder };
}

const query = (values: Partial<QueryMovementOrdersDto>) =>
  Object.assign(new QueryMovementOrdersDto(), values);

describe('MovementOrdersService.findAll', () => {
  it('meta có statusCounts đủ 4 trạng thái + ALL; trạng thái không có bản ghi = 0', async () => {
    const { service } = setup();
    const result = await service.findAll('icd-1', query({}));
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 2,
      totalPages: 1,
      statusCounts: {
        ALL: 2,
        DRAFT: 2,
        AUTHORIZED: 0,
        EXPIRED: 0,
        CANCELLED: 0,
      },
    });
  });

  it('count nhận where có status; groupBy nhận where không có status', async () => {
    const { service, movementOrder } = setup();
    await service.findAll('icd-1', query({ status: MovementOrderStatus.DRAFT }));
    expect(movementOrder.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: 'DRAFT',
        containerVisit: { icdId: 'icd-1' },
      }),
    });
    expect(movementOrder.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { containerVisit: { icdId: 'icd-1' } },
      _count: { _all: true },
    });
  });

  it('findMany nhận orderBy mảng, skip, take, include đúng', async () => {
    const { service, movementOrder } = setup();
    await service.findAll('icd-1', query({ sortBy: 'authorizedAt', sortOrder: 'asc' }));
    expect(movementOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ authorizedAt: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
        include: MOVEMENT_ORDER_LIST_INCLUDE,
      }),
    );
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- movement-order-list.spec`

Expected FAIL — test 1: `meta` thiếu `statusCounts` (nhận `{ page, pageSize, total, totalPages }` không có trường này); test 2: `movementOrder.groupBy` không được gọi; test 3: `findMany` nhận `orderBy: { createdAt: 'desc' }` (plain object) thay vì mảng.

- [ ] **Step 3: Cài đặt — sửa `movement-orders.service.ts`**

Thêm hai dòng import ở cuối khối import hiện có (đặt sau `import { MovementOrderStatePolicy } from './policies/movement-order-state.policy';`):

```ts
import { buildMovementOrderListOrderBy, buildMovementOrderListWhere } from './utils/movement-order-list-query.util';
import { toStatusCounts } from '../../common/utils/status-counts.util';
```

Thay **toàn bộ** method `findAll` (từ dòng `async findAll(icdId: string, query: QueryMovementOrdersDto) {` tới dấu `}` đóng ngay trước `async findById(`) bằng:

```ts
  async findAll(icdId: string, query: QueryMovementOrdersDto) {
    const page = query.page || 1;
    const pageSize = query.pageSize;
    const skip = (page - 1) * pageSize;
    const where = buildMovementOrderListWhere(icdId, query);
    const countWhere = buildMovementOrderListWhere(icdId, query, { includeStatus: false });

    const [total, items, groups] = await Promise.all([
      this.prisma.movementOrder.count({ where }),
      this.prisma.movementOrder.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: buildMovementOrderListOrderBy(query),
        include: MOVEMENT_ORDER_LIST_INCLUDE,
      }),
      this.prisma.movementOrder.groupBy({ by: ['status'], where: countWhere, _count: { _all: true } }),
    ]);

    return {
      data: items,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(MovementOrderStatus), groups),
      },
    };
  }
```

> **Dự phòng lỗi TS "excessively deep":** Nếu `pnpm --filter @icd/api typecheck` báo "Type instantiation is excessively deep and possibly infinite" tại dòng `Promise.all([..., this.prisma.movementOrder.groupBy(...)])`, tách `groupBy` thành `await` riêng:
>
> ```ts
>     const [total, items] = await Promise.all([
>       this.prisma.movementOrder.count({ where }),
>       this.prisma.movementOrder.findMany({
>         where,
>         skip,
>         take: pageSize,
>         orderBy: buildMovementOrderListOrderBy(query),
>         include: MOVEMENT_ORDER_LIST_INCLUDE,
>       }),
>     ]);
>     const groups = await this.prisma.movementOrder.groupBy({
>       by: ['status'],
>       where: countWhere,
>       _count: { _all: true },
>     });
> ```
>
> Giữ nguyên phần `return` và tham số `groupBy` — chỉ tách ra khỏi `Promise.all`.

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- movement-order-list.spec`

Expected PASS, 3 tests.

Run: `cd "$WT" && pnpm --filter @icd/api typecheck`

Expected: không có lỗi mới (chỉ TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`, nếu còn).

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/movement-orders/movement-orders.service.ts \
  apps/api/src/modules/movement-orders/movement-order-list.spec.ts
```

Expected: `movement-orders.service.ts` xuất hiện dưới dạng đã sửa (so với index), `movement-order-list.spec.ts` xuất hiện dưới dạng mới.

### Task 4: DTO Lệnh xuất hàng — `containerNumber` + `sortBy` whitelist

**Files:**
- Modify: `apps/api/src/modules/release-orders/dtos/query-release-orders.dto.ts`
- Create: `apps/api/src/modules/release-orders/dtos/query-release-orders.dto.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/release-orders/dtos/query-release-orders.dto.spec.ts
import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryReleaseOrdersDto } from './query-release-orders.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryReleaseOrdersDto, raw);
  return { dto, errors: validateSync(dto).map((error) => error.property) };
}

describe('QueryReleaseOrdersDto', () => {
  it('accepts containerNumber filter and a whitelisted sortBy', () => {
    const { dto, errors } = check({
      containerNumber: 'MSCU1234565',
      sortBy: 'validUntil',
      sortOrder: 'asc',
      page: '1',
      pageSize: '20',
    });
    expect(errors).toEqual([]);
    expect(dto.containerNumber).toBe('MSCU1234565');
    expect(dto.sortBy).toBe('validUntil');
  });

  it('rejects sortBy outside the whitelist', () => {
    expect(check({ sortBy: 'status' }).errors).toEqual(['sortBy']);
  });

  it('rejects containerNumber longer than 50 characters', () => {
    expect(check({ containerNumber: 'X'.repeat(51) }).errors).toEqual(['containerNumber']);
  });

  it('rejects consigneeId that is not a UUID', () => {
    expect(check({ consigneeId: 'not-a-uuid' }).errors).toEqual(['consigneeId']);
  });

  it('accepts referenceNumber up to 50 characters', () => {
    const { errors } = check({ referenceNumber: 'R'.repeat(50) });
    expect(errors).toEqual([]);
  });

  it('rejects referenceNumber longer than 50 characters', () => {
    expect(check({ referenceNumber: 'R'.repeat(51) }).errors).toEqual(['referenceNumber']);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-release-orders.dto`

Expected FAIL — cả suite không chạy được: ts-jest bật diagnostics nên spec báo lỗi biên dịch `TS2339: Property 'containerNumber' does not exist on type 'QueryReleaseOrdersDto'` (`Tests: 0 total`). Đây là fail đúng mong đợi; sau Step 3 cả 6 test phải PASS.

- [ ] **Step 3: Viết lại toàn bộ file DTO**

```ts
// apps/api/src/modules/release-orders/dtos/query-release-orders.dto.ts
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ReleaseOrderStatus } from '../../../generated/prisma/client';

export const RELEASE_ORDER_SORT_FIELDS = [
  'createdAt',
  'validUntil',
  'authorizedAt',
  'referenceNumber',
] as const;
export type ReleaseOrderSortField = (typeof RELEASE_ORDER_SORT_FIELDS)[number];
export const RELEASE_ORDER_FILTER_MAX_LENGTH = 50;

export class QueryReleaseOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ReleaseOrderStatus)
  status?: ReleaseOrderStatus;

  @IsOptional()
  @IsUUID()
  consigneeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(RELEASE_ORDER_FILTER_MAX_LENGTH)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(RELEASE_ORDER_FILTER_MAX_LENGTH)
  containerNumber?: string;

  @IsOptional()
  @IsIn([...RELEASE_ORDER_SORT_FIELDS])
  override sortBy?: ReleaseOrderSortField = undefined;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-release-orders.dto`

Expected PASS — 6 tests.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/release-orders/dtos/query-release-orders.dto.ts \
  apps/api/src/modules/release-orders/dtos/query-release-orders.dto.spec.ts
```

---

### Task 5: `where`/`orderBy` cho danh sách Lệnh xuất hàng

**Files:**
- Create: `apps/api/src/modules/release-orders/utils/release-order-list-query.util.ts`
- Create: `apps/api/src/modules/release-orders/utils/release-order-list-query.util.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/release-orders/utils/release-order-list-query.util.spec.ts
import 'reflect-metadata';

import { ReleaseOrderStatus } from '../../../generated/prisma/client';
import { QueryReleaseOrdersDto } from '../dtos/query-release-orders.dto';
import {
  buildReleaseOrderListOrderBy,
  buildReleaseOrderListWhere,
} from './release-order-list-query.util';

const query = (values: Partial<QueryReleaseOrdersDto>) =>
  Object.assign(new QueryReleaseOrdersDto(), values);

describe('buildReleaseOrderListWhere', () => {
  it('scopes only by site when no filter is given', () => {
    expect(buildReleaseOrderListWhere('site-1', undefined, query({}))).toEqual({ siteId: 'site-1' });
  });

  it('includes status when includeStatus is not false', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ status: ReleaseOrderStatus.PENDING })),
    ).toEqual({ siteId: 'site-1', status: 'PENDING' });
  });

  it('drops status when includeStatus is false', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ status: ReleaseOrderStatus.PENDING }), {
        includeStatus: false,
      }),
    ).toEqual({ siteId: 'site-1' });
  });

  it('includes consigneeId when passed as argument', () => {
    expect(buildReleaseOrderListWhere('site-1', 'cons-001', query({}))).toEqual({
      siteId: 'site-1',
      consigneeId: 'cons-001',
    });
  });

  it('trims referenceNumber and skips blank', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ referenceNumber: ' REF-01 ' })),
    ).toEqual({ siteId: 'site-1', referenceNumber: { contains: 'REF-01' } });

    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ referenceNumber: '   ' })),
    ).toEqual({ siteId: 'site-1' });
  });

  it('containerNumber creates items.some with both branches', () => {
    const where = buildReleaseOrderListWhere('site-1', undefined, query({ containerNumber: ' MSCU12 ' }));
    expect(where).toEqual({
      siteId: 'site-1',
      AND: [
        {
          items: {
            some: {
              OR: [
                { containerNumber: { contains: 'MSCU12' } },
                {
                  containerVisit: {
                    container: { containerNumber: { contains: 'MSCU12' } },
                  },
                },
              ],
            },
          },
        },
      ],
    });
  });

  it('blank containerNumber after trim is skipped', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ containerNumber: '   ' })),
    ).toEqual({ siteId: 'site-1' });
  });
});

describe('buildReleaseOrderListOrderBy', () => {
  it('defaults to createdAt desc with id tiebreaker', () => {
    expect(buildReleaseOrderListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('uses whitelisted column and direction', () => {
    expect(
      buildReleaseOrderListOrderBy(query({ sortBy: 'referenceNumber', sortOrder: 'asc' })),
    ).toEqual([{ referenceNumber: 'asc' }, { id: 'asc' }]);
  });

  it('uses validUntil with default desc direction', () => {
    expect(buildReleaseOrderListOrderBy(query({ sortBy: 'validUntil' }))).toEqual([
      { validUntil: 'desc' },
      { id: 'desc' },
    ]);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- release-order-list-query.util`

Expected FAIL — `Cannot find module './release-order-list-query.util' from 'apps/api/src/modules/release-orders/utils/release-order-list-query.util.spec.ts'`

- [ ] **Step 3: Tạo file util**

```ts
// apps/api/src/modules/release-orders/utils/release-order-list-query.util.ts
import type { Prisma } from '../../../generated/prisma/client';
import type {
  QueryReleaseOrdersDto,
  ReleaseOrderSortField,
} from '../dtos/query-release-orders.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildReleaseOrderListWhere(
  siteId: string,
  consigneeId: string | undefined,
  query: QueryReleaseOrdersDto,
  options: { includeStatus?: boolean } = {},
): Prisma.ReleaseOrderWhereInput {
  const where: Prisma.ReleaseOrderWhereInput = { siteId };

  if (options.includeStatus !== false && query.status) {
    where.status = query.status;
  }

  if (consigneeId) {
    where.consigneeId = consigneeId;
  }

  const refNum = text(query.referenceNumber);
  if (refNum) {
    where.referenceNumber = { contains: refNum };
  }

  const and: Prisma.ReleaseOrderWhereInput[] = [];

  const containerNumber = text(query.containerNumber);
  if (containerNumber) {
    and.push({
      items: {
        some: {
          OR: [
            { containerNumber: { contains: containerNumber } },
            {
              containerVisit: {
                container: { containerNumber: { contains: containerNumber } },
              },
            },
          ],
        },
      },
    });
  }

  if (and.length > 0) {
    where.AND = and;
  }

  return where;
}

const ORDER_BY: Record<
  ReleaseOrderSortField,
  (order: SortOrder) => Prisma.ReleaseOrderOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  validUntil: (order) => ({ validUntil: order }),
  authorizedAt: (order) => ({ authorizedAt: order }),
  referenceNumber: (order) => ({ referenceNumber: order }),
};

export function buildReleaseOrderListOrderBy(
  query: QueryReleaseOrdersDto,
): Prisma.ReleaseOrderOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- release-order-list-query.util`

Expected PASS — 10 tests.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/release-orders/utils/release-order-list-query.util.ts \
  apps/api/src/modules/release-orders/utils/release-order-list-query.util.spec.ts
```

---

### Task 6: `ReleaseOrderService.findMany` dùng util + `statusCounts`; sửa `release-order.service.spec.ts`

**Files:**
- Modify: `apps/api/src/modules/release-orders/services/release-order.service.ts`
- Modify: `apps/api/src/modules/release-orders/services/release-order.service.spec.ts`

- [ ] **Step 1: Thêm `groupBy` vào `MockPrisma` và `makePrisma` trong spec**

Xác định đoạn cần thay trong `release-order.service.spec.ts`:

**Old** (dòng 19–51):
```ts
interface MockPrisma {
  releaseOrder: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock; create: jest.Mock; update: jest.Mock };
  releaseOrderItem: { findFirst: jest.Mock; update: jest.Mock; count: jest.Mock };
  consignee: { findFirst: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
  [key: string]: unknown;
}

function makePrisma(overrides: Record<string, unknown> = {}): MockPrisma {
  const p: MockPrisma = {
    releaseOrder: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    releaseOrderItem: {
      findFirst: jest.fn(),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    consignee: {
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
  p.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(p));
  return p;
}
```

**New**:
```ts
interface MockPrisma {
  releaseOrder: {
    findFirst: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    groupBy: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  releaseOrderItem: { findFirst: jest.Mock; update: jest.Mock; count: jest.Mock };
  consignee: { findFirst: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
  [key: string]: unknown;
}

function makePrisma(overrides: Record<string, unknown> = {}): MockPrisma {
  const p: MockPrisma = {
    releaseOrder: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      groupBy: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    releaseOrderItem: {
      findFirst: jest.fn(),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    consignee: {
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
  p.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(p));
  return p;
}
```

- [ ] **Step 2: Viết test fail — thêm các test mới vào cuối describe `'CONSIGNEE/AGENT scoping...'` và `describe 'findMany'` mới**

Thêm đoạn sau (trước dòng `});` cuối cùng đóng `describe('ReleaseOrderService', ...)` — tức là sau dòng 334 trong file gốc):

```ts
  describe('findMany — statusCounts', () => {
    it('meta.statusCounts has ALL and all 4 statuses', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([
        { status: 'PENDING', _count: { _all: 3 } },
        { status: 'AUTHORIZED', _count: { _all: 1 } },
      ]);
      prisma.releaseOrder.count.mockResolvedValue(4);
      const result = await service.findMany(
        { page: 1, pageSize: 20 } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(result.meta.statusCounts).toEqual({
        ALL: 4,
        PENDING: 3,
        AUTHORIZED: 1,
        FULFILLED: 0,
        CANCELLED: 0,
      });
    });

    it('groupBy where does not include status even when query has status', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, status: 'PENDING' } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(prisma.releaseOrder.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['status'],
          where: expect.not.objectContaining({ status: expect.anything() }),
          _count: { _all: true },
        }),
      );
    });

    it('portal actor: consigneeId is applied to both findMany and groupBy', async () => {
      const portalActor = {
        id: USER_ID,
        icdId: SITE_ID,
        roleCodes: ['CONSIGNEE'],
        consigneeId: 'cons-portal',
      } as unknown as AuthenticatedUser;
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, consigneeId: 'other-cons' } as Parameters<typeof service.findMany>[0],
        portalActor,
      );
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ consigneeId: 'cons-portal' }),
        }),
      );
      expect(prisma.releaseOrder.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ consigneeId: 'cons-portal' }),
        }),
      );
    });

    it('containerNumber filter creates items.some branch', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, containerNumber: 'MSCU123' } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              {
                items: {
                  some: {
                    OR: [
                      { containerNumber: { contains: 'MSCU123' } },
                      {
                        containerVisit: {
                          container: { containerNumber: { contains: 'MSCU123' } },
                        },
                      },
                    ],
                  },
                },
              },
            ]),
          }),
        }),
      );
    });

    it('sortBy validUntil produces correct orderBy', async () => {
      prisma.releaseOrder.groupBy.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany(
        { page: 1, pageSize: 20, sortBy: 'validUntil', sortOrder: 'desc' } as Parameters<typeof service.findMany>[0],
        mockActor,
      );
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ validUntil: 'desc' }, { id: 'desc' }],
        }),
      );
    });
  });
```

Ngoài ra, cập nhật test cũ ở dòng 307 để nó không thất bại vì `groupBy` được gọi (test không cần assert gì thêm, chỉ cần `groupBy` mock đã có trong `makePrisma`):

**Old** (dòng 307–316, trong describe `'CONSIGNEE/AGENT scoping...'`):
```ts
    it('findMany forces consigneeId filter for CONSIGNEE role', async () => {
      prisma.releaseOrder.findMany.mockResolvedValue([]);
      prisma.releaseOrder.count.mockResolvedValue(0);
      await service.findMany({ page: 1, pageSize: 20 }, consigneeActor);
      expect(prisma.releaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ consigneeId: 'cons-001' }),
        }),
      );
    });
```

**New** (giữ nguyên — không cần sửa thêm vì `groupBy` đã được mock mặc định `jest.fn().mockResolvedValue([])` trong `makePrisma`).

- [ ] **Step 3: Chạy spec cũ, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- release-order.service`

Expected FAIL — cả suite không chạy được, kể cả các test cũ: ts-jest bật diagnostics nên spec báo lỗi biên dịch `TS2339: Property 'statusCounts' does not exist on type 'PaginationMeta'` (`Tests: 0 total`). Đây là fail đúng mong đợi; sau Step 4 toàn bộ 21 test (16 cũ + 5 mới) phải PASS.

- [ ] **Step 4: Viết lại `findMany` trong service**

**Old** (dòng 53–81 trong `release-order.service.ts`):
```ts
  async findMany(query: QueryReleaseOrdersDto, actor: AuthenticatedUser) {
    const { page, pageSize, status, referenceNumber } = query;
    const skip = (page - 1) * pageSize;

    // CONSIGNEE/AGENT can only view their own consignee's orders
    const effectiveConsigneeId = this.isPortalRole(actor)
      ? (actor.consigneeId ?? undefined)
      : (query.consigneeId ?? undefined);

    const where: Prisma.ReleaseOrderWhereInput = {
      siteId: actor.icdId,
      ...(status ? { status } : {}),
      ...(effectiveConsigneeId ? { consigneeId: effectiveConsigneeId } : {}),
      ...(referenceNumber ? { referenceNumber: { contains: referenceNumber } } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.releaseOrder.findMany({
        where,
        include: RELEASE_ORDER_INCLUDE,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.releaseOrder.count({ where }),
    ]);

    return { data, meta: getPaginationMeta(page, pageSize, total) };
  }
```

**New**:
```ts
  async findMany(query: QueryReleaseOrdersDto, actor: AuthenticatedUser) {
    const { page, pageSize } = query;
    const skip = (page - 1) * pageSize;

    // CONSIGNEE/AGENT can only view their own consignee's orders
    const effectiveConsigneeId = this.isPortalRole(actor)
      ? (actor.consigneeId ?? undefined)
      : (query.consigneeId ?? undefined);

    const where = buildReleaseOrderListWhere(actor.icdId, effectiveConsigneeId, query);
    const countWhere = buildReleaseOrderListWhere(actor.icdId, effectiveConsigneeId, query, {
      includeStatus: false,
    });

    const [data, total, groups] = await Promise.all([
      this.prisma.releaseOrder.findMany({
        where,
        include: RELEASE_ORDER_INCLUDE,
        skip,
        take: pageSize,
        orderBy: buildReleaseOrderListOrderBy(query),
      }),
      this.prisma.releaseOrder.count({ where }),
      this.prisma.releaseOrder.groupBy({
        by: ['status'],
        where: countWhere,
        _count: { _all: true },
      }),
    ]);

    return {
      data,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(ReleaseOrderStatus), groups),
      },
    };
  }
```

Đồng thời cập nhật phần `import` ở đầu file để thêm các import mới:

**Old** (dòng 1–17):
```ts
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GatePassStatus,
  Prisma,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CreateReleaseOrderDto } from '../dtos/create-release-order.dto';
import { QueryReleaseOrdersDto } from '../dtos/query-release-orders.dto';
```

**New**:
```ts
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GatePassStatus,
  Prisma,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { toStatusCounts } from '../../../common/utils/status-counts.util';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CreateReleaseOrderDto } from '../dtos/create-release-order.dto';
import { QueryReleaseOrdersDto } from '../dtos/query-release-orders.dto';
import {
  buildReleaseOrderListOrderBy,
  buildReleaseOrderListWhere,
} from '../utils/release-order-list-query.util';
```

> **Ghi chú rủi ro TS "excessively deep":** Nếu TypeScript báo lỗi `Type instantiation is excessively deep and possibly infinite` tại dòng `Promise.all([..., this.prisma.releaseOrder.groupBy(...)])`, tách `groupBy` ra khỏi `Promise.all` và `await` riêng:
>
> ```ts
> const [data, total] = await Promise.all([
>   this.prisma.releaseOrder.findMany({ ... }),
>   this.prisma.releaseOrder.count({ where }),
> ]);
> const groups = await this.prisma.releaseOrder.groupBy({
>   by: ['status'],
>   where: countWhere,
>   _count: { _all: true },
> });
> ```
> Tham khảo: giống cách xử lý được ghi trong contract mục 3 (Task 3).

- [ ] **Step 5: Chạy spec, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- release-order.service`

Expected PASS — toàn bộ test trong file (các test cũ + 5 test mới trong `describe('findMany — statusCounts')`).

Tổng số test trong file tăng từ 16 lên 21.

- [ ] **Step 6: Chạy thêm các spec liên quan để chắc không vỡ**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- release-order`

Expected PASS — tất cả các spec khớp pattern `release-order` (bao gồm `release-order.service.spec.ts` và `release-order-list-query.util.spec.ts`).

- [ ] **Step 7: Typecheck**

Run: `cd "$WT" && pnpm --filter @icd/api typecheck`

Expected: không có lỗi mới (lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts` nếu có được bỏ qua).

- [ ] **Step 8: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/release-orders/services/release-order.service.ts \
  apps/api/src/modules/release-orders/services/release-order.service.spec.ts \
  apps/api/src/modules/release-orders/utils/release-order-list-query.util.ts \
  apps/api/src/modules/release-orders/utils/release-order-list-query.util.spec.ts \
  apps/api/src/modules/release-orders/dtos/query-release-orders.dto.ts \
  apps/api/src/modules/release-orders/dtos/query-release-orders.dto.spec.ts
```

---

### Task 7: `row-tone.ts` — thêm PENDING / AUTHORIZED / FULFILLED / SUBMITTED

**Files:**
- Modify: `apps/web/src/components/data-table/row-tone.ts`
- Modify (thêm test): `apps/web/src/components/data-table/row-tone.test.ts`

---

- [ ] **Step 1: Thêm test fail vào `row-tone.test.ts`**

Thêm đoạn sau vào **cuối** file `apps/web/src/components/data-table/row-tone.test.ts` (giữ nguyên 2 test đang có):

```ts
test('order status tones for PENDING, AUTHORIZED, FULFILLED, SUBMITTED', () => {
  assert.equal(rowToneFor('PENDING'), 'waiting');
  assert.equal(rowToneFor('AUTHORIZED'), 'active');
  assert.equal(rowToneFor('FULFILLED'), 'done');
  assert.equal(rowToneFor('SUBMITTED'), 'done');
  // Các trạng thái cũ không được đổi
  assert.equal(rowToneFor('DRAFT'), 'neutral');
  assert.equal(rowToneFor('CANCELLED'), 'muted');
});
```

- [ ] **Step 2: Chạy test — Expected FAIL**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/data-table/row-tone.test.ts
```

Expected FAIL (2 tests cũ PASS, 1 test mới FAIL):
```
✗ order status tones for PENDING, AUTHORIZED, FULFILLED, SUBMITTED
  AssertionError [ERR_ASSERTION]: Values have same structure but are not reference-equal.
    'neutral' !== 'waiting'
fail 1
```

- [ ] **Step 3: Sửa `apps/web/src/components/data-table/row-tone.ts`**

Thay khối `STATUS_TONE` (cũ → mới):

**Cũ (dòng 14–26):**
```ts
// A Map (not an object literal) so names like "toString" never hit the prototype.
const STATUS_TONE = new Map<string, RowTone>([
  ['SCHEDULED', 'neutral'],
  ['BOOKED', 'neutral'],
  ['ARRIVED', 'waiting'],
  ['CONFIRMED', 'waiting'],
  ['IN_PROGRESS', 'active'],
  ['CHECKED_IN', 'active'],
  ['ACTIVE', 'active'],
  ['COMPLETED', 'done'],
  ['USED', 'done'],
  ['CANCELLED', 'muted'],
  ['EXPIRED', 'muted'],
]);
```

**Mới:**
```ts
// A Map (not an object literal) so names like "toString" never hit the prototype.
const STATUS_TONE = new Map<string, RowTone>([
  ['SCHEDULED', 'neutral'],
  ['BOOKED', 'neutral'],
  ['ARRIVED', 'waiting'],
  ['CONFIRMED', 'waiting'],
  ['PENDING', 'waiting'],
  ['IN_PROGRESS', 'active'],
  ['CHECKED_IN', 'active'],
  ['ACTIVE', 'active'],
  ['AUTHORIZED', 'active'],
  ['COMPLETED', 'done'],
  ['USED', 'done'],
  ['FULFILLED', 'done'],
  ['SUBMITTED', 'done'],
  ['CANCELLED', 'muted'],
  ['EXPIRED', 'muted'],
]);
```

- [ ] **Step 4: Chạy test — Expected PASS**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/data-table/row-tone.test.ts
```

Expected: `pass 3`, `fail 0` (3 test blocks, tất cả xanh).

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/data-table/row-tone.ts apps/web/src/components/data-table/row-tone.test.ts
```

Expected (cả 2 file được index Task 0 chụp, nay đã sửa):
```
M  apps/web/src/components/data-table/row-tone.ts
M  apps/web/src/components/data-table/row-tone.test.ts
```

---

### Task 8: `ConfirmDialog` — thêm `type` + `validate` + `confirmInputError`

**Files:**
- Modify: `apps/web/src/components/data-table/ConfirmDialog.tsx`
- Modify (thêm test): `apps/web/src/components/data-table/table-overlays.render.test.tsx`

---

- [ ] **Step 1: Thêm test fail vào `table-overlays.render.test.tsx`**

Thêm 3 `test()` sau vào **cuối** file `apps/web/src/components/data-table/table-overlays.render.test.tsx`, và sửa dòng import đầu file để thêm `confirmInputError`:

Dòng import cũ:
```ts
import { ConfirmDialog } from './ConfirmDialog';
```

Dòng import mới:
```ts
import { ConfirmDialog, confirmInputError } from './ConfirmDialog';
```

Các test cần thêm (append vào cuối file, sau test "notices use alert…"):
```ts
test('the confirm dialog renders datetime-local input and skips type when unset', () => {
  const withType = renderToStaticMarkup(
    <ConfirmDialog
      title="Duyệt lệnh"
      message="Duyệt?"
      confirmLabel="Duyệt"
      input={{ label: 'Hạn lệnh', type: 'datetime-local', required: true }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  assert.match(withType, /<input[^>]*type="datetime-local"/);

  const withoutType = renderToStaticMarkup(
    <ConfirmDialog
      title="Huỷ"
      message="?"
      confirmLabel="Huỷ"
      input={{ label: 'Lý do', required: true }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  // Chỉ tìm trong thẻ <input ... > (không phải <button type="submit">)
  const inputTag = withoutType.match(/<input\s[^>]+>/)?.[0] ?? '';
  assert.doesNotMatch(inputTag, /\btype="/);
});

test('confirmInputError: required checked before validate; validate receives trimmed value; no input → null', () => {
  const validate = (v: string): string | null => (v === 'ok' ? null : 'không hợp lệ');
  // required ngăn trước khi validate được gọi
  assert.equal(
    confirmInputError({ label: 'Lý do', required: true, validate }, '  '),
    'Vui lòng nhập lý do.',
  );
  // validate nhận giá trị đã trim
  assert.equal(confirmInputError({ label: 'Lý do', validate }, '  ok  '), null);
  assert.equal(confirmInputError({ label: 'Lý do', validate }, '  bad  '), 'không hợp lệ');
  // null khi không có input
  assert.equal(confirmInputError(undefined, 'bất kỳ'), null);
  // null khi hợp lệ và không validate
  assert.equal(confirmInputError({ label: 'Ghi chú' }, 'x'), null);
});

test('confirmInputError: maxLength không áp cho datetime-local', () => {
  // Chỉ kiểm tra maxLength attribute qua markup: datetime-local → undefined maxLength
  const withDt = renderToStaticMarkup(
    <ConfirmDialog
      title="T"
      message="M"
      confirmLabel="OK"
      input={{ label: 'Hạn', type: 'datetime-local', maxLength: 10 }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  // maxLength không được render khi type=datetime-local
  assert.doesNotMatch(withDt, /maxlength/i);

  const withText = renderToStaticMarkup(
    <ConfirmDialog
      title="T"
      message="M"
      confirmLabel="OK"
      input={{ label: 'Chú thích', maxLength: 50 }}
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  assert.match(withText, /maxlength="50"/i);
});
```

- [ ] **Step 2: Chạy test — Expected FAIL**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/data-table/table-overlays.render.test.tsx
```

Expected FAIL: file fail ngay tại bước import vì `confirmInputError` chưa export:
```
SyntaxError: The requested module './ConfirmDialog' does not provide an export named 'confirmInputError'
```
(Toàn bộ file không chạy được — tất cả test trong file đều báo fail.)

- [ ] **Step 3: Viết lại `apps/web/src/components/data-table/ConfirmDialog.tsx`**

Nội dung đầy đủ file sau khi sửa:

```tsx
// apps/web/src/components/data-table/ConfirmDialog.tsx
import React, { useId, useState } from 'react';
import { ModalOverlay } from '../ModalOverlay';

export interface ConfirmDialogInput {
  label: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  initialValue?: string;
  /** Mặc định 'text'; bị bỏ qua khi multiline. */
  type?: 'text' | 'datetime-local';
  /** Trả về chuỗi lỗi để chặn xác nhận; null = hợp lệ. Nhận giá trị đã trim. */
  validate?: (value: string) => string | null;
}

/**
 * Kiểm tra lỗi input xác nhận — thuần hàm.
 * Thứ tự: required trước, rồi validate.
 */
export function confirmInputError(
  input: ConfirmDialogInput | undefined,
  value: string,
): string | null {
  const trimmed = value.trim();
  if (input?.required && !trimmed) {
    return `Vui lòng nhập ${input.label.toLowerCase()}.`;
  }
  return input?.validate?.(trimmed) ?? null;
}

/**
 * Hộp thoại xác nhận với ô nhập lý do tuỳ chọn.
 *
 * Component giữ trạng thái ô nhập cho đến khi unmount. Mount có điều kiện
 * hoặc dùng prop `key` cho từng mục để reset giữa các lần dùng.
 */
export interface ConfirmDialogProps {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  tone?: 'default' | 'danger';
  input?: ConfirmDialogInput;
  pending?: boolean;
  /** Nhận giá trị đã trim ('' khi không có input). */
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

const FIELD = 'mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm';

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  tone = 'default',
  input,
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const inputId = useId();
  const [value, setValue] = useState(input?.initialValue ?? '');
  const [error, setError] = useState('');

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const msg = confirmInputError(input, value);
    if (msg) {
      setError(msg);
      return;
    }
    onConfirm(value.trim());
  };

  const change = (next: string) => {
    setValue(next);
    if (error) setError('');
  };

  const confirmTone = tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700';

  return (
    <ModalOverlay
      aria-labelledby={titleId}
      onClose={onCancel}
      pending={pending}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4"
    >
      <form onSubmit={submit} noValidate className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl">
        <h3 id={titleId} className="text-base font-semibold text-slate-900">
          {title}
        </h3>
        <div className="mt-2 text-sm text-slate-700">{message}</div>
        {input && (
          <div className="mt-3">
            <label htmlFor={inputId} className="block text-xs font-semibold text-slate-600">
              {input.label}
              {input.required ? '*' : ''}
            </label>
            {input.multiline ? (
              <textarea
                id={inputId}
                value={value}
                maxLength={input.maxLength}
                rows={3}
                onChange={(event) => change(event.target.value)}
                className={FIELD}
              />
            ) : (
              <input
                id={inputId}
                type={input.type}
                value={value}
                maxLength={input.type === 'datetime-local' ? undefined : input.maxLength}
                onChange={(event) => change(event.target.value)}
                className={FIELD}
              />
            )}
            {error && (
              <p role="alert" className="mt-1 text-xs text-rose-600">
                {error}
              </p>
            )}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
          >
            Quay lại
          </button>
          <button
            type="submit"
            disabled={pending}
            className={`rounded px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60 ${confirmTone}`}
          >
            {pending ? 'Đang xử lý…' : confirmLabel}
          </button>
        </div>
      </form>
    </ModalOverlay>
  );
}
```

- [ ] **Step 4: Chạy test — Expected PASS**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/data-table/table-overlays.render.test.tsx
```

Expected: `pass 7`, `fail 0` (4 test cũ + 3 test mới).

- [ ] **Step 5: Typecheck web (không lỗi mới)**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck
```

Expected: không có lỗi kiểu liên quan đến `ConfirmDialog.tsx`.

- [ ] **Step 6: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/data-table/ConfirmDialog.tsx apps/web/src/components/data-table/table-overlays.render.test.tsx
```

Expected:
```
M  apps/web/src/components/data-table/ConfirmDialog.tsx
M  apps/web/src/components/data-table/table-overlays.render.test.tsx
```

---

### Task 9: `lib/order-deadline.ts` — `isOverdue` + `futureDateTimeError`

**Files:**
- Create: `apps/web/src/lib/order-deadline.ts`
- Create: `apps/web/src/lib/order-deadline.test.ts`

---

- [ ] **Step 1: Viết test fail — `order-deadline.test.ts`**

```ts
// apps/web/src/lib/order-deadline.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOverdue, futureDateTimeError } from './order-deadline';
import { vietnamDateTimeInput } from './time';

// Mốc cố định: 2026-12-13T05:00:00.000Z = 12:00 giờ Việt Nam
// vietnamDateTimeInput(now) === '2026-12-13T12:00'
const now = new Date('2026-12-13T05:00:00.000Z').getTime();

const ACTIVE = ['DRAFT', 'AUTHORIZED'] as const;

test('isOverdue: trả true khi deadline đã qua và status trong activeStatuses', () => {
  const past = new Date(now - 60_000).toISOString();   // 1 phút trước (ISO)
  const future = new Date(now + 60_000).toISOString(); // 1 phút sau  (ISO)

  assert.equal(isOverdue('DRAFT', past, ACTIVE, now), true);
  assert.equal(isOverdue('AUTHORIZED', past, ACTIVE, now), true);
  assert.equal(isOverdue('CANCELLED', past, ACTIVE, now), false); // không trong activeStatuses
  assert.equal(isOverdue('EXPIRED', past, ACTIVE, now), false);   // không trong activeStatuses
  assert.equal(isOverdue('DRAFT', future, ACTIVE, now), false);   // chưa quá hạn
  assert.equal(isOverdue('DRAFT', null, ACTIVE, now), false);     // không có hạn
  assert.equal(isOverdue('DRAFT', undefined, ACTIVE, now), false);
  assert.equal(isOverdue('DRAFT', 'không-phải-ngày', ACTIVE, now), false);
});

test('futureDateTimeError: trả null khi VN datetime hợp lệ ở tương lai', () => {
  // 1 phút trong tương lai theo giờ Việt Nam
  assert.equal(futureDateTimeError(vietnamDateTimeInput(now + 60_000), now), null);
});

test('futureDateTimeError: trả lỗi khi VN datetime là hiện tại hoặc quá khứ', () => {
  // Đúng "bây giờ" (cắt ngắn tới phút) → Date.parse(iso) === now → ≤ now → lỗi
  assert.equal(
    futureDateTimeError(vietnamDateTimeInput(now), now),
    'Thời điểm phải sau hiện tại.',
  );
  // 1 phút trước
  assert.equal(
    futureDateTimeError(vietnamDateTimeInput(now - 60_000), now),
    'Thời điểm phải sau hiện tại.',
  );
});

test('futureDateTimeError: trả lỗi khi định dạng không hợp lệ', () => {
  assert.equal(futureDateTimeError('không-phải-ngày', now), 'Thời điểm không hợp lệ.');
  assert.equal(futureDateTimeError('2026-13-01T00:00', now), 'Thời điểm không hợp lệ.'); // tháng 13
  assert.equal(futureDateTimeError('', now), 'Thời điểm không hợp lệ.');
});
```

- [ ] **Step 2: Chạy test — Expected FAIL**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/lib/order-deadline.test.ts
```

Expected FAIL (file chưa tồn tại):
```
Error: Cannot find module './order-deadline'
```
(Toàn bộ test suite fail — không có test nào chạy được.)

- [ ] **Step 3: Tạo `apps/web/src/lib/order-deadline.ts`**

```ts
// apps/web/src/lib/order-deadline.ts
import { vietnamDateTimeToIso } from './time';

/**
 * Trả true khi deadline hợp lệ, đã qua `now`, và `status` nằm trong `activeStatuses`.
 * @param deadline  Chuỗi ISO từ API (ví dụ expiresAt, validUntil); null/undefined → false.
 * @param activeStatuses  Danh sách trạng thái được coi là "còn hiệu lực".
 * @param now  Mốc so sánh, mặc định Date.now().
 */
export function isOverdue(
  status: string,
  deadline: string | null | undefined,
  activeStatuses: readonly string[],
  now: number = Date.now(),
): boolean {
  if (!deadline) return false;
  const ts = Date.parse(deadline);
  if (!Number.isFinite(ts)) return false;
  return ts <= now && activeStatuses.includes(status);
}

/**
 * Kiểm tra ô datetime-local (giờ Việt Nam) có phải thời điểm trong tương lai không.
 * @param value  Giá trị từ input[type=datetime-local], định dạng `YYYY-MM-DDTHH:mm`.
 * @param now    Mốc so sánh, mặc định Date.now().
 * @returns  null nếu hợp lệ; chuỗi lỗi nếu không.
 */
export function futureDateTimeError(value: string, now: number = Date.now()): string | null {
  const iso = vietnamDateTimeToIso(value);
  if (iso === null) return 'Thời điểm không hợp lệ.';
  if (Date.parse(iso) <= now) return 'Thời điểm phải sau hiện tại.';
  return null;
}
```

- [ ] **Step 4: Chạy test — Expected PASS**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/lib/order-deadline.test.ts
```

Expected: `pass 4`, `fail 0`.

Chạy thêm `lib/time.test.ts` để xác nhận không vỡ:

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/lib/time.test.ts
```

Expected: `pass 2`, `fail 0`.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/lib/order-deadline.ts apps/web/src/lib/order-deadline.test.ts
```

Expected (file mới chưa trong index Task 0):
```
?? apps/web/src/lib/order-deadline.ts
?? apps/web/src/lib/order-deadline.test.ts
```

---

### Task 10: `lib/iso6346.ts` — tách `validateISO6346` từ ManifestsView

**Files:**
- Create: `apps/web/src/lib/iso6346.ts`
- Create: `apps/web/src/lib/iso6346.test.ts`
- Modify: `apps/web/src/components/ManifestsView.tsx`

**Chuẩn bị — tính số container hợp lệ để dùng trong test:**

Thuật toán (từ code thật trong ManifestsView.tsx dòng 60–79):
```
sum = Σ charCodeMap[letters[i]] × 2^i  (i=0..3)
    + Σ parseInt(digits[j]) × 2^(j+4)  (j=0..5)
checkDigit = (sum % 11 === 10) ? 0 : sum % 11
```

**MSCU1234566** (hợp lệ):
- M=24, S=30, C=13, U=32
- sum = 24×1 + 30×2 + 13×4 + 32×8 + 1×16 + 2×32 + 3×64 + 4×128 + 5×256 + 6×512
- = 24 + 60 + 52 + 256 + 16 + 64 + 192 + 512 + 1280 + 3072 = **5528**
- 5528 % 11 = 5528 − 502×11 = 5528 − 5522 = **6** → check digit = 6 ✓

**CSQU3054383** (hợp lệ, từ ManifestsView UI placeholder):
- C=13, S=30, Q=28, U=32
- sum = 13×1 + 30×2 + 28×4 + 32×8 + 3×16 + 0×32 + 5×64 + 4×128 + 3×256 + 8×512
- = 13 + 60 + 112 + 256 + 48 + 0 + 320 + 512 + 768 + 4096 = **6185**
- 6185 % 11 = 6185 − 562×11 = 6185 − 6182 = **3** → check digit = 3 ✓

**Số sai check digit:** `MSCU1234560` → expected 6, actual 0  
**Số sai định dạng:** `MSCU1234XX6` → 2 chữ cái ở vị trí số  
**Số sai độ dài:** `MSCU123` → 8 ký tự (< 11)

---

- [ ] **Step 1: Viết test fail — `iso6346.test.ts`**

```ts
// apps/web/src/lib/iso6346.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateISO6346 } from './iso6346';

test('validateISO6346: số hợp lệ trả isValid=true', () => {
  // MSCU1234566: sum=5528, 5528%11=6 → check digit 6
  const r1 = validateISO6346('MSCU1234566');
  assert.equal(r1.isValid, true);
  assert.equal(r1.message, 'Chuẩn ISO 6346 hợp lệ');

  // CSQU3054383: sum=6185, 6185%11=3 → check digit 3
  const r2 = validateISO6346('CSQU3054383');
  assert.equal(r2.isValid, true);
  assert.equal(r2.message, 'Chuẩn ISO 6346 hợp lệ');

  // Chữ thường được chấp nhận (hàm trim+toUpperCase)
  const r3 = validateISO6346('mscu1234566');
  assert.equal(r3.isValid, true);
});

test('validateISO6346: sai check digit trả thông báo chính xác', () => {
  // MSCU1234560: check digit thực tế 0, mong đợi 6
  const r = validateISO6346('MSCU1234560');
  assert.equal(r.isValid, false);
  assert.equal(r.message, 'Sai số kiểm tra check-digit: mong đợi 6, thực tế là 0');
});

test('validateISO6346: sai định dạng', () => {
  // Chữ cái ở vị trí số
  const r1 = validateISO6346('MSCU1234XX6');
  assert.equal(r1.isValid, false);
  assert.equal(r1.message, 'Định dạng không đúng (4 chữ cái + 6 số + 1 số kiểm tra)');

  // Số đầu không đủ 4 chữ cái
  const r2 = validateISO6346('12CU1234566');
  assert.equal(r2.isValid, false);
  assert.equal(r2.message, 'Định dạng không đúng (4 chữ cái + 6 số + 1 số kiểm tra)');
});

test('validateISO6346: sai độ dài', () => {
  const r1 = validateISO6346('MSCU123');
  assert.equal(r1.isValid, false);
  assert.equal(r1.message, 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 số)');

  const r2 = validateISO6346('MSCU123456789');
  assert.equal(r2.isValid, false);
  assert.equal(r2.message, 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 số)');
});
```

- [ ] **Step 2: Chạy test — Expected FAIL**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/lib/iso6346.test.ts
```

Expected FAIL (file chưa tồn tại):
```
Error: Cannot find module './iso6346'
```

- [ ] **Step 3: Tạo `apps/web/src/lib/iso6346.ts` (chuyển NGUYÊN VĂN từ ManifestsView.tsx)**

```ts
// apps/web/src/lib/iso6346.ts
export function validateISO6346(containerNumber: string): { isValid: boolean; message: string } {
  const clean = containerNumber.trim().toUpperCase();
  if (clean.length !== 11) {
    return { isValid: false, message: 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 số)' };
  }

  const charCodeMap: Record<string, number> = {
    A: 10,
    B: 12,
    C: 13,
    D: 14,
    E: 15,
    F: 16,
    G: 17,
    H: 18,
    I: 19,
    J: 20,
    K: 21,
    L: 23,
    M: 24,
    N: 25,
    O: 26,
    P: 27,
    Q: 28,
    R: 29,
    S: 30,
    T: 31,
    U: 32,
    V: 34,
    W: 35,
    X: 36,
    Y: 37,
    Z: 38,
  };

  const letters = clean.substring(0, 4);
  const digits = clean.substring(4, 10);
  const checkDigitProvided = parseInt(clean.substring(10, 11), 10);

  if (!/^[A-Z]{4}$/.test(letters) || !/^\d{6}$/.test(digits) || isNaN(checkDigitProvided)) {
    return { isValid: false, message: 'Định dạng không đúng (4 chữ cái + 6 số + 1 số kiểm tra)' };
  }

  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const val = charCodeMap[letters[i]];
    sum += val * Math.pow(2, i);
  }
  for (let i = 0; i < 6; i++) {
    const val = parseInt(digits[i], 10);
    sum += val * Math.pow(2, i + 4);
  }

  const remainder = sum % 11;
  const calculatedCheckDigit = remainder === 10 ? 0 : remainder;

  if (calculatedCheckDigit === checkDigitProvided) {
    return { isValid: true, message: 'Chuẩn ISO 6346 hợp lệ' };
  } else {
    return {
      isValid: false,
      message: `Sai số kiểm tra check-digit: mong đợi ${calculatedCheckDigit}, thực tế là ${checkDigitProvided}`,
    };
  }
}
```

- [ ] **Step 4: Chạy test `iso6346.test.ts` — Expected PASS**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/lib/iso6346.test.ts
```

Expected: `pass 4`, `fail 0`.

- [ ] **Step 5: Sửa `apps/web/src/components/ManifestsView.tsx`**

Thực hiện 2 thay thế trong file:

**Thay thế 1 — thêm import và re-export (cũ → mới tại dòng 14–15):**

Cũ:
```ts
import { hasWebPermission } from '../services/permissions';
```

Mới:
```ts
import { hasWebPermission } from '../services/permissions';
import { validateISO6346 } from '../lib/iso6346';
export { validateISO6346 };
```

**Thay thế 2 — xoá thân hàm cũ (dòng 17–81):**

Cũ (toàn bộ khối):
```ts

// ISO 6346 Container Number Check Digit Validator
export function validateISO6346(containerNumber: string): { isValid: boolean; message: string } {
  const clean = containerNumber.trim().toUpperCase();
  if (clean.length !== 11) {
    return { isValid: false, message: 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 số)' };
  }

  const charCodeMap: Record<string, number> = {
    A: 10,
    B: 12,
    C: 13,
    D: 14,
    E: 15,
    F: 16,
    G: 17,
    H: 18,
    I: 19,
    J: 20,
    K: 21,
    L: 23,
    M: 24,
    N: 25,
    O: 26,
    P: 27,
    Q: 28,
    R: 29,
    S: 30,
    T: 31,
    U: 32,
    V: 34,
    W: 35,
    X: 36,
    Y: 37,
    Z: 38,
  };

  const letters = clean.substring(0, 4);
  const digits = clean.substring(4, 10);
  const checkDigitProvided = parseInt(clean.substring(10, 11), 10);

  if (!/^[A-Z]{4}$/.test(letters) || !/^\d{6}$/.test(digits) || isNaN(checkDigitProvided)) {
    return { isValid: false, message: 'Định dạng không đúng (4 chữ cái + 6 số + 1 số kiểm tra)' };
  }

  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const val = charCodeMap[letters[i]];
    sum += val * Math.pow(2, i);
  }
  for (let i = 0; i < 6; i++) {
    const val = parseInt(digits[i], 10);
    sum += val * Math.pow(2, i + 4);
  }

  const remainder = sum % 11;
  const calculatedCheckDigit = remainder === 10 ? 0 : remainder;

  if (calculatedCheckDigit === checkDigitProvided) {
    return { isValid: true, message: 'Chuẩn ISO 6346 hợp lệ' };
  } else {
    return {
      isValid: false,
      message: `Sai số kiểm tra check-digit: mong đợi ${calculatedCheckDigit}, thực tế là ${checkDigitProvided}`,
    };
  }
}
```

Mới (thay thế bằng dòng trống để giữ khoảng cách trước component):
```ts

```

Kết quả: `validateISO6346` được dùng tại dòng `const isoCheck = validateISO6346(testContainerInput);` (giờ khoảng dòng 142 sau khi tính lại) vẫn hợp lệ vì đã import từ `../lib/iso6346`. Re-export giữ compatibility cho mọi consumer cũ dùng `import { validateISO6346 } from '...ManifestsView'`.

- [ ] **Step 6: Xác nhận `live-contract.test.ts` không import từ ManifestsView**

```bash
grep -n "validateISO6346" "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web/src/services/mappers/live-contract.test.ts"
```

Expected: không có kết quả (file này không dùng `validateISO6346` trực tiếp — đã kiểm tra).

- [ ] **Step 7: Chạy toàn bộ test liên quan**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/lib/iso6346.test.ts src/lib/time.test.ts src/services/mappers/live-contract.test.ts
```

Expected: `pass` tăng thêm 4 (iso6346) + 2 (time, không đổi) + số test trong live-contract, `fail 0`.

- [ ] **Step 8: Typecheck web**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck
```

Expected: không lỗi mới liên quan đến `iso6346.ts` hay `ManifestsView.tsx`.

- [ ] **Step 9: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/lib/iso6346.ts apps/web/src/lib/iso6346.test.ts apps/web/src/components/ManifestsView.tsx
```

Expected:
```
?? apps/web/src/lib/iso6346.ts
?? apps/web/src/lib/iso6346.test.ts
M  apps/web/src/components/ManifestsView.tsx
```
(`iso6346.ts` và test là file mới chưa có trong index Task 0; `ManifestsView.tsx` là file tracked đã sửa thêm.)

---

### Task 11: Mapper dòng + service đọc danh sách Lệnh di chuyển

**Files:**
- Create: `apps/web/src/services/mappers/movement-order-row.mapper.ts`
- Test: `apps/web/src/services/mappers/movement-order-row.mapper.test.ts`
- Create: `apps/web/src/services/api/movement-orders.service.ts`

Ghi chú: Không viết test riêng cho `movement-orders.service.ts`. Lý do: `apiClient` trong `services/api/client.ts` là singleton cấp module dùng `localStorage` và `import.meta.env.VITE_API_URL` — không khởi tạo được trong `node:test` không có DOM. Hàm `fetchMovementOrderPage` là 3 dòng nối `apiClient.get` với `mapTablePage`; tính đúng xác nhận qua typecheck (Step 7) và demo (Task 25). Mẫu y hệt `truck-visits.service.ts` (cũng không có file test).

Nguồn trường trong response (`MOVEMENT_ORDER_LIST_INCLUDE`): `containerVisit.container.containerNumber`; `containerVisit.houseBl.hblNumber`; `containerVisit.houseBl.masterBl.mblNumber`; `containerVisit.houseBl.masterBl.manifest.manifestNo`; `containerVisit.houseBl.consignee.name`; `createdByUser.name`; `authorizedByUser.name`.

- [ ] **Step 1: Viết test fail cho mapper**

```ts
// apps/web/src/services/mappers/movement-order-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOVEMENT_ORDER_STATUSES, mapMovementOrderRow } from './movement-order-row.mapper';

test('ánh xạ đầy đủ các trường từ include lồng nhau', () => {
  const record = {
    id: 'abcd1234-5678-90ab-cdef-1234567890ab',
    status: 'AUTHORIZED',
    containerVisitId: 'cv-001',
    createdAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2026-12-15T00:00:00.000Z',
    authorizedAt: '2026-12-02T06:00:00.000Z',
    createdByUser: { id: 'u-1', name: 'Nguyễn Văn Admin', email: 'admin@icd.vn' },
    authorizedByUser: { id: 'u-2', name: 'Trần Thị Manager', email: 'mgr@icd.vn' },
    containerVisit: {
      container: { containerNumber: 'MSCU1234567' },
      houseBl: {
        hblNumber: 'HBL-001',
        masterBl: {
          mblNumber: 'MBL-001',
          manifest: { id: 'm-1', manifestNo: 'MAN-001', status: 'SUBMITTED' },
        },
        consignee: { id: 'c-1', name: 'Công ty ABC', taxCode: '0123456789' },
      },
    },
  };
  const row = mapMovementOrderRow(record);
  assert.equal(row.id, 'abcd1234-5678-90ab-cdef-1234567890ab');
  assert.equal(row.code, 'ABCD1234');
  assert.equal(row.status, 'AUTHORIZED');
  assert.equal(row.containerVisitId, 'cv-001');
  assert.equal(row.containerNumber, 'MSCU1234567');
  assert.equal(row.manifestNo, 'MAN-001');
  assert.equal(row.mblNumber, 'MBL-001');
  assert.equal(row.hblNumber, 'HBL-001');
  assert.equal(row.consigneeName, 'Công ty ABC');
  assert.equal(row.createdAt, '2026-12-01T00:00:00.000Z');
  assert.equal(row.createdByName, 'Nguyễn Văn Admin');
  assert.equal(row.expiresAt, '2026-12-15T00:00:00.000Z');
  assert.equal(row.authorizedAt, '2026-12-02T06:00:00.000Z');
  assert.equal(row.authorizedByName, 'Trần Thị Manager');
});

test('trả chuỗi rỗng và null khi trường lồng bị thiếu', () => {
  const row = mapMovementOrderRow({ id: 'aaaabbbb-cccc-dddd-eeee-ffffffffffff' });
  assert.equal(row.code, 'AAAABBBB');
  assert.equal(row.containerNumber, '');
  assert.equal(row.manifestNo, '');
  assert.equal(row.mblNumber, '');
  assert.equal(row.hblNumber, '');
  assert.equal(row.consigneeName, '');
  assert.equal(row.createdByName, '');
  assert.equal(row.authorizedByName, '');
  assert.equal(row.expiresAt, null);
  assert.equal(row.authorizedAt, null);
  assert.equal(row.status, 'DRAFT');
});

test('status không hợp lệ dùng fallback DRAFT; MOVEMENT_ORDER_STATUSES đủ 4 giá trị', () => {
  const row = mapMovementOrderRow({ id: 'aaaabbbb-0000-0000-0000-000000000000', status: 'UNKNOWN_X' });
  assert.equal(row.status, 'DRAFT');
  assert.deepEqual([...MOVEMENT_ORDER_STATUSES], ['DRAFT', 'AUTHORIZED', 'EXPIRED', 'CANCELLED']);
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/services/mappers/movement-order-row.mapper.test.ts`

Expected: FAIL — `Cannot find module './movement-order-row.mapper'`

- [ ] **Step 3: Cài đặt `movement-order-row.mapper.ts`**

```ts
// apps/web/src/services/mappers/movement-order-row.mapper.ts
import type { MovementOrderStatus } from '../../types';
import { asEnum, asOptionalString, asRecord, asString } from './api-response.mapper';

export const MOVEMENT_ORDER_STATUSES: readonly MovementOrderStatus[] = [
  'DRAFT',
  'AUTHORIZED',
  'EXPIRED',
  'CANCELLED',
];

export interface MovementOrderRow {
  id: string;
  code: string;
  status: MovementOrderStatus;
  containerVisitId: string;
  containerNumber: string;
  manifestNo: string;
  mblNumber: string;
  hblNumber: string;
  consigneeName: string;
  createdAt: string;
  createdByName: string;
  expiresAt: string | null;
  authorizedAt: string | null;
  authorizedByName: string;
}

export function mapMovementOrderRow(record: Record<string, unknown>): MovementOrderRow {
  const visit = asRecord(record.containerVisit);
  const container = asRecord(visit.container);
  const houseBl = asRecord(visit.houseBl);
  const masterBl = asRecord(houseBl.masterBl);
  const manifest = asRecord(masterBl.manifest);
  const consignee = asRecord(houseBl.consignee);
  const createdByUser = asRecord(record.createdByUser);
  const authorizedByUser = asRecord(record.authorizedByUser);
  const id = asString(record.id);
  return {
    id,
    code: id.slice(0, 8).toUpperCase(),
    status: asEnum(record.status, MOVEMENT_ORDER_STATUSES, 'DRAFT'),
    containerVisitId: asString(record.containerVisitId),
    containerNumber: asString(container.containerNumber),
    manifestNo: asString(manifest.manifestNo),
    mblNumber: asString(masterBl.mblNumber),
    hblNumber: asString(houseBl.hblNumber),
    consigneeName: asString(consignee.name),
    createdAt: asString(record.createdAt),
    createdByName: asString(createdByUser.name),
    expiresAt: asOptionalString(record.expiresAt) ?? null,
    authorizedAt: asOptionalString(record.authorizedAt) ?? null,
    authorizedByName: asString(authorizedByUser.name),
  };
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 3 tests.

- [ ] **Step 5: Cài đặt `movement-orders.service.ts`**

```ts
// apps/web/src/services/api/movement-orders.service.ts
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapMovementOrderRow, type MovementOrderRow } from '../mappers/movement-order-row.mapper';
import { apiClient } from './client';

/** Đọc danh sách lệnh di chuyển (spec §4.1). Ghi vẫn qua AppContext. */
export function fetchMovementOrderPage(params: TableApiParams): Promise<TablePage<MovementOrderRow>> {
  return apiClient
    .get<unknown>('/movement-orders', { params })
    .then((body) => mapTablePage(body, mapMovementOrderRow));
}
```

- [ ] **Step 6: Typecheck web**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`

Expected: exit 0 (ngoại lệ duy nhất được phép: TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`).

- [ ] **Step 7: Checkpoint** (không commit).

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/services/mappers/movement-order-row.mapper.ts apps/web/src/services/mappers/movement-order-row.mapper.test.ts apps/web/src/services/api/movement-orders.service.ts
```

Expected: 3 dòng `??` (file mới, chưa trong HEAD).

---

### Task 12: Nút thao tác Lệnh di chuyển (`movementOrderActions`)

**Files:**
- Create: `apps/web/src/components/movement-orders/movement-order-actions.ts`
- Test: `apps/web/src/components/movement-orders/movement-order-actions.test.ts`

Ghi chú: `MOVEMENT_ORDER_ACTIVE_STATUSES` đặt trong file này (không phải trong `movement-orders-table.tsx`) để tránh vòng import `actions → table → actions`. File `movement-orders-table.tsx` (Task 13) import `MOVEMENT_ORDER_ACTIVE_STATUSES` từ đây. `isOverdue` import từ `'../../lib/order-deadline'` (Task 9, đã có lúc Task 12 chạy).

- [ ] **Step 1: Viết test fail**

```ts
// apps/web/src/components/movement-orders/movement-order-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MOVEMENT_ORDER_ACTION_LABELS,
  MOVEMENT_ORDER_ACTIVE_STATUSES,
  movementOrderActions,
} from './movement-order-actions';

// Mốc thời gian cố định để test không phụ thuộc vào Date.now()
const NOW = 1_750_000_000_000;
const EXPIRED_AT = new Date(NOW - 60_000).toISOString(); // 1 phút trước NOW → quá hạn
const FUTURE_AT = new Date(NOW + 48 * 60 * 60 * 1000).toISOString(); // +48 giờ → chưa quá hạn

const user = (...codes: string[]) => ({ permissionCodes: codes });
const all = user('*');

test('DRAFT với đủ quyền → authorize, cancel, view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'DRAFT', expiresAt: null }, all, NOW),
    ['authorize', 'cancel', 'view'],
  );
});

test('DRAFT chỉ có movement_order.read → chỉ view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'DRAFT', expiresAt: null }, user('movement_order.read'), NOW),
    ['view'],
  );
});

test('DRAFT chỉ có movement_order.authorize → authorize, view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'DRAFT', expiresAt: null }, user('movement_order.authorize', 'movement_order.read'), NOW),
    ['authorize', 'view'],
  );
});

test('AUTHORIZED chưa quá hạn + truck_visit.create → truck-visit, view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'AUTHORIZED', expiresAt: FUTURE_AT }, all, NOW),
    ['truck-visit', 'view'],
  );
});

test('AUTHORIZED đã quá hạn → không có truck-visit', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'AUTHORIZED', expiresAt: EXPIRED_AT }, all, NOW),
    ['view'],
  );
});

test('AUTHORIZED không có hạn → truck-visit được hiện (deadline null không phải quá hạn)', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'AUTHORIZED', expiresAt: null }, all, NOW),
    ['truck-visit', 'view'],
  );
});

test('EXPIRED và CANCELLED → chỉ view', () => {
  assert.deepEqual(movementOrderActions({ status: 'EXPIRED', expiresAt: null }, all, NOW), ['view']);
  assert.deepEqual(movementOrderActions({ status: 'CANCELLED', expiresAt: null }, all, NOW), ['view']);
});

test('không có quyền nào → danh sách rỗng', () => {
  assert.deepEqual(movementOrderActions({ status: 'DRAFT', expiresAt: null }, {}), []);
  assert.deepEqual(movementOrderActions({ status: 'AUTHORIZED', expiresAt: FUTURE_AT }, {}), []);
});

test('nhãn hành động đầy đủ bằng tiếng Việt', () => {
  assert.deepEqual(MOVEMENT_ORDER_ACTION_LABELS, {
    authorize: 'Duyệt',
    cancel: 'Huỷ',
    'truck-visit': 'Tạo chuyến xe',
    view: 'Xem',
  });
});

test('MOVEMENT_ORDER_ACTIVE_STATUSES chứa DRAFT và AUTHORIZED', () => {
  assert.deepEqual([...MOVEMENT_ORDER_ACTIVE_STATUSES], ['DRAFT', 'AUTHORIZED']);
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/movement-orders/movement-order-actions.test.ts`

Expected: FAIL — `Cannot find module './movement-order-actions'`

- [ ] **Step 3: Cài đặt `movement-order-actions.ts`**

```ts
// apps/web/src/components/movement-orders/movement-order-actions.ts
import { isOverdue } from '../../lib/order-deadline';
import { hasWebPermission } from '../../services/permissions';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';

export type MovementOrderActionKind = 'authorize' | 'cancel' | 'truck-visit' | 'view';

export const MOVEMENT_ORDER_ACTION_LABELS: Record<MovementOrderActionKind, string> = {
  authorize: 'Duyệt',
  cancel: 'Huỷ',
  'truck-visit': 'Tạo chuyến xe',
  view: 'Xem',
};

/**
 * Danh sách trạng thái còn hiệu lực — đặt ở đây (không phải movement-orders-table)
 * để tránh vòng import: actions → table → actions.
 * movement-orders-table.tsx import lại từ đây.
 */
export const MOVEMENT_ORDER_ACTIVE_STATUSES = ['DRAFT', 'AUTHORIZED'] as const;

type ActionRow = Pick<MovementOrderRow, 'status' | 'expiresAt'>;

/** Nút nào hiện trên dòng lệnh di chuyển, theo đúng thứ tự (spec §4.3). */
export function movementOrderActions(
  row: ActionRow,
  user: { permissionCodes?: string[] },
  now: number = Date.now(),
): MovementOrderActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: MovementOrderActionKind[] = [];
  if (row.status === 'DRAFT') {
    if (can('movement_order.authorize')) actions.push('authorize');
    if (can('movement_order.cancel')) actions.push('cancel');
  }
  if (
    row.status === 'AUTHORIZED' &&
    !isOverdue(row.status, row.expiresAt, MOVEMENT_ORDER_ACTIVE_STATUSES, now)
  ) {
    if (can('truck_visit.create')) actions.push('truck-visit');
  }
  if (can('movement_order.read')) actions.push('view');
  return actions;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 10 tests.

- [ ] **Step 5: Checkpoint** (không commit).

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/movement-orders/movement-order-actions.ts apps/web/src/components/movement-orders/movement-order-actions.test.ts
```

Expected: 2 dòng `??`.

---

### Task 13: Cấu hình bảng + cột Lệnh di chuyển

**Files:**
- Create: `apps/web/src/components/movement-orders/movement-orders-table.tsx`
- Test: `apps/web/src/components/movement-orders/movement-orders-table.test.tsx`

Ghi chú: `MOVEMENT_ORDER_ACTIVE_STATUSES` import từ `'./movement-order-actions'` (Task 12). `isOverdue` không import trực tiếp vào bảng; được gọi qua `movementOrderOverdue`. Cột "Thao tác" do `DenseTable` tự vẽ qua `rowActions`, không khai báo cột ở đây.

- [ ] **Step 1: Viết test fail**

```tsx
// apps/web/src/components/movement-orders/movement-orders-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';
import {
  MOVEMENT_ORDERS_TABLE,
  MOVEMENT_ORDER_STATUS_OPTIONS,
  movementOrderColumns,
  movementOrderOverdue,
  movementOrderRowTone,
  normalizeMovementOrderFilter,
} from './movement-orders-table';

// Mốc thời gian cố định
const NOW = 1_750_000_000_000;
const BEFORE = new Date(NOW - 60_000).toISOString();  // quá hạn
const AFTER = new Date(NOW + 60_000).toISOString();   // chưa quá hạn

const baseRow: MovementOrderRow = {
  id: 'abcd1234-5678-90ab-cdef-1234567890ab',
  code: 'ABCD1234',
  status: 'DRAFT',
  containerVisitId: 'cv-1',
  containerNumber: 'MSCU1234567',
  manifestNo: 'MAN-001',
  mblNumber: 'MBL-001',
  hblNumber: 'HBL-001',
  consigneeName: 'Công ty ABC',
  createdAt: '2026-12-01T00:00:00.000Z',
  createdByName: 'Admin',
  expiresAt: null,
  authorizedAt: null,
  authorizedByName: '',
};

const columns = movementOrderColumns(NOW);

test('mọi cột có filter khớp đúng thứ tự filterKeys trong MOVEMENT_ORDERS_TABLE', () => {
  assert.deepEqual(
    columns.filter((col) => col.filter).map((col) => col.key),
    [...MOVEMENT_ORDERS_TABLE.filterKeys],
  );
});

test('mọi sortKey của cột nằm trong sortKeys', () => {
  for (const col of columns) {
    if (col.sortKey) {
      assert.ok(
        MOVEMENT_ORDERS_TABLE.sortKeys.includes(col.sortKey),
        `sortKey '${col.sortKey}' không có trong MOVEMENT_ORDERS_TABLE.sortKeys`,
      );
    }
  }
});

test('tab trạng thái liệt kê 4 trạng thái rồi "Tất cả"', () => {
  assert.deepEqual(
    MOVEMENT_ORDER_STATUS_OPTIONS.map((opt) => opt.value),
    ['DRAFT', 'AUTHORIZED', 'EXPIRED', 'CANCELLED', ''],
  );
  assert.equal(MOVEMENT_ORDER_STATUS_OPTIONS.at(-1)?.label, 'Tất cả');
  assert.equal(MOVEMENT_ORDER_STATUS_OPTIONS[0]?.label, 'Nháp');
  assert.equal(MOVEMENT_ORDER_STATUS_OPTIONS[1]?.label, 'Đã duyệt');
});

test('normalizeMovementOrderFilter in-hoa containerNumber, giữ nguyên key khác', () => {
  assert.equal(normalizeMovementOrderFilter('containerNumber', 'mscu1234567'), 'MSCU1234567');
  assert.equal(normalizeMovementOrderFilter('containerNumber', 'abcu'), 'ABCU');
  assert.equal(normalizeMovementOrderFilter('consigneeName', 'Công ty ABC'), 'Công ty ABC');
  assert.equal(normalizeMovementOrderFilter('manifestNo', 'man-001'), 'man-001');
  assert.equal(normalizeMovementOrderFilter('hblNumber', 'hbl-x'), 'hbl-x');
});

test('movementOrderOverdue: DRAFT/AUTHORIZED quá hạn → true; CANCELLED quá hạn → false; không có hạn → false', () => {
  assert.equal(movementOrderOverdue({ status: 'DRAFT', expiresAt: BEFORE }, NOW), true);
  assert.equal(movementOrderOverdue({ status: 'AUTHORIZED', expiresAt: BEFORE }, NOW), true);
  assert.equal(movementOrderOverdue({ status: 'CANCELLED', expiresAt: BEFORE }, NOW), false);
  assert.equal(movementOrderOverdue({ status: 'EXPIRED', expiresAt: BEFORE }, NOW), false);
  assert.equal(movementOrderOverdue({ status: 'DRAFT', expiresAt: null }, NOW), false);
  assert.equal(movementOrderOverdue({ status: 'AUTHORIZED', expiresAt: AFTER }, NOW), false);
});

test('movementOrderRowTone: quá hạn → alert; DRAFT không hạn → neutral; AUTHORIZED không hạn → active', () => {
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'DRAFT', expiresAt: BEFORE }, NOW), 'alert');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'AUTHORIZED', expiresAt: BEFORE }, NOW), 'alert');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'DRAFT', expiresAt: null }, NOW), 'neutral');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'AUTHORIZED', expiresAt: AFTER }, NOW), 'active');
  assert.equal(movementOrderRowTone({ ...baseRow, status: 'CANCELLED', expiresAt: null }, NOW), 'muted');
});

test('cột expiresAt hiển thị nhãn "Quá hạn" khi quá hạn, không hiển thị khi chưa quá', () => {
  const col = columns.find((c) => c.key === 'expiresAt');
  assert.ok(col, 'cột expiresAt tồn tại');
  const htmlOverdue = renderToStaticMarkup(
    <>{col.render({ ...baseRow, status: 'DRAFT', expiresAt: BEFORE })}</>,
  );
  assert.ok(htmlOverdue.includes('Quá hạn'), 'có nhãn Quá hạn khi quá hạn');
  const htmlOk = renderToStaticMarkup(
    <>{col.render({ ...baseRow, status: 'DRAFT', expiresAt: AFTER })}</>,
  );
  assert.ok(!htmlOk.includes('Quá hạn'), 'không có nhãn Quá hạn khi chưa quá');
});

test('cột expiresAt không có hạn hiển thị —', () => {
  const col = columns.find((c) => c.key === 'expiresAt');
  assert.ok(col);
  const html = renderToStaticMarkup(<>{col.render({ ...baseRow, expiresAt: null })}</>);
  assert.ok(html.includes('—'), 'hiển thị — khi expiresAt = null');
  assert.ok(!html.includes('Quá hạn'), 'không có nhãn Quá hạn khi không có hạn');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/movement-orders/movement-orders-table.test.tsx`

Expected: FAIL — `Cannot find module './movement-orders-table'`

- [ ] **Step 3: Cài đặt `movement-orders-table.tsx`**

```tsx
// apps/web/src/components/movement-orders/movement-orders-table.tsx
import React from 'react';
import { isOverdue } from '../../lib/order-deadline';
import { formatVietnamDateTime } from '../../lib/time';
import {
  MOVEMENT_ORDER_STATUSES,
  type MovementOrderRow,
} from '../../services/mappers/movement-order-row.mapper';
import type { MovementOrderStatus } from '../../types';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import { MOVEMENT_ORDER_ACTIVE_STATUSES } from './movement-order-actions';

export { MOVEMENT_ORDER_ACTIVE_STATUSES } from './movement-order-actions';

export const MOVEMENT_ORDERS_TABLE: TableConfig = {
  view: 'movement-orders',
  statuses: MOVEMENT_ORDER_STATUSES,
  defaultStatus: 'DRAFT',
  filterKeys: ['containerNumber', 'manifestNo', 'hblNumber', 'consigneeName'],
  sortKeys: ['createdAt', 'expiresAt', 'authorizedAt'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export const MOVEMENT_ORDER_STATUS_LABELS: Record<MovementOrderStatus, string> = {
  DRAFT: 'Nháp',
  AUTHORIZED: 'Đã duyệt',
  EXPIRED: 'Hết hạn',
  CANCELLED: 'Đã huỷ',
};

export const MOVEMENT_ORDER_STATUS_OPTIONS: readonly StatusTabOption[] = [
  ...MOVEMENT_ORDER_STATUSES.map((status) => ({
    value: status,
    label: MOVEMENT_ORDER_STATUS_LABELS[status],
  })),
  { value: '', label: 'Tất cả' },
];

const UPPERCASE_FILTERS: ReadonlySet<string> = new Set(['containerNumber']);

/** Container number được lưu in hoa; in hoa trước khi gửi lên API (spec §4.2). */
export function normalizeMovementOrderFilter(key: string, value: string): string {
  return UPPERCASE_FILTERS.has(key) ? value.toUpperCase() : value;
}

export function movementOrderOverdue(
  row: Pick<MovementOrderRow, 'status' | 'expiresAt'>,
  now?: number,
): boolean {
  return isOverdue(row.status, row.expiresAt, MOVEMENT_ORDER_ACTIVE_STATUSES, now);
}

export function movementOrderRowTone(row: MovementOrderRow, now?: number): RowTone {
  return movementOrderOverdue(row, now) ? 'alert' : rowToneFor(row.status);
}

const dateCsv = (value: string | null): string => (value ? formatVietnamDateTime(value) : '');

export function movementOrderColumns(now?: number): Column<MovementOrderRow>[] {
  return [
    {
      key: 'code',
      header: 'Mã lệnh',
      render: (row) => <span className="font-mono font-semibold">{row.code}</span>,
      csv: (row) => row.code,
    },
    {
      key: 'containerNumber',
      header: 'Container',
      filter: { kind: 'text', placeholder: 'Số container' },
      className: 'font-mono',
      render: (row) => row.containerNumber,
      csv: (row) => row.containerNumber,
    },
    {
      key: 'manifestNo',
      header: 'Manifest',
      filter: { kind: 'text', placeholder: 'Số manifest' },
      render: (row) => row.manifestNo || '—',
      csv: (row) => row.manifestNo,
    },
    {
      key: 'hblNumber',
      header: 'HBL',
      filter: { kind: 'text', placeholder: 'Số HBL' },
      render: (row) => row.hblNumber || '—',
      csv: (row) => row.hblNumber,
    },
    {
      key: 'consigneeName',
      header: 'Chủ hàng',
      filter: { kind: 'text', placeholder: 'Chủ hàng' },
      render: (row) => row.consigneeName || '—',
      csv: (row) => row.consigneeName,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => MOVEMENT_ORDER_STATUS_LABELS[row.status],
      csv: (row) => MOVEMENT_ORDER_STATUS_LABELS[row.status],
    },
    {
      key: 'createdAt',
      header: 'Tạo lúc',
      sortKey: 'createdAt',
      render: (row) => formatVietnamDateTime(row.createdAt),
      csv: (row) => dateCsv(row.createdAt),
    },
    {
      key: 'expiresAt',
      header: 'Hết hạn',
      sortKey: 'expiresAt',
      render: (row) => {
        const overdue = movementOrderOverdue(row, now);
        return (
          <>
            {formatVietnamDateTime(row.expiresAt)}
            {overdue && (
              <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
                Quá hạn
              </span>
            )}
          </>
        );
      },
      csv: (row) => {
        if (!row.expiresAt) return '';
        const overdue = movementOrderOverdue(row, now);
        return overdue
          ? `${formatVietnamDateTime(row.expiresAt)} (Quá hạn)`
          : formatVietnamDateTime(row.expiresAt);
      },
    },
    {
      key: 'authorizedAt',
      header: 'Duyệt bởi',
      sortKey: 'authorizedAt',
      render: (row) => (
        <>
          <span>{row.authorizedByName || '—'}</span>
          {row.authorizedAt && (
            <span className="block text-slate-500">{formatVietnamDateTime(row.authorizedAt)}</span>
          )}
        </>
      ),
      csv: (row) =>
        [
          row.authorizedByName,
          row.authorizedAt ? formatVietnamDateTime(row.authorizedAt) : '',
        ]
          .filter(Boolean)
          .join(' - '),
    },
  ];
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 8 tests.

- [ ] **Step 5: Typecheck web**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`

Expected: exit 0.

- [ ] **Step 6: Checkpoint** (không commit).

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/movement-orders/movement-orders-table.tsx apps/web/src/components/movement-orders/movement-orders-table.test.tsx
```

Expected: 2 dòng `??`.

---

### Task 14: `MovementOrderDetail` — drawer Xem

**Files:**
- Create: `apps/web/src/components/movement-orders/MovementOrderDetail.tsx`
- Test: `apps/web/src/components/movement-orders/MovementOrderDetail.render.test.tsx`

Ghi chú: Component chỉ hiện nội dung `dl`; `RowDrawer` do `MovementOrdersView` bọc bên ngoài (Task 16). Không có lý do huỷ vì DB không có cột `cancel_reason` trên `MovementOrder` (xem mục GHI CHÚ ở cuối file).

- [ ] **Step 1: Viết test render (failing)**

```tsx
// apps/web/src/components/movement-orders/MovementOrderDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';
import { MovementOrderDetail } from './MovementOrderDetail';

const baseRow: MovementOrderRow = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  code: 'AAAAAAAA',
  status: 'DRAFT',
  containerVisitId: 'cv-1',
  containerNumber: 'MSCU1234567',
  manifestNo: 'MF001',
  mblNumber: 'MBL001',
  hblNumber: 'HBL001',
  consigneeName: 'Công ty ABC',
  createdAt: '2026-12-01T01:00:00.000Z',
  createdByName: 'Nguyễn Văn A',
  expiresAt: null,
  authorizedAt: null,
  authorizedByName: '',
};

test('detail hiển thị các trường cơ bản', () => {
  const html = renderToStaticMarkup(<MovementOrderDetail row={baseRow} />);
  assert.ok(html.includes('AAAAAAAA'), 'mã lệnh');
  assert.ok(html.includes('Nháp'), 'nhãn trạng thái DRAFT');
  assert.ok(html.includes('MSCU1234567'), 'số container');
  assert.ok(html.includes('MF001'), 'manifestNo');
  assert.ok(html.includes('MBL001'), 'mblNumber');
  assert.ok(html.includes('HBL001'), 'hblNumber');
  assert.ok(html.includes('Công ty ABC'), 'consigneeName');
  assert.ok(html.includes('Nguyễn Văn A'), 'createdByName');
  assert.ok(html.includes('01/12/2026 08:00'), 'createdAt Vietnam time UTC+7');
  assert.ok(!html.includes('Quá hạn'), 'không có badge quá hạn khi DRAFT không có hạn');
});

test('detail hiển thị badge Quá hạn khi AUTHORIZED và đã qua hạn', () => {
  const overdueRow: MovementOrderRow = {
    ...baseRow,
    status: 'AUTHORIZED',
    expiresAt: '2026-01-01T00:00:00.000Z',
    authorizedAt: '2026-01-01T01:30:00.000Z',
    authorizedByName: 'Trần Văn B',
  };
  // Date.now() tại thời điểm chạy test (2026-12-13) > 2026-01-01T00:00Z → overdue = true
  const html = renderToStaticMarkup(<MovementOrderDetail row={overdueRow} now={Date.now()} />);
  assert.ok(html.includes('Quá hạn'), 'badge quá hạn');
  assert.ok(html.includes('Đã duyệt'), 'nhãn AUTHORIZED');
  assert.ok(html.includes('Trần Văn B'), 'authorizedByName');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/movement-orders/MovementOrderDetail.render.test.tsx
```

Expected FAIL: `Cannot find module './MovementOrderDetail'`

- [ ] **Step 3: Cài đặt**

```tsx
// apps/web/src/components/movement-orders/MovementOrderDetail.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';
import { MOVEMENT_ORDER_STATUS_LABELS, movementOrderOverdue } from './movement-orders-table';

export function MovementOrderDetail({ row, now }: { row: MovementOrderRow; now?: number }) {
  const overdue = movementOrderOverdue(row, now);
  const fields: readonly { label: string; value: React.ReactNode }[] = [
    { label: 'Mã lệnh', value: <span className="font-mono font-bold">{row.code}</span> },
    {
      label: 'Trạng thái',
      value: (
        <>
          {MOVEMENT_ORDER_STATUS_LABELS[row.status]}
          {overdue && (
            <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
              Quá hạn
            </span>
          )}
        </>
      ),
    },
    { label: 'Container', value: <span className="font-mono">{row.containerNumber || '—'}</span> },
    { label: 'Manifest', value: row.manifestNo || '—' },
    { label: 'MBL', value: row.mblNumber || '—' },
    { label: 'HBL', value: row.hblNumber || '—' },
    { label: 'Chủ hàng', value: row.consigneeName || '—' },
    { label: 'Người tạo', value: row.createdByName || '—' },
    { label: 'Tạo lúc', value: formatVietnamDateTime(row.createdAt) },
    { label: 'Người duyệt', value: row.authorizedByName || '—' },
    { label: 'Duyệt lúc', value: formatVietnamDateTime(row.authorizedAt) },
    { label: 'Hạn lệnh', value: formatVietnamDateTime(row.expiresAt) },
  ];
  return (
    <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
      {fields.map(({ label, value }) => (
        <React.Fragment key={label}>
          <dt className="text-slate-500">{label}</dt>
          <dd className="font-medium text-slate-800">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 2 tests.

- [ ] **Step 5: Typecheck + lint**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`
Expected: exit 0.

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint src/components/movement-orders/MovementOrderDetail.tsx src/components/movement-orders/MovementOrderDetail.render.test.tsx`
Expected: không lỗi.

- [ ] **Step 6: Checkpoint (không commit)**

File đã đổi: `apps/web/src/components/movement-orders/MovementOrderDetail.tsx`, `MovementOrderDetail.render.test.tsx`

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/movement-orders/MovementOrderDetail.tsx apps/web/src/components/movement-orders/MovementOrderDetail.render.test.tsx
```

Expected: 2 dòng `?? apps/web/src/components/movement-orders/MovementOrderDetail.tsx` và `?? apps/web/src/components/movement-orders/MovementOrderDetail.render.test.tsx`.

---

### Task 15: `MovementOrderCreateForm` — form tạo trong drawer

**Files:**
- Create: `apps/web/src/components/movement-orders/MovementOrderCreateForm.tsx`
- Test: `apps/web/src/components/movement-orders/MovementOrderCreateForm.render.test.tsx`

Ghi chú: `RowDrawer` do `MovementOrdersView` bọc bên ngoài (Task 16). Component này chỉ chứa nội dung form. `eligibleMovementOrderVisits` là hàm thuần — được test trực tiếp không cần render.

- [ ] **Step 1: Viết test (failing)**

```tsx
// apps/web/src/components/movement-orders/MovementOrderCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import type { ContainerVisit } from '../../types';
import type { MovementOrder } from '../../types';
import { eligibleMovementOrderVisits, MovementOrderCreateForm, MOVEMENT_ORDER_CREATE_EMPTY } from './MovementOrderCreateForm';

// --- Hàm thuần ---

const pendingVisit = (id: string, containerNumber: string, manifestNo = '', hblNumber = ''): ContainerVisit =>
  ({
    id,
    state: 'PENDING',
    containerNumber,
    manifestNo,
    hblNumber,
    consigneeName: 'Chủ hàng X',
  }) as ContainerVisit;

const draftOrder = (containerVisitId: string): MovementOrder =>
  ({ id: 'o-1', containerVisitId, status: 'DRAFT' }) as MovementOrder;

const cancelledOrder = (containerVisitId: string): MovementOrder =>
  ({ id: 'o-2', containerVisitId, status: 'CANCELLED' }) as MovementOrder;

test('eligibleMovementOrderVisits giữ visit PENDING không có lệnh', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const result = eligibleMovementOrderVisits(visits, [], '');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, 'v1');
});

test('eligibleMovementOrderVisits loại visit có lệnh DRAFT', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const orders = [draftOrder('v1')];
  const result = eligibleMovementOrderVisits(visits, orders, '');
  assert.strictEqual(result.length, 0);
});

test('eligibleMovementOrderVisits loại visit có lệnh AUTHORIZED', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const orders = [{ ...draftOrder('v1'), status: 'AUTHORIZED' as const }];
  const result = eligibleMovementOrderVisits(visits, orders, '');
  assert.strictEqual(result.length, 0);
});

test('eligibleMovementOrderVisits giữ visit có lệnh CANCELLED', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const orders = [cancelledOrder('v1')];
  const result = eligibleMovementOrderVisits(visits, orders, '');
  assert.strictEqual(result.length, 1);
});

test('eligibleMovementOrderVisits loại visit state khác PENDING', () => {
  const visits = [{ ...pendingVisit('v1', 'MSCU0000001'), state: 'IN_YARD' as const }];
  const result = eligibleMovementOrderVisits(visits, [], '');
  assert.strictEqual(result.length, 0);
});

test('eligibleMovementOrderVisits tìm theo HBL không phân biệt hoa thường', () => {
  const visits = [
    pendingVisit('v1', 'MSCU0000001', 'MF001', 'hbl-abc'),
    pendingVisit('v2', 'MSCU0000002', 'MF002', 'HBL-XYZ'),
  ];
  const result = eligibleMovementOrderVisits(visits, [], 'HBL-abc');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, 'v1');
});

test('eligibleMovementOrderVisits tìm theo containerNumber không phân biệt hoa thường', () => {
  const visits = [
    pendingVisit('v1', 'MSCU0000001'),
    pendingVisit('v2', 'TEMU1234567'),
  ];
  const result = eligibleMovementOrderVisits(visits, [], 'mscu');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, 'v1');
});

// --- Render ---

const makeContext = (
  containerVisits: ContainerVisit[],
  movementOrders: MovementOrder[] = [],
): AppContextType =>
  ({
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes: ['movement_order.create'] },
    containerVisits,
    movementOrders,
    createMovementOrder: async () => ({ success: true, message: 'OK' }),
    consignees: [],
  }) as unknown as AppContextType;

test('form hiển thị danh sách ứng viên', () => {
  const visits: ContainerVisit[] = [
    pendingVisit('v1', 'MSCU1234567', 'MF001', 'HBL001'),
    pendingVisit('v2', 'TEMU7654321', 'MF002', 'HBL002'),
  ];
  const html = renderToStaticMarkup(
    <AppContext.Provider value={makeContext(visits)}>
      <MovementOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
  assert.ok(html.includes('MSCU1234567'), 'visit 1');
  assert.ok(html.includes('TEMU7654321'), 'visit 2');
  assert.ok(html.includes('Tìm container, manifest, HBL'), 'label tìm kiếm');
  assert.ok(!html.includes(MOVEMENT_ORDER_CREATE_EMPTY), 'không có thông báo rỗng');
});

test('form hiển thị thông báo rỗng khi không có ứng viên', () => {
  const html = renderToStaticMarkup(
    <AppContext.Provider value={makeContext([])}>
      <MovementOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
  assert.ok(html.includes(MOVEMENT_ORDER_CREATE_EMPTY), 'thông báo rỗng');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/movement-orders/MovementOrderCreateForm.render.test.tsx
```

Expected FAIL: `Cannot find module './MovementOrderCreateForm'`

- [ ] **Step 3: Cài đặt**

```tsx
// apps/web/src/components/movement-orders/MovementOrderCreateForm.tsx
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { ContainerVisit, MovementOrder } from '../../types';
import { CommandNotice, useCommandAction } from '../useCommandAction';

export const MOVEMENT_ORDER_CREATE_EMPTY = 'Không có container nào đủ điều kiện tạo lệnh.';

/** Trả danh sách visit PENDING chưa có lệnh đang hoạt động (status ≠ CANCELLED). */
export function eligibleMovementOrderVisits(
  containerVisits: readonly ContainerVisit[],
  movementOrders: readonly MovementOrder[],
  search: string,
): ContainerVisit[] {
  const s = search.trim().toLowerCase();
  return containerVisits.filter((visit) => {
    if (visit.state !== 'PENDING') return false;
    if (movementOrders.some((o) => o.containerVisitId === visit.id && o.status !== 'CANCELLED'))
      return false;
    if (!s) return true;
    return (
      visit.containerNumber.toLowerCase().includes(s) ||
      visit.manifestNo.toLowerCase().includes(s) ||
      visit.hblNumber.toLowerCase().includes(s)
    );
  });
}

export interface MovementOrderCreateFormProps {
  onCreated: (containerNumber: string) => void;
  onCancel: () => void;
}

export function MovementOrderCreateForm({ onCreated, onCancel }: MovementOrderCreateFormProps) {
  const { containerVisits, movementOrders, createMovementOrder } = useApp();
  const action = useCommandAction();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const eligible = eligibleMovementOrderVisits(containerVisits, movementOrders, search);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedId || action.pending) return;
    const visit = containerVisits.find((v) => v.id === selectedId);
    if (!visit) return;
    const result = await action.run(() => createMovementOrder(selectedId));
    if (result?.success) {
      onCreated(visit.containerNumber);
    }
    // Lỗi: action.notice chứa thông báo; form giữ nguyên.
  };

  return (
    <form noValidate onSubmit={(event) => void handleCreate(event)} className="space-y-3 text-sm">
      <CommandNotice notice={action.notice} />
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1">
          Tìm container, manifest, HBL
        </label>
        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
          placeholder="Tìm container, manifest, HBL"
        />
      </div>
      <fieldset disabled={action.pending} className="space-y-1">
        {eligible.length === 0 ? (
          <p className="text-sm text-slate-500">{MOVEMENT_ORDER_CREATE_EMPTY}</p>
        ) : (
          eligible.map((visit) => (
            <label
              key={visit.id}
              className="flex cursor-pointer items-start gap-2 rounded border border-slate-200 p-2 text-sm hover:bg-slate-50"
            >
              <input
                type="radio"
                name="movement-order-visit"
                value={visit.id}
                checked={selectedId === visit.id}
                onChange={() => setSelectedId(visit.id)}
                className="mt-0.5 shrink-0"
              />
              <span className="min-w-0">
                <span className="font-mono font-semibold">{visit.containerNumber}</span>
                {visit.manifestNo && (
                  <span className="ml-2 text-slate-500">manifest {visit.manifestNo}</span>
                )}
                {visit.hblNumber && (
                  <span className="ml-2 text-slate-500">HBL {visit.hblNumber}</span>
                )}
                {visit.consigneeName && (
                  <span className="ml-2 text-slate-500">{visit.consigneeName}</span>
                )}
              </span>
            </label>
          ))
        )}
      </fieldset>
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={action.pending}
          className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40"
        >
          Huỷ
        </button>
        <button
          type="submit"
          disabled={action.pending || !selectedId}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {action.pending ? 'Đang tạo…' : 'Tạo'}
        </button>
      </div>
    </form>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 9 tests.

- [ ] **Step 5: Typecheck + lint**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`
Expected: exit 0.

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint src/components/movement-orders/MovementOrderCreateForm.tsx src/components/movement-orders/MovementOrderCreateForm.render.test.tsx`
Expected: không lỗi.

- [ ] **Step 6: Checkpoint (không commit)**

File đã đổi: `apps/web/src/components/movement-orders/MovementOrderCreateForm.tsx`, `MovementOrderCreateForm.render.test.tsx`

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/movement-orders/MovementOrderCreateForm.tsx apps/web/src/components/movement-orders/MovementOrderCreateForm.render.test.tsx
```

Expected: 2 dòng `?? ...`.

---

### Task 16: Viết lại `MovementOrdersView`

**Files:**
- Modify (thay toàn bộ): `apps/web/src/components/MovementOrdersView.tsx`
- Test: `apps/web/src/components/MovementOrdersView.render.test.tsx`

Ghi chú: File hiện tại dùng `window.prompt`/`window.confirm`/`window.alert`, `useViewQueryState`, hộp hổ phách, đọc `movementOrders` từ AppContext để vẽ bảng. Tất cả bị bỏ. File mới dùng `useTableQuery` + `DenseTable` + `ConfirmDialog` theo đúng mẫu `TruckVisitsView.tsx`.

- [ ] **Step 1: Viết test render (failing)**

```tsx
// apps/web/src/components/MovementOrdersView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { MovementOrdersView } from './MovementOrdersView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes },
    containerVisits: [],
    movementOrders: [],
    authorizeMovementOrder: async () => ({ success: true, message: '' }),
    cancelMovementOrder: async () => ({ success: true, message: '' }),
    createMovementOrder: async () => ({ success: true, message: '' }),
    consignees: [],
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <MovementOrdersView onNavigate={() => undefined} />
    </AppContext.Provider>,
  );
}

test('trang Lệnh di chuyển có khung bảng chung', () => {
  const html = render(['movement_order.read', 'movement_order.create']);
  assert.ok(html.includes('Lệnh di chuyển'), 'tiêu đề');
  assert.ok(html.includes('+ Tạo lệnh'), 'nút Tạo lệnh');
  assert.ok(html.includes('Xuất CSV'), 'nút Xuất CSV');
  for (const tab of ['Nháp', 'Đã duyệt', 'Hết hạn', 'Đã huỷ', 'Tất cả']) {
    assert.ok(html.includes(tab), `tab trạng thái ${tab}`);
  }
  assert.ok(html.includes('Danh sách lệnh di chuyển'), 'caption bảng');
});

test('người dùng chỉ đọc không thấy nút Tạo lệnh', () => {
  const html = render(['movement_order.read']);
  assert.ok(!html.includes('+ Tạo lệnh'), 'không có nút tạo');
  assert.ok(html.includes('Xuất CSV'), 'vẫn có xuất CSV');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/MovementOrdersView.render.test.tsx
```

Expected FAIL: `AssertionError [ERR_ASSERTION]: 'Lệnh di chuyển'` — view hiện tại có tiêu đề "Movement Order — Lệnh cho phép..." không khớp substring, và không có tab "Nháp".

- [ ] **Step 3: Cài đặt — Toàn bộ file `MovementOrdersView.tsx` mới**

```tsx
// apps/web/src/components/MovementOrdersView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Route } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavTabId } from '../navigation-modules';
import { fetchMovementOrderPage } from '../services/api/movement-orders.service';
import type { MovementOrderRow } from '../services/mappers/movement-order-row.mapper';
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
import { futureDateTimeError } from '../lib/order-deadline';
import { vietnamDateTimeInput, vietnamDateTimeToIso } from '../lib/time';
import {
  MOVEMENT_ORDER_ACTION_LABELS,
  movementOrderActions,
  type MovementOrderActionKind,
} from './movement-orders/movement-order-actions';
import { MovementOrderCreateForm } from './movement-orders/MovementOrderCreateForm';
import { MovementOrderDetail } from './movement-orders/MovementOrderDetail';
import {
  MOVEMENT_ORDERS_TABLE,
  MOVEMENT_ORDER_STATUS_OPTIONS,
  movementOrderColumns,
  movementOrderRowTone,
  normalizeMovementOrderFilter,
} from './movement-orders/movement-orders-table';

type Drawer = { kind: 'create' } | { kind: 'view'; row: MovementOrderRow };

interface PendingConfirm {
  kind: 'authorize' | 'cancel';
  row: MovementOrderRow;
}

type Notice = Pick<TableNoticeProps, 'tone' | 'message' | 'action'>;

export interface MovementOrdersViewProps {
  onNavigate?: (tab: NavTabId, contextId?: string) => void;
  targetVisitId?: string;
}

export function MovementOrdersView({ onNavigate, targetVisitId }: MovementOrdersViewProps) {
  const { currentUser, containerVisits, authorizeMovementOrder, cancelMovementOrder } = useApp();
  const table = useTableQuery(MOVEMENT_ORDERS_TABLE, fetchMovementOrderPage);
  const { patchState, reload } = table;
  const columns = useMemo(() => movementOrderColumns(), []);
  const canCreate = hasWebPermission(currentUser, 'movement_order.create');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const consumedTarget = useRef<string | undefined>(undefined);
  const closeNotice = useCallback(() => setNotice(null), []);

  // spec §2.2: targetVisitId → tìm containerNumber trong AppContext → patchState một lần
  useEffect(() => {
    if (!targetVisitId || consumedTarget.current === targetVisitId) return;
    const visit = containerVisits.find((v) => v.id === targetVisitId);
    if (!visit) return; // AppContext chưa tải xong, chưa đánh dấu để thử lại
    consumedTarget.current = targetVisitId;
    patchState({ status: '', filters: { containerNumber: visit.containerNumber } });
  }, [targetVisitId, containerVisits, patchState]);

  const actionFor = (
    kind: MovementOrderActionKind,
    row: MovementOrderRow,
  ): Pick<RowActionItem, 'onSelect' | 'tone'> => {
    if (kind === 'authorize') return { onSelect: () => setConfirm({ kind: 'authorize', row }) };
    if (kind === 'cancel') return { tone: 'danger', onSelect: () => setConfirm({ kind: 'cancel', row }) };
    if (kind === 'truck-visit')
      return { onSelect: () => onNavigate?.('truck-visits', row.containerVisitId) };
    return { onSelect: () => setDrawer({ kind: 'view', row }) };
  };

  const rowActions = (row: MovementOrderRow): RowActionItem[] =>
    movementOrderActions(row, currentUser).map((kind) => ({
      key: kind,
      label: MOVEMENT_ORDER_ACTION_LABELS[kind],
      ...actionFor(kind, row),
    }));

  const runConfirm = async (value: string) => {
    if (!confirm || confirmPending) return;
    const { kind, row } = confirm;
    setConfirmPending(true);
    try {
      const result =
        kind === 'authorize'
          ? await authorizeMovementOrder(row.id, vietnamDateTimeToIso(value) ?? undefined)
          : await cancelMovementOrder(row.id, value);
      setNotice(
        result.success
          ? {
              tone: 'success',
              message:
                kind === 'authorize'
                  ? `Đã duyệt lệnh ${row.code}.`
                  : `Đã huỷ lệnh ${row.code}.`,
            }
          : { tone: 'error', message: result.message },
      );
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
        fetchMovementOrderPage,
        toApiParams(MOVEMENT_ORDERS_TABLE, table.state),
      );
      downloadCsv(csvFileName('movement-orders'), toCsv(csvColumnsOf(columns), rows));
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
          <Route className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lệnh di chuyển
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
          {canCreate && (
            <button
              type="button"
              onClick={() => setDrawer({ kind: 'create' })}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              + Tạo lệnh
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
        label="Trạng thái lệnh di chuyển"
        options={MOVEMENT_ORDER_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách lệnh di chuyển"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => movementOrderRowTone(row)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(k, v) => table.setFilter(k, normalizeMovementOrderFilter(k, v))}
        onClearFilters={() => patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có lệnh di chuyển nào khớp bộ lọc."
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
        <RowDrawer title="Tạo lệnh di chuyển" onClose={() => setDrawer(null)}>
          <MovementOrderCreateForm
            onCreated={(containerNumber) => {
              setDrawer(null);
              setNotice({
                tone: 'success',
                message: `Đã tạo lệnh cho container ${containerNumber}.`,
              });
              table.reload();
            }}
            onCancel={() => setDrawer(null)}
          />
        </RowDrawer>
      )}

      {drawer?.kind === 'view' && (
        <RowDrawer title={`Lệnh ${drawer.row.code}`} onClose={() => setDrawer(null)}>
          <MovementOrderDetail row={drawer.row} />
        </RowDrawer>
      )}

      {confirm?.kind === 'authorize' && (
        <ConfirmDialog
          title={`Duyệt lệnh ${confirm.row.code}?`}
          message={`Container ${confirm.row.containerNumber}. Sau khi duyệt có thể tạo chuyến xe.`}
          confirmLabel="Duyệt"
          input={{
            label: 'Hạn lệnh',
            type: 'datetime-local',
            required: true,
            initialValue: vietnamDateTimeInput(Date.now() + 24 * 60 * 60 * 1000),
            validate: (v) => futureDateTimeError(v),
          }}
          pending={confirmPending}
          onConfirm={(value) => void runConfirm(value)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm?.kind === 'cancel' && (
        <ConfirmDialog
          title={`Huỷ lệnh ${confirm.row.code}?`}
          message="Lệnh đã huỷ không thể khôi phục."
          confirmLabel="Huỷ lệnh"
          tone="danger"
          input={{ label: 'Lý do huỷ', required: true, multiline: true, maxLength: 255 }}
          pending={confirmPending}
          onConfirm={(value) => void runConfirm(value)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 2 tests.

- [ ] **Step 5: Chạy toàn bộ web test để chắc không vỡ test cũ**

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx"
```

Expected: `fail 0` (tăng so với mốc Task 0 vì các test mới của đợt này đã được thêm vào).

- [ ] **Step 6: Typecheck + lint**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`
Expected: exit 0.

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint src/components/MovementOrdersView.tsx src/components/MovementOrdersView.render.test.tsx`
Expected: không lỗi.

- [ ] **Step 7: Kiểm tra không còn window.prompt/confirm/alert**

Run:
```bash
grep -n "window\.prompt\|window\.confirm\|window\.alert" "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web/src/components/MovementOrdersView.tsx"
```

Expected: không có kết quả (exit 0, 0 dòng).

- [ ] **Step 8: Checkpoint (không commit)**

File đã đổi: `apps/web/src/components/MovementOrdersView.tsx`, `apps/web/src/components/MovementOrdersView.render.test.tsx`

Run:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/MovementOrdersView.tsx apps/web/src/components/MovementOrdersView.render.test.tsx
```

Expected: `M  apps/web/src/components/MovementOrdersView.tsx` (đã sửa file tracked) và `?? apps/web/src/components/MovementOrdersView.render.test.tsx` (file mới).

---

### Task 17: Mapper dòng + service đọc danh sách Lệnh xuất hàng

**Files:**
- Create: `apps/web/src/services/mappers/release-order-row.mapper.ts`
- Modify: `apps/web/src/services/api/release-orders.service.ts`
- Test: `apps/web/src/services/mappers/release-order-row.mapper.test.ts`

Ghi chú:
- `RELEASE_ORDER_INCLUDE` của API (đọc từ `release-order.service.ts`) bao gồm: `consignee { id, name }`, `authorizedBy { id, name }`, `items[].containerVisit { id, container { containerNumber } }`. Mapper đọc `consignee.name` trực tiếp — không dùng trường `consigneeName` phẳng (sửa lỗi UUID hiển thị).
- Các hàm cũ của `releaseOrdersService` (findMany, findById, create, authorize, cancel) giữ nguyên — còn được dùng bởi `ReleaseOrdersView.tsx`, `GateSchedulingView.tsx`, `portal.service.ts`.
- Không tạo test riêng cho service vì pattern truck-visits không có file test cho service layer (chỉ test mapper và typecheck).

- [ ] **Step 1: Viết test fail cho `release-order-row.mapper`**

```ts
// apps/web/src/services/mappers/release-order-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapReleaseOrderRow } from './release-order-row.mapper';

const baseRecord = {
  id: 'ro-00000001-0000-0000-0000-000000000001',
  referenceNumber: 'REF-2026-001',
  status: 'PENDING',
  siteId: 'site-1',
  consigneeId: 'csg-00000001',
  consignee: { id: 'csg-00000001', name: 'Công ty ABC' },
  authorizedBy: null,
  authorizedAt: null,
  validUntil: null,
  notes: 'Ghi chú test',
  createdAt: '2026-12-13T00:00:00.000Z',
  items: [
    {
      id: 'item-1',
      releaseOrderId: 'ro-00000001',
      containerNumber: 'MSCU1234565',
      containerVisitId: null,
      status: 'PENDING',
      containerVisit: null,
    },
    {
      id: 'item-2',
      releaseOrderId: 'ro-00000001',
      containerNumber: null,
      containerVisitId: 'cv-1',
      status: 'MATCHED',
      containerVisit: { id: 'cv-1', container: { containerNumber: 'TGHU0123457' } },
    },
    {
      id: 'item-3',
      releaseOrderId: 'ro-00000001',
      containerNumber: null,
      containerVisitId: null,
      status: 'CANCELLED',
      containerVisit: null,
    },
  ],
  _count: { items: 3 },
};

test('maps a release order record to a flat row', () => {
  const row = mapReleaseOrderRow(baseRecord);
  assert.deepEqual(row, {
    id: 'ro-00000001-0000-0000-0000-000000000001',
    reference: 'REF-2026-001',
    referenceNumber: 'REF-2026-001',
    status: 'PENDING',
    consigneeId: 'csg-00000001',
    consigneeName: 'Công ty ABC',
    validUntil: null,
    notes: 'Ghi chú test',
    authorizedAt: null,
    authorizedByName: '',
    createdAt: '2026-12-13T00:00:00.000Z',
    items: [
      { id: 'item-1', containerNumber: 'MSCU1234565', status: 'PENDING' },
      { id: 'item-2', containerNumber: 'TGHU0123457', status: 'MATCHED' },
      { id: 'item-3', containerNumber: '', status: 'CANCELLED' },
    ],
    matchedCount: 1,
    itemCount: 3,
    containerNumbers: ['MSCU1234565', 'TGHU0123457'],
  });
});

test('reference falls back to id.slice(0, 8).toUpperCase() when referenceNumber is absent', () => {
  const row = mapReleaseOrderRow({
    id: 'abcdef01-0000-0000-0000-000000000001',
    consignee: null,
    authorizedBy: null,
    items: [],
    createdAt: '2026-12-13T00:00:00.000Z',
  });
  assert.equal(row.reference, 'ABCDEF01');
  assert.equal(row.referenceNumber, '');
});

test('consigneeName comes from consignee.name, not flat field', () => {
  const row = mapReleaseOrderRow({
    ...baseRecord,
    consignee: { id: 'csg-x', name: 'Tên đúng' },
  });
  assert.equal(row.consigneeName, 'Tên đúng');
});

test('authorizedByName and authorizedAt are mapped from nested authorizedBy and scalar field', () => {
  const row = mapReleaseOrderRow({
    ...baseRecord,
    authorizedBy: { id: 'usr-1', name: 'Người duyệt' },
    authorizedAt: '2026-12-13T07:00:00.000Z',
  });
  assert.equal(row.authorizedByName, 'Người duyệt');
  assert.equal(row.authorizedAt, '2026-12-13T07:00:00.000Z');
});

test('falls back for unknown status and missing fields', () => {
  const row = mapReleaseOrderRow({
    id: 'ro-2',
    status: 'UNKNOWN_STATUS',
    consignee: null,
    authorizedBy: null,
    items: [{ id: 'i-1', status: 'SOMETHING_ELSE', containerNumber: null, containerVisit: null }],
    createdAt: '2026-12-13T00:00:00.000Z',
  });
  assert.equal(row.status, 'PENDING');
  assert.equal(row.items[0].status, 'PENDING');
  assert.equal(row.consigneeName, '');
  assert.equal(row.authorizedByName, '');
  assert.equal(row.validUntil, null);
  assert.deepEqual(row.containerNumbers, []);
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/services/mappers/release-order-row.mapper.test.ts`

Expected: FAIL — `Cannot find module './release-order-row.mapper'`

- [ ] **Step 3: Cài đặt `release-order-row.mapper.ts`**

```ts
// apps/web/src/services/mappers/release-order-row.mapper.ts
import type { ReleaseOrderStatus } from '../../types';
import { asEnum, asOptionalString, asRecord, asRecords, asString } from './api-response.mapper';

export const RELEASE_ORDER_STATUSES = [
  'PENDING',
  'AUTHORIZED',
  'FULFILLED',
  'CANCELLED',
] as const satisfies readonly ReleaseOrderStatus[];

export type ReleaseOrderItemStatus = 'PENDING' | 'MATCHED' | 'CANCELLED';

const RELEASE_ORDER_ITEM_STATUSES = [
  'PENDING',
  'MATCHED',
  'CANCELLED',
] as const satisfies readonly ReleaseOrderItemStatus[];

export interface ReleaseOrderItemRow {
  id: string;
  containerNumber: string;
  status: ReleaseOrderItemStatus;
}

export interface ReleaseOrderRow {
  id: string;
  reference: string;
  referenceNumber: string;
  status: ReleaseOrderStatus;
  consigneeId: string;
  consigneeName: string;
  validUntil: string | null;
  notes: string;
  authorizedAt: string | null;
  authorizedByName: string;
  createdAt: string;
  items: ReleaseOrderItemRow[];
  matchedCount: number;
  itemCount: number;
  containerNumbers: string[];
}

export function mapReleaseOrderRow(record: Record<string, unknown>): ReleaseOrderRow {
  const consignee = asRecord(record.consignee);
  const authorizedBy = asRecord(record.authorizedBy);
  const id = asString(record.id);
  const referenceNumber = asString(record.referenceNumber);
  const reference = referenceNumber || id.slice(0, 8).toUpperCase();

  const items: ReleaseOrderItemRow[] = asRecords(record.items).map((item) => {
    const containerVisit = asRecord(item.containerVisit);
    const containerNumber =
      asString(item.containerNumber) ||
      asString(asRecord(containerVisit.container).containerNumber);
    return {
      id: asString(item.id),
      containerNumber,
      status: asEnum(item.status, RELEASE_ORDER_ITEM_STATUSES, 'PENDING'),
    };
  });

  const matchedCount = items.filter((item) => item.status === 'MATCHED').length;
  const containerNumbers = items.map((item) => item.containerNumber).filter((n) => n !== '');

  return {
    id,
    reference,
    referenceNumber,
    status: asEnum(record.status, RELEASE_ORDER_STATUSES, 'PENDING'),
    consigneeId: asString(record.consigneeId, asString(consignee.id)),
    consigneeName: asString(consignee.name),
    validUntil: asOptionalString(record.validUntil) ?? null,
    notes: asString(record.notes),
    authorizedAt: asOptionalString(record.authorizedAt) ?? null,
    authorizedByName: asString(authorizedBy.name),
    createdAt: asString(record.createdAt),
    items,
    matchedCount,
    itemCount: items.length,
    containerNumbers,
  };
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2. Expected: PASS, 5 tests.

- [ ] **Step 5: Sửa `release-orders.service.ts`** — toàn bộ file mới (thêm import, mở rộng type, thêm 2 hàm cuối)

**Old (toàn bộ file gốc 74 dòng):**

```ts
import { apiClient } from './client';
import type { PaginationParams } from './dto';

export type ReleaseOrderStatus = 'PENDING' | 'AUTHORIZED' | 'FULFILLED' | 'CANCELLED';

export interface ReleaseOrderItem {
  id: string;
  releaseOrderId: string;
  containerNumber?: string;
  containerVisitId?: string;
  status: 'PENDING' | 'MATCHED';
}

export interface ReleaseOrder {
  id: string;
  siteId: string;
  consigneeId: string;
  consigneeName?: string;
  referenceNumber?: string;
  status: ReleaseOrderStatus;
  validUntil?: string;
  notes?: string;
  items: ReleaseOrderItem[];
  authorizedById?: string;
  authorizedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QueryReleaseOrdersParams extends PaginationParams {
  status?: ReleaseOrderStatus;
  consigneeId?: string;
  referenceNumber?: string;
}

export interface CreateReleaseOrderPayload {
  consigneeId: string;
  referenceNumber?: string;
  validUntil?: string;
  notes?: string;
  items?: Array<{ containerNumber?: string; containerVisitId?: string }>;
}

export interface PagedReleaseOrders {
  data: ReleaseOrder[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export const releaseOrdersService = {
  async findMany(params?: QueryReleaseOrdersParams): Promise<PagedReleaseOrders> {
    return apiClient.get<PagedReleaseOrders>('/release-orders', { params });
  },

  async findById(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.get<{ data: ReleaseOrder }>(`/release-orders/${id}`);
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async create(payload: CreateReleaseOrderPayload): Promise<ReleaseOrder> {
    const res = await apiClient.post<{ data: ReleaseOrder }>('/release-orders', payload);
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async authorize(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.request<{ data: ReleaseOrder }>({ method: 'PUT', url: `/release-orders/${id}/authorize` });
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async cancel(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.request<{ data: ReleaseOrder }>({ method: 'PUT', url: `/release-orders/${id}/cancel` });
    return (res as unknown as { data: ReleaseOrder }).data;
  },
};
```

**New (toàn bộ file mới):**

```ts
// apps/web/src/services/api/release-orders.service.ts
import { apiClient } from './client';
import type { PaginationParams } from './dto';
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapReleaseOrderRow, type ReleaseOrderRow } from '../mappers/release-order-row.mapper';
import { asRecord } from '../mappers/api-response.mapper';

export type ReleaseOrderStatus = 'PENDING' | 'AUTHORIZED' | 'FULFILLED' | 'CANCELLED';

export interface ReleaseOrderItem {
  id: string;
  releaseOrderId: string;
  containerNumber?: string;
  containerVisitId?: string;
  status: 'PENDING' | 'MATCHED' | 'CANCELLED';
}

export interface ReleaseOrder {
  id: string;
  siteId: string;
  consigneeId: string;
  consigneeName?: string;
  referenceNumber?: string;
  status: ReleaseOrderStatus;
  validUntil?: string;
  notes?: string;
  items: ReleaseOrderItem[];
  authorizedById?: string;
  authorizedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QueryReleaseOrdersParams extends PaginationParams {
  status?: ReleaseOrderStatus;
  consigneeId?: string;
  referenceNumber?: string;
  containerNumber?: string;
  sortBy?: 'createdAt' | 'validUntil' | 'authorizedAt' | 'referenceNumber';
  sortOrder?: 'asc' | 'desc';
}

export interface CreateReleaseOrderPayload {
  consigneeId: string;
  referenceNumber?: string;
  validUntil?: string;
  notes?: string;
  items?: Array<{ containerNumber?: string; containerVisitId?: string }>;
}

export interface PagedReleaseOrders {
  data: ReleaseOrder[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    statusCounts?: Record<string, number>;
  };
}

export const releaseOrdersService = {
  async findMany(params?: QueryReleaseOrdersParams): Promise<PagedReleaseOrders> {
    return apiClient.get<PagedReleaseOrders>('/release-orders', { params });
  },

  async findById(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.get<{ data: ReleaseOrder }>(`/release-orders/${id}`);
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async create(payload: CreateReleaseOrderPayload): Promise<ReleaseOrder> {
    const res = await apiClient.post<{ data: ReleaseOrder }>('/release-orders', payload);
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async authorize(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.request<{ data: ReleaseOrder }>({
      method: 'PUT',
      url: `/release-orders/${id}/authorize`,
    });
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async cancel(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.request<{ data: ReleaseOrder }>({
      method: 'PUT',
      url: `/release-orders/${id}/cancel`,
    });
    return (res as unknown as { data: ReleaseOrder }).data;
  },
};

/** Read path only. Maps the list envelope through the row mapper. */
export function fetchReleaseOrderPage(params: TableApiParams): Promise<TablePage<ReleaseOrderRow>> {
  return apiClient
    .get<unknown>('/release-orders', { params })
    .then((body) => mapTablePage(body, mapReleaseOrderRow));
}

/** Fetches a single order by id and maps it to a ReleaseOrderRow. */
export async function fetchReleaseOrderRow(id: string): Promise<ReleaseOrderRow> {
  const order = await releaseOrdersService.findById(id);
  return mapReleaseOrderRow(asRecord(order));
}
```

- [ ] **Step 6: Typecheck web**

Run: `cd "$WT" && pnpm --filter @icd/web typecheck`

Expected: exit 0.

- [ ] **Step 7: Checkpoint (không commit)**

Run:
```
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/services/mappers/release-order-row.mapper.ts apps/web/src/services/mappers/release-order-row.mapper.test.ts apps/web/src/services/api/release-orders.service.ts
```

Expected:
```
A  apps/web/src/services/mappers/release-order-row.mapper.ts
A  apps/web/src/services/mappers/release-order-row.mapper.test.ts
M  apps/web/src/services/api/release-orders.service.ts
```

---

### Task 18: Nút thao tác Lệnh xuất hàng (`releaseOrderActions`)

**Files:**
- Create: `apps/web/src/components/release-orders/release-order-actions.ts`
- Test: `apps/web/src/components/release-orders/release-order-actions.test.ts`

Ghi chú:
- Thư mục `apps/web/src/components/release-orders/` chưa tồn tại — tạo mới.
- `cancel` được bảo vệ bởi `release_order.authorize` (không phải `release_order.cancel`) — khớp với `write-permissions.ts` và hành vi hiện tại của `ReleaseOrdersView.tsx`.
- `RELEASE_ORDER_ACTIVE_STATUSES` đặt ở đây để `release-orders-table.tsx` (Task 19) import lại, tránh vòng import actions↔table.

- [ ] **Step 1: Viết test fail**

```ts
// apps/web/src/components/release-orders/release-order-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RELEASE_ORDER_ACTION_LABELS,
  RELEASE_ORDER_ACTIVE_STATUSES,
  releaseOrderActions,
} from './release-order-actions';

const user = (...permissionCodes: string[]) => ({ permissionCodes });

test('PENDING: authorize + cancel cần release_order.authorize; view cần release_order.read', () => {
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, user('*')), ['authorize', 'cancel', 'view']);
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, user('release_order.authorize')), ['authorize', 'cancel']);
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, user('release_order.read')), ['view']);
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, {}), []);
});

test('AUTHORIZED: chỉ cancel và view; authorize không còn hiện', () => {
  assert.deepEqual(releaseOrderActions({ status: 'AUTHORIZED' }, user('*')), ['cancel', 'view']);
  assert.deepEqual(releaseOrderActions({ status: 'AUTHORIZED' }, user('release_order.authorize')), ['cancel']);
  assert.deepEqual(releaseOrderActions({ status: 'AUTHORIZED' }, user('release_order.read')), ['view']);
});

test('FULFILLED và CANCELLED: chỉ view', () => {
  assert.deepEqual(releaseOrderActions({ status: 'FULFILLED' }, user('*')), ['view']);
  assert.deepEqual(releaseOrderActions({ status: 'CANCELLED' }, user('*')), ['view']);
  assert.deepEqual(releaseOrderActions({ status: 'FULFILLED' }, {}), []);
});

test('mọi action đều có nhãn tiếng Việt', () => {
  assert.deepEqual(RELEASE_ORDER_ACTION_LABELS, {
    authorize: 'Duyệt',
    cancel: 'Huỷ',
    view: 'Xem',
  });
});

test('RELEASE_ORDER_ACTIVE_STATUSES chứa đúng PENDING và AUTHORIZED', () => {
  assert.deepEqual([...RELEASE_ORDER_ACTIVE_STATUSES], ['PENDING', 'AUTHORIZED']);
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/release-orders/release-order-actions.test.ts`

Expected: FAIL — `Cannot find module './release-order-actions'`

- [ ] **Step 3: Cài đặt `release-order-actions.ts`**

```ts
// apps/web/src/components/release-orders/release-order-actions.ts
import type { ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { hasWebPermission } from '../../services/permissions';

export type ReleaseOrderActionKind = 'authorize' | 'cancel' | 'view';

export const RELEASE_ORDER_ACTION_LABELS: Record<ReleaseOrderActionKind, string> = {
  authorize: 'Duyệt',
  cancel: 'Huỷ',
  view: 'Xem',
};

export const RELEASE_ORDER_ACTIVE_STATUSES = ['PENDING', 'AUTHORIZED'] as const;

/** Các nút thao tác hiện trên dòng, theo thứ tự hiển thị (spec §5.3). */
export function releaseOrderActions(
  row: Pick<ReleaseOrderRow, 'status'>,
  user: { permissionCodes?: string[] },
): ReleaseOrderActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: ReleaseOrderActionKind[] = [];
  if (row.status === 'PENDING') {
    if (can('release_order.authorize')) actions.push('authorize');
  }
  if (row.status === 'PENDING' || row.status === 'AUTHORIZED') {
    if (can('release_order.authorize')) actions.push('cancel');
  }
  if (can('release_order.read')) actions.push('view');
  return actions;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2. Expected: PASS, 5 tests.

- [ ] **Step 5: Checkpoint (không commit)**

Run:
```
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/release-orders/release-order-actions.ts apps/web/src/components/release-orders/release-order-actions.test.ts
```

Expected:
```
A  apps/web/src/components/release-orders/release-order-actions.ts
A  apps/web/src/components/release-orders/release-order-actions.test.ts
```

---

### Task 19: Cấu hình bảng + cột Lệnh xuất hàng

**Files:**
- Create: `apps/web/src/components/release-orders/release-orders-table.tsx`
- Test: `apps/web/src/components/release-orders/release-orders-table.test.tsx`

Ghi chú:
- `filterKeys` cố định có `'consigneeId'` (để API whitelist luôn hoạt động). Cột `consigneeId` chỉ render khi `showConsignee: true`. Test thứ tự `filterKeys` phải dùng `showConsignee: true`; test riêng `showConsignee: false` kiểm không có cột.
- `releaseOrderOverdue` phụ thuộc `isOverdue` từ `lib/order-deadline.ts` (Task 9) và `RELEASE_ORDER_ACTIVE_STATUSES` từ Task 18 — cả hai phải đã được thực hiện trước Task 19.
- `rowToneFor('PENDING') === 'waiting'` và `rowToneFor('AUTHORIZED') === 'active'` yêu cầu Task 7 đã thêm vào `STATUS_TONE`.

- [ ] **Step 1: Viết test fail**

```tsx
// apps/web/src/components/release-orders/release-orders-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { defaultTableState } from '../data-table/table-query';
import {
  RELEASE_ORDERS_TABLE,
  RELEASE_ORDER_STATUS_OPTIONS,
  normalizeReleaseOrderFilter,
  releaseOrderColumns,
  releaseOrderOverdue,
  releaseOrderRowTone,
} from './release-orders-table';

const now = new Date('2026-12-13T10:00:00Z').getTime();
const pastDate = '2026-12-12T00:00:00.000Z';

const baseRow: ReleaseOrderRow = {
  id: 'ro-1',
  reference: 'REF-001',
  referenceNumber: 'REF-001',
  status: 'PENDING',
  consigneeId: 'csg-1',
  consigneeName: 'Công ty ABC',
  validUntil: null,
  notes: '',
  authorizedAt: null,
  authorizedByName: '',
  createdAt: '2026-12-13T00:00:00.000Z',
  items: [],
  matchedCount: 0,
  itemCount: 0,
  containerNumbers: ['MSCU1234565'],
};

const consignees = [{ id: 'csg-1', name: 'Công ty ABC' }];
const columns = releaseOrderColumns(consignees, { showConsignee: true }, now);

test('mọi cột có filter là filter key hợp lệ; mọi sortKey là sort key hợp lệ (showConsignee: true)', () => {
  assert.deepEqual(
    columns.filter((col) => col.filter).map((col) => col.key),
    [...RELEASE_ORDERS_TABLE.filterKeys],
  );
  for (const col of columns) {
    if (col.sortKey) assert.ok(RELEASE_ORDERS_TABLE.sortKeys.includes(col.sortKey), col.sortKey);
  }
});

test('bảng mở ở trạng thái PENDING, sắp xếp createdAt desc', () => {
  const state = defaultTableState(RELEASE_ORDERS_TABLE);
  assert.equal(state.status, 'PENDING');
  assert.equal(state.sortBy, 'createdAt');
  assert.equal(state.sortOrder, 'desc');
});

test('tab trạng thái liệt kê 4 trạng thái rồi Tất cả', () => {
  assert.deepEqual(
    RELEASE_ORDER_STATUS_OPTIONS.map((opt) => opt.value),
    ['PENDING', 'AUTHORIZED', 'FULFILLED', 'CANCELLED', ''],
  );
  assert.deepEqual(
    RELEASE_ORDER_STATUS_OPTIONS.map((opt) => opt.label),
    ['Chờ duyệt', 'Đã duyệt', 'Hoàn thành', 'Đã huỷ', 'Tất cả'],
  );
});

test('bộ lọc chủ hàng là select từ danh mục consignees', () => {
  const col = columns.find((c) => c.key === 'consigneeId');
  assert.deepEqual(col?.filter, {
    kind: 'select',
    options: [{ value: 'csg-1', label: 'Công ty ABC' }],
  });
});

test('showConsignee: false bỏ cột consigneeId khỏi danh sách cột', () => {
  const cols = releaseOrderColumns(consignees, { showConsignee: false }, now);
  assert.ok(!cols.some((c) => c.key === 'consigneeId'), 'không có cột consigneeId');
  assert.ok(cols.some((c) => c.key === 'referenceNumber' && c.filter), 'referenceNumber vẫn có filter');
  assert.ok(cols.some((c) => c.key === 'containerNumber' && c.filter), 'containerNumber vẫn có filter');
});

test('normalizeReleaseOrderFilter: containerNumber → uppercase; các key khác giữ nguyên', () => {
  assert.equal(normalizeReleaseOrderFilter('containerNumber', 'mscu'), 'MSCU');
  assert.equal(normalizeReleaseOrderFilter('referenceNumber', 'ref-001'), 'ref-001');
  assert.equal(normalizeReleaseOrderFilter('consigneeId', 'some-uuid'), 'some-uuid');
});

test('releaseOrderOverdue: active + quá hạn = true; không active hoặc không deadline = false', () => {
  assert.equal(releaseOrderOverdue({ status: 'PENDING', validUntil: pastDate }, now), true);
  assert.equal(releaseOrderOverdue({ status: 'AUTHORIZED', validUntil: pastDate }, now), true);
  assert.equal(releaseOrderOverdue({ status: 'CANCELLED', validUntil: pastDate }, now), false);
  assert.equal(releaseOrderOverdue({ status: 'FULFILLED', validUntil: pastDate }, now), false);
  assert.equal(releaseOrderOverdue({ status: 'PENDING', validUntil: null }, now), false);
});

test('releaseOrderRowTone: quá hạn → alert; PENDING → waiting; AUTHORIZED → active; CANCELLED → muted', () => {
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'PENDING', validUntil: pastDate }, now), 'alert');
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'PENDING', validUntil: null }, now), 'waiting');
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'AUTHORIZED', validUntil: null }, now), 'active');
  assert.equal(releaseOrderRowTone({ ...baseRow, status: 'CANCELLED', validUntil: null }, now), 'muted');
});

test('cột validUntil hiển thị badge "Quá hạn" khi quá hạn, không hiển thị khi không', () => {
  const col = columns.find((c) => c.key === 'validUntil');
  assert.ok(col, 'cột validUntil tồn tại');
  const overdueRow: ReleaseOrderRow = { ...baseRow, status: 'PENDING', validUntil: pastDate };
  const html = renderToStaticMarkup(<>{col.render(overdueRow)}</>);
  assert.ok(html.includes('Quá hạn'), 'có badge Quá hạn khi quá hạn');
  const normalRow: ReleaseOrderRow = { ...baseRow, status: 'PENDING', validUntil: null };
  const html2 = renderToStaticMarkup(<>{col.render(normalRow)}</>);
  assert.ok(!html2.includes('Quá hạn'), 'không có badge Quá hạn khi chưa quá hạn');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/release-orders/release-orders-table.test.tsx`

Expected: FAIL — `Cannot find module './release-orders-table'`

- [ ] **Step 3: Cài đặt `release-orders-table.tsx`**

```tsx
// apps/web/src/components/release-orders/release-orders-table.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import { isOverdue } from '../../lib/order-deadline';
import {
  RELEASE_ORDER_STATUSES,
  type ReleaseOrderRow,
} from '../../services/mappers/release-order-row.mapper';
import type { ReleaseOrderStatus } from '../../types';
import type { Column } from '../data-table/DenseTable';
import type { StatusTabOption } from '../data-table/StatusTabs';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import { containerNumbersLabel } from '../truck-visits/container-numbers';
import { RELEASE_ORDER_ACTIVE_STATUSES } from './release-order-actions';

export const RELEASE_ORDERS_TABLE: TableConfig = {
  view: 'release-orders',
  statuses: RELEASE_ORDER_STATUSES,
  defaultStatus: 'PENDING',
  filterKeys: ['referenceNumber', 'consigneeId', 'containerNumber'],
  sortKeys: ['referenceNumber', 'validUntil', 'authorizedAt', 'createdAt'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export const RELEASE_ORDER_STATUS_LABELS: Record<ReleaseOrderStatus, string> = {
  PENDING: 'Chờ duyệt',
  AUTHORIZED: 'Đã duyệt',
  FULFILLED: 'Hoàn thành',
  CANCELLED: 'Đã huỷ',
};

export const RELEASE_ORDER_STATUS_OPTIONS: readonly StatusTabOption[] = [
  ...RELEASE_ORDER_STATUSES.map((status) => ({
    value: status,
    label: RELEASE_ORDER_STATUS_LABELS[status],
  })),
  { value: '', label: 'Tất cả' },
];

const UPPERCASE_FILTERS_RO: ReadonlySet<string> = new Set(['containerNumber']);

/** containerNumber được chuẩn hoá uppercase để khớp với cách lưu trong DB. */
export function normalizeReleaseOrderFilter(key: string, value: string): string {
  return UPPERCASE_FILTERS_RO.has(key) ? value.toUpperCase() : value;
}

export function releaseOrderOverdue(
  row: Pick<ReleaseOrderRow, 'status' | 'validUntil'>,
  now?: number,
): boolean {
  return isOverdue(row.status, row.validUntil, RELEASE_ORDER_ACTIVE_STATUSES, now);
}

export function releaseOrderRowTone(row: ReleaseOrderRow, now?: number): RowTone {
  if (releaseOrderOverdue(row, now)) return 'alert';
  return rowToneFor(row.status);
}

const dateCsv = (value: string | null): string => (value ? formatVietnamDateTime(value) : '');

export function releaseOrderColumns(
  consignees: readonly { id: string; name: string }[],
  options: { showConsignee: boolean },
  now?: number,
): Column<ReleaseOrderRow>[] {
  const consigneeOptions = consignees.map((c) => ({ value: c.id, label: c.name }));

  const consigneeColumn: Column<ReleaseOrderRow> = {
    key: 'consigneeId',
    header: 'Chủ hàng',
    filter: { kind: 'select', options: consigneeOptions },
    render: (row) => row.consigneeName || '—',
    csv: (row) => row.consigneeName,
  };

  return [
    {
      key: 'referenceNumber',
      header: 'Số tham chiếu',
      filter: { kind: 'text', placeholder: 'Số tham chiếu' },
      sortKey: 'referenceNumber',
      render: (row) => <span className="font-mono font-semibold">{row.reference}</span>,
      csv: (row) => row.reference,
    },
    ...(options.showConsignee ? [consigneeColumn] : []),
    {
      key: 'containerNumber',
      header: 'Container',
      filter: { kind: 'text', placeholder: 'Số container' },
      render: (row) => (
        <span title={row.containerNumbers.join(', ')}>
          {containerNumbersLabel(row.containerNumbers)}
        </span>
      ),
      csv: (row) => row.containerNumbers.join(' '),
    },
    {
      key: 'matched',
      header: 'Đã khớp',
      render: (row) => `${row.matchedCount}/${row.itemCount}`,
      csv: (row) => `${row.matchedCount}/${row.itemCount}`,
    },
    {
      key: 'validUntil',
      header: 'Hiệu lực đến',
      sortKey: 'validUntil',
      render: (row) => (
        <>
          {row.validUntil ? formatVietnamDateTime(row.validUntil) : '—'}
          {releaseOrderOverdue(row, now) && (
            <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
              Quá hạn
            </span>
          )}
        </>
      ),
      csv: (row) => {
        const date = dateCsv(row.validUntil);
        return releaseOrderOverdue(row, now) ? `${date} (Quá hạn)` : date;
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => RELEASE_ORDER_STATUS_LABELS[row.status],
      csv: (row) => RELEASE_ORDER_STATUS_LABELS[row.status],
    },
    {
      key: 'authorizedAt',
      header: 'Duyệt bởi',
      sortKey: 'authorizedAt',
      render: (row) => (
        <>
          <span>{row.authorizedByName || '—'}</span>
          {row.authorizedAt && (
            <span className="block text-slate-500">
              {formatVietnamDateTime(row.authorizedAt)}
            </span>
          )}
        </>
      ),
      csv: (row) =>
        [row.authorizedByName, dateCsv(row.authorizedAt)].filter(Boolean).join(' - '),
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

Run: lệnh ở Step 2. Expected: PASS, 9 tests.

- [ ] **Step 5: Typecheck web**

Run: `cd "$WT" && pnpm --filter @icd/web typecheck`

Expected: exit 0.

- [ ] **Step 6: Checkpoint (không commit)**

Run:
```
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/release-orders/release-orders-table.tsx apps/web/src/components/release-orders/release-orders-table.test.tsx
```

Expected:
```
A  apps/web/src/components/release-orders/release-orders-table.tsx
A  apps/web/src/components/release-orders/release-orders-table.test.tsx
```

### Task 20: `ReleaseOrderDetail.tsx` — drawer Xem có bảng dòng hàng

**Files:**
- Create: `apps/web/src/components/release-orders/ReleaseOrderDetail.tsx`
- Test: `apps/web/src/components/release-orders/ReleaseOrderDetail.render.test.tsx`

Ghi chú: Component chỉ đọc, không tự bọc `RowDrawer` — cha (Task 22) bọc. Hằng `RELEASE_ORDER_ITEM_STATUS_LABELS` được export từ file này, dùng trong test và trong `ReleaseOrdersView`. Số container dùng trong test được tính theo thuật toán ISO 6346: `MSCU1234566` (check digit 6), `TCKU1234560` (check digit 0), `HLCU1234568` (check digit 8).

- [ ] **Step 1: Viết test render (fail)**

```tsx
// apps/web/src/components/release-orders/ReleaseOrderDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReleaseOrderItemRow, ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { ReleaseOrderDetail, RELEASE_ORDER_ITEM_STATUS_LABELS } from './ReleaseOrderDetail';

const items: ReleaseOrderItemRow[] = [
  { id: 'i-1', containerNumber: 'MSCU1234566', status: 'MATCHED' },
  { id: 'i-2', containerNumber: 'TCKU1234560', status: 'PENDING' },
];

const row: ReleaseOrderRow = {
  id: 'ro-1',
  reference: 'REF-001',
  referenceNumber: 'REF-001',
  status: 'PENDING',
  consigneeId: 'c-1',
  consigneeName: 'Công ty ABC',
  validUntil: '2027-01-01T00:00:00.000Z',
  notes: 'Ghi chú test',
  authorizedAt: null,
  authorizedByName: '',
  createdAt: '2026-12-13T05:00:00.000Z',
  items,
  matchedCount: 1,
  itemCount: 2,
  containerNumbers: ['MSCU1234566', 'TCKU1234560'],
};

test('ReleaseOrderDetail renders all header fields', () => {
  const html = renderToStaticMarkup(
    <ReleaseOrderDetail row={row} now={new Date('2026-12-01T00:00:00.000Z').getTime()} />,
  );
  for (const text of ['REF-001', 'Công ty ABC', 'Chờ duyệt', '01/01/2027', 'Ghi chú test']) {
    assert.ok(html.includes(text), `missing: ${text}`);
  }
  assert.ok(!html.includes('Quá hạn'), 'no overdue badge when validUntil is in future');
});

test('item table shows all items and summary', () => {
  const html = renderToStaticMarkup(<ReleaseOrderDetail row={row} />);
  assert.ok(html.includes('MSCU1234566'), 'container 1');
  assert.ok(html.includes('TCKU1234560'), 'container 2');
  assert.ok(html.includes(RELEASE_ORDER_ITEM_STATUS_LABELS.MATCHED), 'Đã khớp label');
  assert.ok(html.includes(RELEASE_ORDER_ITEM_STATUS_LABELS.PENDING), 'Chờ label');
  assert.ok(html.includes('Đã khớp 1/2'), 'summary');
});

test('overdue badge appears when validUntil is past and status is PENDING', () => {
  const pastRow: ReleaseOrderRow = { ...row, validUntil: '2020-01-01T00:00:00.000Z' };
  const html = renderToStaticMarkup(
    <ReleaseOrderDetail row={pastRow} now={new Date('2026-12-13T00:00:00.000Z').getTime()} />,
  );
  assert.ok(html.includes('Quá hạn'), 'overdue badge');
});

test('CANCELLED item status renders with correct label', () => {
  const cancelledItems: ReleaseOrderItemRow[] = [
    { id: 'i-3', containerNumber: 'HLCU1234568', status: 'CANCELLED' },
  ];
  const html = renderToStaticMarkup(
    <ReleaseOrderDetail
      row={{ ...row, items: cancelledItems, matchedCount: 0, itemCount: 1 }}
    />,
  );
  assert.ok(html.includes(RELEASE_ORDER_ITEM_STATUS_LABELS.CANCELLED), 'Đã huỷ label');
  assert.ok(html.includes('Đã khớp 0/1'), 'summary 0/1');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/release-orders/ReleaseOrderDetail.render.test.tsx`
Expected: FAIL — `Cannot find module './ReleaseOrderDetail'`.

- [ ] **Step 3: Cài đặt**

```tsx
// apps/web/src/components/release-orders/ReleaseOrderDetail.tsx
import React from 'react';
import { formatVietnamDateTime } from '../../lib/time';
import type { ReleaseOrderItemRow, ReleaseOrderItemStatus, ReleaseOrderRow } from '../../services/mappers/release-order-row.mapper';
import { RELEASE_ORDER_STATUS_LABELS, releaseOrderOverdue } from './release-orders-table';

export const RELEASE_ORDER_ITEM_STATUS_LABELS: Record<ReleaseOrderItemStatus, string> = {
  PENDING: 'Chờ',
  MATCHED: 'Đã khớp',
  CANCELLED: 'Đã huỷ',
};

export function ReleaseOrderDetail({ row, now }: { row: ReleaseOrderRow; now?: number }) {
  const overdue = releaseOrderOverdue(row, now);

  return (
    <div className="space-y-4 text-sm">
      <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
        <dt className="text-slate-500">Số tham chiếu</dt>
        <dd className="font-mono font-semibold text-slate-800">{row.reference}</dd>

        <dt className="text-slate-500">Chủ hàng</dt>
        <dd className="font-medium text-slate-800">{row.consigneeName || '—'}</dd>

        <dt className="text-slate-500">Trạng thái</dt>
        <dd className="font-medium text-slate-800">
          {RELEASE_ORDER_STATUS_LABELS[row.status]}
          {overdue && (
            <span className="ml-1 rounded bg-rose-100 px-1 text-xs font-semibold text-rose-700">
              Quá hạn
            </span>
          )}
        </dd>

        <dt className="text-slate-500">Hiệu lực đến</dt>
        <dd className="font-medium text-slate-800">{formatVietnamDateTime(row.validUntil)}</dd>

        <dt className="text-slate-500">Người duyệt</dt>
        <dd className="font-medium text-slate-800">{row.authorizedByName || '—'}</dd>

        <dt className="text-slate-500">Duyệt lúc</dt>
        <dd className="font-medium text-slate-800">{formatVietnamDateTime(row.authorizedAt)}</dd>

        <dt className="text-slate-500">Ngày tạo</dt>
        <dd className="font-medium text-slate-800">{formatVietnamDateTime(row.createdAt)}</dd>

        <dt className="text-slate-500">Ghi chú</dt>
        <dd className="font-medium text-slate-800">{row.notes || '—'}</dd>
      </dl>

      {row.items.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-slate-700">Dòng hàng</h4>
          <table className="min-w-full divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-500">Container</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-500">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 bg-white">
              {row.items.map((item: ReleaseOrderItemRow) => (
                <tr key={item.id}>
                  <td className="px-3 py-1.5 font-mono">{item.containerNumber || '—'}</td>
                  <td className="px-3 py-1.5">
                    {RELEASE_ORDER_ITEM_STATUS_LABELS[item.status] ?? item.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-slate-500">
            Đã khớp {row.matchedCount}/{row.itemCount}
          </p>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 4 tests.

- [ ] **Step 5: Typecheck + lint**

Run: `cd "$WT" && pnpm --filter @icd/web typecheck`
Expected: exit 0.

Run: `cd "$WT/apps/web" && npx eslint src/components/release-orders/ReleaseOrderDetail.tsx src/components/release-orders/ReleaseOrderDetail.render.test.tsx`
Expected: không lỗi.

- [ ] **Step 6: Checkpoint (không commit)**

Run: `GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/release-orders/ReleaseOrderDetail.tsx apps/web/src/components/release-orders/ReleaseOrderDetail.render.test.tsx`
Expected: `?? apps/web/src/components/release-orders/ReleaseOrderDetail.tsx` và `?? apps/web/src/components/release-orders/ReleaseOrderDetail.render.test.tsx`.

---

### Task 21: `container-lines.ts`, `release-order-form.ts`, `ReleaseOrderCreateForm.tsx`

**Files:**
- Create: `apps/web/src/components/release-orders/container-lines.ts`
- Test: `apps/web/src/components/release-orders/container-lines.test.ts`
- Create: `apps/web/src/components/release-orders/release-order-form.ts`
- Test: `apps/web/src/components/release-orders/release-order-form.test.ts`
- Create: `apps/web/src/components/release-orders/ReleaseOrderCreateForm.tsx`
- Test: `apps/web/src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx`

Ghi chú: `useFormValidation` dựa trên `element.validity` của HTML DOM (không có trong renderToStaticMarkup và cũng không phù hợp với `validateReleaseOrderForm` thuần), nên dùng `useState<ReleaseOrderFormErrors>` thay thế. Số container hợp lệ trong test: `MSCU1234566` (M=24, S=30, C=13, U=32; digits=123456; sum=5528; 5528%11=6 → check digit 6), `TCKU1234560` (T=31, C=13, K=21, U=32; sum=5533; 5533%11=0 → check digit 0), `HLCU1234568` (H=18, L=23, C=13, U=32; sum=5508; 5508%11=8 → check digit 8).

- [ ] **Step 1: Viết test `container-lines.test.ts` (fail)**

```ts
// apps/web/src/components/release-orders/container-lines.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseContainerLines } from './container-lines';

test('valid container numbers are returned', () => {
  const result = parseContainerLines('MSCU1234566\nTCKU1234560');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.numbers, ['MSCU1234566', 'TCKU1234560']);
});

test('whitespace is stripped and input is uppercased', () => {
  const result = parseContainerLines('  mscu 1234 566  ');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.numbers, ['MSCU1234566']);
});

test('empty lines are skipped but line numbers count them', () => {
  const result = parseContainerLines('\nMSCU1234566');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.numbers, ['MSCU1234566']);
});

test('invalid check digit produces error with original line number', () => {
  const result = parseContainerLines('MSCU1234567');
  assert.equal(result.numbers.length, 0);
  assert.equal(result.errors.length, 1);
  assert.ok(
    result.errors[0].startsWith('Dòng 1:'),
    `error should start with "Dòng 1:", got: ${result.errors[0]}`,
  );
  assert.ok(
    result.errors[0].includes('mong đợi 6, thực tế là 7'),
    `error should include check-digit message, got: ${result.errors[0]}`,
  );
});

test('duplicate on line 3 (skipping empty line 2) produces error', () => {
  const result = parseContainerLines('MSCU1234566\n\nMSCU1234566');
  assert.deepEqual(result.numbers, ['MSCU1234566']);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /^Dòng 3: MSCU1234566 bị trùng\./);
});

test('wrong format error is included', () => {
  const result = parseContainerLines('ABC');
  assert.equal(result.numbers.length, 0);
  assert.ok(result.errors[0].startsWith('Dòng 1:'), 'line number prefix');
  assert.ok(result.errors[0].includes('11 ký tự'), 'format message');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/release-orders/container-lines.test.ts`
Expected: FAIL — `Cannot find module './container-lines'`.

- [ ] **Step 3: Cài đặt `container-lines.ts`**

```ts
// apps/web/src/components/release-orders/container-lines.ts
import { validateISO6346 } from '../../lib/iso6346';

export interface ContainerLinesResult {
  numbers: string[];
  errors: string[];
}

export function parseContainerLines(text: string): ContainerLinesResult {
  const rawLines = text.split('\n');
  const numbers: string[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    const cleaned = rawLines[i].replace(/\s/g, '').toUpperCase();
    if (!cleaned) continue;

    const { isValid, message } = validateISO6346(cleaned);
    if (!isValid) {
      errors.push(`Dòng ${lineNo}: ${message}`);
      continue;
    }
    if (seen.has(cleaned)) {
      errors.push(`Dòng ${lineNo}: ${cleaned} bị trùng.`);
      continue;
    }
    seen.set(cleaned, lineNo);
    numbers.push(cleaned);
  }

  return { numbers, errors };
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 6 tests.

- [ ] **Step 5: Viết test `release-order-form.test.ts` (fail)**

```ts
// apps/web/src/components/release-orders/release-order-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateReleaseOrderForm, RELEASE_ORDER_REFERENCE_MAX, RELEASE_ORDER_NOTES_MAX } from './release-order-form';

// now = 2026-12-14T10:00:00+07:00 → UTC 2026-12-14T03:00:00.000Z
const NOW = new Date('2026-12-14T10:00:00+07:00').getTime();

const VALID_VALUES = {
  consigneeId: 'c-1',
  referenceNumber: 'REF-001',
  validUntil: '2026-12-14T10:01', // 1 minute after NOW in VN time
  notes: '',
  containers: 'MSCU1234566\nTCKU1234560',
};

test('valid form returns payload and no errors', () => {
  const { errors, payload } = validateReleaseOrderForm(VALID_VALUES, NOW);
  assert.deepEqual(errors, {});
  assert.ok(payload !== null, 'payload not null');
  assert.equal(payload!.consigneeId, 'c-1');
  assert.equal(payload!.referenceNumber, 'REF-001');
  assert.ok(payload!.validUntil?.endsWith('Z'), 'validUntil is ISO');
  assert.deepEqual(payload!.items, [
    { containerNumber: 'MSCU1234566' },
    { containerNumber: 'TCKU1234560' },
  ]);
});

test('missing consigneeId produces error', () => {
  const { errors, payload } = validateReleaseOrderForm({ ...VALID_VALUES, consigneeId: '' }, NOW);
  assert.ok('consigneeId' in errors, 'consigneeId error');
  assert.equal(errors.consigneeId, 'Vui lòng chọn chủ hàng.');
  assert.equal(payload, null);
});

test('referenceNumber over limit produces error', () => {
  const longRef = 'A'.repeat(RELEASE_ORDER_REFERENCE_MAX + 1);
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, referenceNumber: longRef }, NOW);
  assert.ok('referenceNumber' in errors);
  assert.equal(errors.referenceNumber, 'Số tham chiếu tối đa 50 ký tự.');
});

test('validUntil in the past produces error', () => {
  const { errors } = validateReleaseOrderForm(
    { ...VALID_VALUES, validUntil: '2026-12-14T09:59' },
    NOW,
  );
  assert.ok('validUntil' in errors);
  assert.equal(errors.validUntil, 'Thời điểm phải sau hiện tại.');
});

test('invalid validUntil format produces error', () => {
  const { errors } = validateReleaseOrderForm(
    { ...VALID_VALUES, validUntil: 'not-a-date' },
    NOW,
  );
  assert.ok('validUntil' in errors);
  assert.equal(errors.validUntil, 'Thời điểm không hợp lệ.');
});

test('notes over limit produces error', () => {
  const longNotes = 'A'.repeat(RELEASE_ORDER_NOTES_MAX + 1);
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, notes: longNotes }, NOW);
  assert.ok('notes' in errors);
  assert.equal(errors.notes, 'Ghi chú tối đa 2.000 ký tự.');
});

test('empty containers produces required error', () => {
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, containers: '   ' }, NOW);
  assert.ok('containers' in errors);
  assert.equal(errors.containers, 'Nhập ít nhất 1 số container.');
});

test('invalid container line produces parseContainerLines error', () => {
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, containers: 'MSCU1234567' }, NOW);
  assert.ok('containers' in errors);
  assert.ok(errors.containers!.includes('Dòng 1:'), 'line error');
});

test('empty referenceNumber is omitted from payload', () => {
  const { payload } = validateReleaseOrderForm({ ...VALID_VALUES, referenceNumber: '' }, NOW);
  assert.ok(payload !== null);
  assert.equal(payload!.referenceNumber, undefined);
});

test('empty validUntil is omitted from payload', () => {
  const { payload } = validateReleaseOrderForm({ ...VALID_VALUES, validUntil: '' }, NOW);
  assert.ok(payload !== null);
  assert.equal(payload!.validUntil, undefined);
});
```

- [ ] **Step 6: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/release-orders/release-order-form.test.ts`
Expected: FAIL — `Cannot find module './release-order-form'`.

- [ ] **Step 7: Cài đặt `release-order-form.ts`**

```ts
// apps/web/src/components/release-orders/release-order-form.ts
import { futureDateTimeError } from '../../lib/order-deadline';
import { vietnamDateTimeToIso } from '../../lib/time';
import type { CreateReleaseOrderPayload } from '../../services/api/release-orders.service';
import { parseContainerLines } from './container-lines';

export interface ReleaseOrderFormValues {
  consigneeId: string;
  referenceNumber: string;
  validUntil: string;
  notes: string;
  containers: string;
}

export type ReleaseOrderFormErrors = Partial<Record<keyof ReleaseOrderFormValues, string>>;

export const RELEASE_ORDER_REFERENCE_MAX = 50;
export const RELEASE_ORDER_NOTES_MAX = 2000;

export function validateReleaseOrderForm(
  values: ReleaseOrderFormValues,
  now: number = Date.now(),
): { errors: ReleaseOrderFormErrors; payload: CreateReleaseOrderPayload | null } {
  const errors: ReleaseOrderFormErrors = {};

  if (!values.consigneeId.trim()) {
    errors.consigneeId = 'Vui lòng chọn chủ hàng.';
  }

  const refTrimmed = values.referenceNumber.trim();
  if (refTrimmed.length > RELEASE_ORDER_REFERENCE_MAX) {
    errors.referenceNumber = 'Số tham chiếu tối đa 50 ký tự.';
  }

  if (values.validUntil) {
    const dtError = futureDateTimeError(values.validUntil, now);
    if (dtError !== null) errors.validUntil = dtError;
  }

  const notesTrimmed = values.notes.trim();
  if (notesTrimmed.length > RELEASE_ORDER_NOTES_MAX) {
    errors.notes = 'Ghi chú tối đa 2.000 ký tự.';
  }

  const { numbers, errors: containerErrors } = parseContainerLines(values.containers);
  if (containerErrors.length > 0) {
    errors.containers = containerErrors.join('\n');
  } else if (numbers.length === 0) {
    errors.containers = 'Nhập ít nhất 1 số container.';
  }

  if (Object.keys(errors).length > 0) {
    return { errors, payload: null };
  }

  const payload: CreateReleaseOrderPayload = {
    consigneeId: values.consigneeId,
    ...(refTrimmed ? { referenceNumber: refTrimmed } : {}),
    ...(values.validUntil ? { validUntil: vietnamDateTimeToIso(values.validUntil) ?? undefined } : {}),
    ...(notesTrimmed ? { notes: notesTrimmed } : {}),
    items: numbers.map((containerNumber) => ({ containerNumber })),
  };

  return { errors: {}, payload };
}
```

- [ ] **Step 8: Chạy, xác nhận pass**

Run: lệnh ở Step 6.
Expected: PASS, 10 tests.

- [ ] **Step 9: Viết test render `ReleaseOrderCreateForm.render.test.tsx` (fail)**

```tsx
// apps/web/src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import type { Consignee } from '../../types';
import { ReleaseOrderCreateForm } from './ReleaseOrderCreateForm';

const consignees: Consignee[] = [
  { id: 'c-1', name: 'Công ty ABC', active: true, createdAt: '', taxCode: '0101010101' },
];

function makeContext(consigneeId?: string): AppContextType {
  return {
    currentUser: {
      id: 'u-1',
      name: 'Admin',
      role: 'ADMIN',
      active: true,
      email: 'admin@test.com',
      permissionCodes: ['release_order.create'],
      consigneeId,
    },
    consignees,
  } as unknown as AppContextType;
}

function render(consigneeId?: string): string {
  return renderToStaticMarkup(
    <AppContext.Provider value={makeContext(consigneeId)}>
      <ReleaseOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
}

test('form renders all fields with drawer title', () => {
  const html = render();
  assert.ok(html.includes('Tạo lệnh xuất hàng'), 'drawer title');
  assert.ok(html.includes('Chủ hàng'), 'consignee label');
  assert.ok(html.includes('Số tham chiếu'), 'reference label');
  assert.ok(html.includes('Hiệu lực đến'), 'validUntil label');
  assert.ok(html.includes('Ghi chú'), 'notes label');
  assert.ok(html.includes('Danh sách container'), 'containers label');
  assert.ok(html.includes('Công ty ABC'), 'consignee option');
  assert.ok(html.includes('Tạo lệnh xuất'), 'submit button');
});

test('consignee select is not disabled for admin user', () => {
  const html = render();
  assert.doesNotMatch(html, /id="ro-consignee"[^>]*disabled=""/, 'not disabled for admin');
});

test('consignee select is disabled and pre-filled for portal user', () => {
  const html = render('c-1');
  assert.match(html, /id="ro-consignee"[^>]*disabled=""/, 'disabled for portal user');
});
```

- [ ] **Step 10: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx`
Expected: FAIL — `Cannot find module './ReleaseOrderCreateForm'`.

- [ ] **Step 11: Cài đặt `ReleaseOrderCreateForm.tsx`**

```tsx
// apps/web/src/components/release-orders/ReleaseOrderCreateForm.tsx
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { ReleaseOrder } from '../../services/api/release-orders.service';
import { releaseOrdersService } from '../../services/api/release-orders.service';
import { RowDrawer } from '../data-table/RowDrawer';
import { toTableError } from '../data-table/table-query';
import { CommandNotice, useCommandAction } from '../useCommandAction';
import type { ReleaseOrderFormErrors, ReleaseOrderFormValues } from './release-order-form';
import { RELEASE_ORDER_NOTES_MAX, RELEASE_ORDER_REFERENCE_MAX, validateReleaseOrderForm } from './release-order-form';

const LABEL = 'block text-xs font-semibold text-slate-700 mb-1';
const FIELD = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-xs';
const ERROR = 'mt-1 text-xs text-rose-700';

export function ReleaseOrderCreateForm({
  onCreated,
  onCancel,
}: {
  onCreated: (order: { reference: string }) => void;
  onCancel: () => void;
}) {
  const { consignees, currentUser } = useApp();
  const action = useCommandAction();
  const isPortal = !!currentUser.consigneeId;

  const [values, setValues] = useState<ReleaseOrderFormValues>({
    consigneeId: currentUser.consigneeId ?? '',
    referenceNumber: '',
    validUntil: '',
    notes: '',
    containers: '',
  });
  const [errors, setErrors] = useState<ReleaseOrderFormErrors>({});

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (action.pending) return;
    const { errors: newErrors, payload } = validateReleaseOrderForm(values);
    if (!payload) {
      setErrors(newErrors);
      return;
    }
    setErrors({});
    const result = await action.run(async () => {
      try {
        const order: ReleaseOrder = await releaseOrdersService.create(payload);
        return { success: true, message: 'Đã tạo lệnh xuất hàng.', data: order };
      } catch (reason) {
        return { success: false, message: toTableError(reason).message };
      }
    });
    if (result?.success && result.data) {
      const order = result.data;
      onCreated({
        reference: order.referenceNumber || order.id.slice(0, 8).toUpperCase(),
      });
    }
  };

  return (
    <RowDrawer title="Tạo lệnh xuất hàng" pending={action.pending} onClose={onCancel}>
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <CommandNotice notice={action.notice} />
        <fieldset disabled={action.pending} className="space-y-3">
          <div>
            <label htmlFor="ro-consignee" className={LABEL}>
              Chủ hàng*
            </label>
            <select
              id="ro-consignee"
              value={values.consigneeId}
              disabled={isPortal}
              onChange={(e) => setValues({ ...values, consigneeId: e.target.value })}
              className={FIELD}
            >
              <option value="">-- Chọn chủ hàng --</option>
              {consignees
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            {errors.consigneeId && <p className={ERROR}>{errors.consigneeId}</p>}
          </div>

          <div>
            <label htmlFor="ro-reference" className={LABEL}>
              Số tham chiếu
            </label>
            <input
              id="ro-reference"
              type="text"
              maxLength={RELEASE_ORDER_REFERENCE_MAX}
              value={values.referenceNumber}
              onChange={(e) => setValues({ ...values, referenceNumber: e.target.value })}
              className={FIELD}
            />
            {errors.referenceNumber && <p className={ERROR}>{errors.referenceNumber}</p>}
          </div>

          <div>
            <label htmlFor="ro-valid-until" className={LABEL}>
              Hiệu lực đến
            </label>
            <input
              id="ro-valid-until"
              type="datetime-local"
              value={values.validUntil}
              onChange={(e) => setValues({ ...values, validUntil: e.target.value })}
              className={FIELD}
            />
            {errors.validUntil && <p className={ERROR}>{errors.validUntil}</p>}
          </div>

          <div>
            <label htmlFor="ro-notes" className={LABEL}>
              Ghi chú
            </label>
            <textarea
              id="ro-notes"
              maxLength={RELEASE_ORDER_NOTES_MAX}
              value={values.notes}
              onChange={(e) => setValues({ ...values, notes: e.target.value })}
              className={FIELD}
              rows={3}
            />
            {errors.notes && <p className={ERROR}>{errors.notes}</p>}
          </div>

          <div>
            <label htmlFor="ro-containers" className={LABEL}>
              Danh sách container*
            </label>
            <textarea
              id="ro-containers"
              required
              placeholder="Mỗi dòng một số container"
              value={values.containers}
              onChange={(e) => setValues({ ...values, containers: e.target.value })}
              className={`${FIELD} font-mono`}
              rows={5}
            />
            {errors.containers && (
              <p className={ERROR} style={{ whiteSpace: 'pre-line' }}>
                {errors.containers}
              </p>
            )}
          </div>
        </fieldset>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            disabled={action.pending}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-600 disabled:opacity-50"
          >
            Huỷ
          </button>
          <button
            type="submit"
            disabled={action.pending}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {action.pending ? 'Đang lưu…' : 'Tạo lệnh xuất'}
          </button>
        </div>
      </form>
    </RowDrawer>
  );
}
```

- [ ] **Step 12: Chạy, xác nhận pass**

Run: lệnh ở Step 10.
Expected: PASS, 3 tests.

- [ ] **Step 13: Typecheck + lint**

Run: `cd "$WT" && pnpm --filter @icd/web typecheck`
Expected: exit 0.

Run: `cd "$WT/apps/web" && npx eslint src/components/release-orders/container-lines.ts src/components/release-orders/container-lines.test.ts src/components/release-orders/release-order-form.ts src/components/release-orders/release-order-form.test.ts src/components/release-orders/ReleaseOrderCreateForm.tsx src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx`
Expected: không lỗi.

- [ ] **Step 14: Checkpoint (không commit)**

Run: `GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/release-orders/container-lines.ts apps/web/src/components/release-orders/container-lines.test.ts apps/web/src/components/release-orders/release-order-form.ts apps/web/src/components/release-orders/release-order-form.test.ts apps/web/src/components/release-orders/ReleaseOrderCreateForm.tsx apps/web/src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx`
Expected: 6 dòng `??`.

---

### Task 22: Viết lại `ReleaseOrdersView.tsx`

**Files:**
- Modify: `apps/web/src/components/ReleaseOrdersView.tsx`
- Create: `apps/web/src/components/ReleaseOrdersView.render.test.tsx`

Ghi chú:
- Props giữ nguyên: `{ targetReleaseOrderId?: string }`, export named `ReleaseOrdersView`.
- `runConfirm` không nhận tham số (không có ô nhập), dùng try/catch (service ném lỗi).
- `targetReleaseOrderId` được xử lý: đánh dấu `consumedTarget` TRƯỚC khi gọi `fetchReleaseOrderRow` để không gọi lại khi component re-render.
- Export `RELEASE_ORDER_NOT_FOUND` từ file này (dùng trong test + spec §2.3).
- `showConsignee = !currentUser.consigneeId && consignees.length > 0`.

- [ ] **Step 1: Viết test render (fail)**

```tsx
// apps/web/src/components/ReleaseOrdersView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { Consignee } from '../types';
import { ReleaseOrdersView } from './ReleaseOrdersView';

const consignees: Consignee[] = [
  { id: 'c-1', name: 'Công ty ABC', active: true, createdAt: '', taxCode: '0101010101' },
];

function render(
  permissionCodes: string[],
  consigneeId?: string,
  contextConsignees: Consignee[] = [],
): string {
  const context: AppContextType = {
    currentUser: {
      id: 'u-1',
      name: 'Admin',
      role: 'ADMIN',
      active: true,
      email: 'admin@test.com',
      permissionCodes,
      consigneeId,
    },
    consignees: contextConsignees,
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <ReleaseOrdersView />
    </AppContext.Provider>,
  );
}

test('release orders page has the shared table frame', () => {
  const html = render(['release_order.read', 'release_order.create'], undefined, consignees);
  assert.ok(html.includes('Lệnh xuất hàng'), 'heading');
  assert.ok(html.includes('+ Tạo lệnh xuất'), 'create button');
  assert.ok(html.includes('Xuất CSV'), 'export button');
  assert.ok(html.includes('Danh sách lệnh xuất hàng'), 'DenseTable caption');
  for (const tab of ['Chờ duyệt', 'Đã duyệt', 'Hoàn thành', 'Đã huỷ', 'Tất cả']) {
    assert.ok(html.includes(tab), `tab: ${tab}`);
  }
});

test('read-only user does not see the create button', () => {
  const html = render(['release_order.read'], undefined, consignees);
  assert.ok(!html.includes('+ Tạo lệnh xuất'), 'no create button');
  assert.ok(html.includes('Xuất CSV'), 'export button still present');
});

test('portal user (consigneeId set) does not see the consignee column header', () => {
  const html = render(['release_order.read', 'release_order.create'], 'c-1', consignees);
  assert.ok(!html.includes('>Chủ hàng<'), 'no consignee column header for portal user');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/ReleaseOrdersView.render.test.tsx`
Expected: FAIL — `assert.ok(html.includes('+ Tạo lệnh xuất'))` trả về false (view cũ không có nút này).

- [ ] **Step 3: Viết lại `ReleaseOrdersView.tsx` (toàn bộ file)**

```tsx
// apps/web/src/components/ReleaseOrdersView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, PackageCheck, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { hasWebPermission } from '../services/permissions';
import {
  fetchReleaseOrderPage,
  fetchReleaseOrderRow,
  releaseOrdersService,
} from '../services/api/release-orders.service';
import type { ReleaseOrderRow } from '../services/mappers/release-order-row.mapper';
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
import { ReadOnlyNotice } from './ReadOnlyNotice';
import { ReleaseOrderCreateForm } from './release-orders/ReleaseOrderCreateForm';
import { ReleaseOrderDetail } from './release-orders/ReleaseOrderDetail';
import {
  RELEASE_ORDER_ACTION_LABELS,
  releaseOrderActions,
} from './release-orders/release-order-actions';
import {
  RELEASE_ORDERS_TABLE,
  RELEASE_ORDER_STATUS_OPTIONS,
  normalizeReleaseOrderFilter,
  releaseOrderColumns,
  releaseOrderRowTone,
} from './release-orders/release-orders-table';

export const RELEASE_ORDER_NOT_FOUND = 'Không tìm thấy lệnh xuất hàng.';

type Drawer = { kind: 'view'; row: ReleaseOrderRow } | { kind: 'create' };

interface PendingConfirm {
  kind: 'authorize' | 'cancel';
  row: ReleaseOrderRow;
}

type Notice = Pick<TableNoticeProps, 'tone' | 'message'>;

interface ReleaseOrdersViewProps {
  targetReleaseOrderId?: string;
}

export function ReleaseOrdersView({ targetReleaseOrderId }: ReleaseOrdersViewProps) {
  const { currentUser, consignees } = useApp();
  const table = useTableQuery(RELEASE_ORDERS_TABLE, fetchReleaseOrderPage);
  const { reload } = table;
  const showConsignee = !currentUser.consigneeId && consignees.length > 0;
  const columns = useMemo(
    () => releaseOrderColumns(consignees, { showConsignee }),
    [consignees, showConsignee],
  );

  const canCreate = hasWebPermission(currentUser, 'release_order.create');

  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [exporting, setExporting] = useState(false);
  const consumedTarget = useRef<string | undefined>(undefined);
  const closeNotice = useCallback(() => setNotice(null), []);

  // §2.3: open view drawer for a specific release order navigated from work-queue
  useEffect(() => {
    if (!targetReleaseOrderId || consumedTarget.current === targetReleaseOrderId) return;
    consumedTarget.current = targetReleaseOrderId;
    let cancelled = false;
    fetchReleaseOrderRow(targetReleaseOrderId)
      .then((row) => {
        if (!cancelled) setDrawer({ kind: 'view', row });
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          const err = reason as { status?: number };
          setNotice({
            tone: 'error',
            message: err.status === 404 ? RELEASE_ORDER_NOT_FOUND : toTableError(reason).message,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [targetReleaseOrderId]);

  const rowActions = (row: ReleaseOrderRow): RowActionItem[] =>
    releaseOrderActions(row, currentUser).map((kind) => ({
      key: kind,
      label: RELEASE_ORDER_ACTION_LABELS[kind],
      tone: kind === 'cancel' ? ('danger' as const) : undefined,
      onSelect: () => {
        if (kind === 'authorize') setConfirm({ kind: 'authorize', row });
        else if (kind === 'cancel') setConfirm({ kind: 'cancel', row });
        else setDrawer({ kind: 'view', row });
      },
    }));

  const runConfirm = async () => {
    if (!confirm || confirmPending) return;
    const { kind, row } = confirm;
    setConfirmPending(true);
    try {
      if (kind === 'authorize') {
        await releaseOrdersService.authorize(row.id);
        setNotice({ tone: 'success', message: `Đã duyệt lệnh xuất ${row.reference}.` });
      } else {
        await releaseOrdersService.cancel(row.id);
        setNotice({ tone: 'success', message: `Đã huỷ lệnh xuất ${row.reference}.` });
      }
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
        fetchReleaseOrderPage,
        toApiParams(RELEASE_ORDERS_TABLE, table.state),
      );
      downloadCsv(csvFileName('release-orders'), toCsv(csvColumnsOf(columns), rows));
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
          <PackageCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
          Lệnh xuất hàng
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
          {canCreate && (
            <button
              type="button"
              onClick={() => setDrawer({ kind: 'create' })}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              + Tạo lệnh xuất
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice tone={notice.tone} message={notice.message} onClose={closeNotice} />
      )}

      <ReadOnlyNotice writePermissions={['release_order.create', 'release_order.authorize']} />

      <StatusTabs
        label="Trạng thái lệnh xuất hàng"
        options={RELEASE_ORDER_STATUS_OPTIONS}
        value={table.state.status}
        counts={table.meta?.statusCounts}
        onChange={table.setStatus}
      />

      <DenseTable
        caption="Danh sách lệnh xuất hàng"
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.id}
        rowTone={(row) => releaseOrderRowTone(row)}
        rowActions={rowActions}
        sortBy={table.state.sortBy}
        sortOrder={table.state.sortOrder}
        onSort={table.setSort}
        filters={table.state.filters}
        onFilterChange={(key, value) =>
          table.setFilter(key, normalizeReleaseOrderFilter(key, value))
        }
        onClearFilters={() => table.patchState({ filters: {} })}
        loading={table.loading}
        error={table.error}
        onRetry={reload}
        emptyText="Không có lệnh xuất hàng nào khớp bộ lọc."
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

      {drawer?.kind === 'view' && (
        <RowDrawer
          title={`Lệnh xuất ${drawer.row.reference}`}
          onClose={() => setDrawer(null)}
        >
          <ReleaseOrderDetail row={drawer.row} />
        </RowDrawer>
      )}

      {drawer?.kind === 'create' && (
        <ReleaseOrderCreateForm
          onCreated={({ reference }) => {
            setDrawer(null);
            setNotice({ tone: 'success', message: `Đã tạo lệnh xuất ${reference}.` });
            reload();
          }}
          onCancel={() => setDrawer(null)}
        />
      )}

      {confirm?.kind === 'authorize' && (
        <ConfirmDialog
          title={`Duyệt lệnh xuất ${confirm.row.reference}?`}
          message={`${confirm.row.itemCount} container, chủ hàng ${confirm.row.consigneeName || '—'}.`}
          confirmLabel="Duyệt"
          pending={confirmPending}
          onConfirm={() => void runConfirm()}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm?.kind === 'cancel' && (
        <ConfirmDialog
          title={`Huỷ lệnh xuất ${confirm.row.reference}?`}
          message="Lệnh đã huỷ không thể khôi phục."
          confirmLabel="Huỷ lệnh"
          tone="danger"
          pending={confirmPending}
          onConfirm={() => void runConfirm()}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 3 tests.

- [ ] **Step 5: Typecheck + lint**

Run: `cd "$WT" && pnpm --filter @icd/web typecheck`
Expected: exit 0.

Run: `cd "$WT/apps/web" && npx eslint src/components/ReleaseOrdersView.tsx src/components/ReleaseOrdersView.render.test.tsx`
Expected: không lỗi.

Kiểm tra bổ sung:
```bash
cd "$WT" && grep -n "window\.prompt\|window\.confirm\|window\.alert\|consigneeName" apps/web/src/components/ReleaseOrdersView.tsx
```
Expected: 1 dòng — dòng sử dụng `confirm.row.consigneeName` trong message của ConfirmDialog authorize (đây là sử dụng hợp lệ, không phải vấn đề).

- [ ] **Step 6: Checkpoint (không commit)**

Run: `GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/web/src/components/ReleaseOrdersView.tsx apps/web/src/components/ReleaseOrdersView.render.test.tsx`
Expected: `M apps/web/src/components/ReleaseOrdersView.tsx` và `?? apps/web/src/components/ReleaseOrdersView.render.test.tsx`.

---

### Task 23: Kiểm tra toàn bộ đợt 1

**Files:** không sửa gì; chỉ chạy kiểm tra. Lỗi phát sinh thì quay lại task tương ứng sửa, rồi chạy lại cả task này.

- [ ] **Step 1: Toàn bộ test web**

Run:
```bash
cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx"
```
Expected: dòng tổng kết `fail 0` (số test tăng so với mốc Task 0).

- [ ] **Step 2: Test API của phần đã đổi**

Run:
```bash
cd "$WT" && rtk pnpm --filter @icd/api test -- movement-order
```
Expected: mọi suite PASS, bao gồm `query-movement-orders.dto.spec`, `movement-order-list-query.util.spec`, `movement-order-list.spec` và các spec movement-orders cũ có sẵn.

Run:
```bash
cd "$WT" && rtk pnpm --filter @icd/api test -- release-order
```
Expected: mọi suite PASS, bao gồm `query-release-orders.dto.spec`, `release-order-list-query.util.spec`, `release-order.service.spec` và các spec release-orders cũ.

Run:
```bash
cd "$WT" && rtk pnpm --filter @icd/api test -- status-counts
```
Expected: `status-counts.util.spec` PASS.

- [ ] **Step 3: Typecheck hai app**

Run:
```bash
cd "$WT" && pnpm --filter @icd/web typecheck
```
Expected: exit 0.

Run:
```bash
cd "$WT" && pnpm --filter @icd/api typecheck
```
Expected: chỉ còn lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`, không có lỗi mới.

- [ ] **Step 4: Lint file web mới/đã sửa**

Run:
```bash
cd "$WT/apps/web" && npx eslint \
  src/lib/order-deadline.ts \
  src/lib/order-deadline.test.ts \
  src/lib/iso6346.ts \
  src/lib/iso6346.test.ts \
  src/components/data-table/row-tone.ts \
  src/components/data-table/ConfirmDialog.tsx \
  src/components/data-table/table-overlays.render.test.tsx \
  src/components/ManifestsView.tsx \
  src/services/mappers/movement-order-row.mapper.ts \
  src/services/mappers/movement-order-row.mapper.test.ts \
  src/services/api/movement-orders.service.ts \
  src/services/mappers/release-order-row.mapper.ts \
  src/services/mappers/release-order-row.mapper.test.ts \
  src/services/api/release-orders.service.ts \
  src/components/movement-orders/movement-order-actions.ts \
  src/components/movement-orders/movement-order-actions.test.ts \
  src/components/movement-orders/movement-orders-table.tsx \
  src/components/movement-orders/movement-orders-table.test.tsx \
  src/components/movement-orders/MovementOrderDetail.tsx \
  src/components/movement-orders/MovementOrderDetail.render.test.tsx \
  src/components/movement-orders/MovementOrderCreateForm.tsx \
  src/components/movement-orders/MovementOrderCreateForm.render.test.tsx \
  src/components/MovementOrdersView.tsx \
  src/components/MovementOrdersView.render.test.tsx \
  src/components/release-orders/release-order-actions.ts \
  src/components/release-orders/release-order-actions.test.ts \
  src/components/release-orders/release-orders-table.tsx \
  src/components/release-orders/release-orders-table.test.tsx \
  src/components/release-orders/ReleaseOrderDetail.tsx \
  src/components/release-orders/ReleaseOrderDetail.render.test.tsx \
  src/components/release-orders/container-lines.ts \
  src/components/release-orders/container-lines.test.ts \
  src/components/release-orders/release-order-form.ts \
  src/components/release-orders/release-order-form.test.ts \
  src/components/release-orders/ReleaseOrderCreateForm.tsx \
  src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx \
  src/components/ReleaseOrdersView.tsx \
  src/components/ReleaseOrdersView.render.test.tsx
```
Expected: không có error.

Nếu `movement-orders.service.test.ts` được tạo ở Task 11, thêm vào lệnh trên.

- [ ] **Step 5: Lint file API mới/đã sửa**

`apps/api/package.json` có `"lint": "eslint \"src/**/*.ts\" ..."`, dùng:

Run:
```bash
cd "$WT/apps/api" && npx eslint \
  src/modules/movement-orders/dto/query-movement-orders.dto.ts \
  src/modules/movement-orders/dto/query-movement-orders.dto.spec.ts \
  src/modules/movement-orders/utils/movement-order-list-query.util.ts \
  src/modules/movement-orders/utils/movement-order-list-query.util.spec.ts \
  src/modules/movement-orders/movement-orders.service.ts \
  src/modules/movement-orders/movement-order-list.spec.ts \
  src/modules/release-orders/dtos/query-release-orders.dto.ts \
  src/modules/release-orders/dtos/query-release-orders.dto.spec.ts \
  src/modules/release-orders/utils/release-order-list-query.util.ts \
  src/modules/release-orders/utils/release-order-list-query.util.spec.ts \
  src/modules/release-orders/services/release-order.service.ts \
  src/modules/release-orders/services/release-order.service.spec.ts
```
Expected: không có error.

- [ ] **Step 6: Rà nhanh phạm vi**

Run:
```bash
cd "$WT" && GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/api/src apps/api/prisma/seed apps/web/src
```
Expected:
- dòng `M` chỉ ở các file trong Bản đồ file (Modify);
- dòng `??` là các file Create mới của đợt này; không có file lạ ngoài danh sách.

- [ ] **Step 7: Grep kiểm tra không còn mã cũ**

Run:
```bash
grep -n "window\.prompt\|window\.confirm\|window\.alert" \
  "$WT/apps/web/src/components/MovementOrdersView.tsx" \
  "$WT/apps/web/src/components/ReleaseOrdersView.tsx"
```
Expected: không có dòng nào.

Run:
```bash
grep -n "consigneeName" "$WT/apps/web/src/components/ReleaseOrdersView.tsx"
```
Expected: 1 dòng — `confirm.row.consigneeName` trong message ConfirmDialog authorize (sử dụng từ row đã qua mapper, hợp lệ, không phải vấn đề).

- [ ] **Step 8: Checkpoint** (không commit).

Run:
```bash
GIT_INDEX_FILE=D:/tmp/orders-phase1.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/movement-orders \
  apps/api/src/modules/release-orders \
  apps/web/src/lib/order-deadline.ts \
  apps/web/src/lib/iso6346.ts \
  apps/web/src/services/mappers/movement-order-row.mapper.ts \
  apps/web/src/services/api/movement-orders.service.ts \
  apps/web/src/services/mappers/release-order-row.mapper.ts \
  apps/web/src/components/data-table \
  apps/web/src/components/movement-orders \
  apps/web/src/components/release-orders \
  apps/web/src/components/MovementOrdersView.tsx \
  apps/web/src/components/ReleaseOrdersView.tsx \
  apps/web/src/components/ManifestsView.tsx \
  apps/web/src/services/api/release-orders.service.ts
```

---

### Task 24: Đóng gói patch và áp vào main (chỉ khi người dùng đồng ý)

**Files:**
- Create: `docs/superpowers/patches/2026-12-13-orders-phase-1.patch` (ngoài repo)

Ghi chú:
- Dùng index tạm từ Task 0, **không** đụng index thật của worktree, không commit.
- Chỉ `git add -N` danh sách file Create tường minh. Worktree còn nhiều file untracked từ các phiên trước (Cổng, bãi…), không được lọt vào patch.
- Các file untracked CÓ SẴN từ trước (ví dụ `release-orders/` module, `ReleaseOrdersView.tsx`, `release-orders.service.ts`) đã nằm trong index từ Task 0 — diff của chúng là phần sửa đợt này, không cần `add -N`.
- File `movement-orders.service.test.ts` chỉ thêm vào `add -N` nếu Task 11 thực sự tạo nó.
- Áp vào main **chỉ** khi người dùng trả lời đồng ý. Ở main: không `commit`, `stash`, `checkout`, `reset`, `clean`, `restore`, không `pnpm install`.

- [ ] **Step 1: Đánh dấu file mới trong index tạm**

```bash
cd "$WT"
export GIT_INDEX_FILE=D:/tmp/orders-phase1.index
git add -N -- \
  apps/api/src/modules/movement-orders/dto/query-movement-orders.dto.spec.ts \
  apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.ts \
  apps/api/src/modules/movement-orders/utils/movement-order-list-query.util.spec.ts \
  apps/api/src/modules/movement-orders/movement-order-list.spec.ts \
  apps/api/src/modules/release-orders/dtos/query-release-orders.dto.spec.ts \
  apps/api/src/modules/release-orders/utils/release-order-list-query.util.ts \
  apps/api/src/modules/release-orders/utils/release-order-list-query.util.spec.ts \
  apps/web/src/lib/order-deadline.ts \
  apps/web/src/lib/order-deadline.test.ts \
  apps/web/src/lib/iso6346.ts \
  apps/web/src/lib/iso6346.test.ts \
  apps/web/src/services/mappers/movement-order-row.mapper.ts \
  apps/web/src/services/mappers/movement-order-row.mapper.test.ts \
  apps/web/src/services/api/movement-orders.service.ts \
  apps/web/src/components/movement-orders/movement-order-actions.ts \
  apps/web/src/components/movement-orders/movement-order-actions.test.ts \
  apps/web/src/components/movement-orders/movement-orders-table.tsx \
  apps/web/src/components/movement-orders/movement-orders-table.test.tsx \
  apps/web/src/components/movement-orders/MovementOrderDetail.tsx \
  apps/web/src/components/movement-orders/MovementOrderDetail.render.test.tsx \
  apps/web/src/components/movement-orders/MovementOrderCreateForm.tsx \
  apps/web/src/components/movement-orders/MovementOrderCreateForm.render.test.tsx \
  apps/web/src/components/MovementOrdersView.render.test.tsx \
  apps/web/src/services/mappers/release-order-row.mapper.ts \
  apps/web/src/services/mappers/release-order-row.mapper.test.ts \
  apps/web/src/components/release-orders/release-order-actions.ts \
  apps/web/src/components/release-orders/release-order-actions.test.ts \
  apps/web/src/components/release-orders/release-orders-table.tsx \
  apps/web/src/components/release-orders/release-orders-table.test.tsx \
  apps/web/src/components/release-orders/ReleaseOrderDetail.tsx \
  apps/web/src/components/release-orders/ReleaseOrderDetail.render.test.tsx \
  apps/web/src/components/release-orders/container-lines.ts \
  apps/web/src/components/release-orders/container-lines.test.ts \
  apps/web/src/components/release-orders/release-order-form.ts \
  apps/web/src/components/release-orders/release-order-form.test.ts \
  apps/web/src/components/release-orders/ReleaseOrderCreateForm.tsx \
  apps/web/src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx \
  apps/web/src/components/ReleaseOrdersView.render.test.tsx
git diff --binary --stat -- apps/api/src apps/api/prisma/seed apps/web/src
unset GIT_INDEX_FILE
```

Nếu `apps/web/src/services/api/movement-orders.service.test.ts` tồn tại, thêm vào danh sách `add -N` trước khi chạy.

Expected từ `--stat`: chỉ liệt kê các file trong Bản đồ file (§8 của contract). Nếu thấy file lạ: dừng, báo người dùng.

- [ ] **Step 2: Xuất patch và kiểm tra**

```bash
cd "$WT"
mkdir -p docs/superpowers/patches
export GIT_INDEX_FILE=D:/tmp/orders-phase1.index
git diff --binary -- apps/api/src apps/api/prisma/seed apps/web/src > docs/superpowers/patches/2026-12-13-orders-phase-1.patch
unset GIT_INDEX_FILE
git -C "$MAIN" apply --check "$WT/docs/superpowers/patches/2026-12-13-orders-phase-1.patch"
```

Expected: `apply --check` im lặng, exit 0. Nếu báo lỗi: main đã đổi so với Task 0. Dừng, báo người dùng file nào lệch, **không** ép áp.

Nếu `apply --check` báo lỗi whitespace/CRLF (thường gặp do main là CRLF, WT là LF): báo người dùng và hỏi có được thử `--ignore-whitespace` không. Chỉ thử sau khi người dùng đồng ý. Không ép nếu còn lỗi sau khi thử.

- [ ] **Step 3: Hỏi người dùng**

Báo:
- Đường dẫn patch: `$WT/docs/superpowers/patches/2026-12-13-orders-phase-1.patch`
- Số file thay đổi (từ `--stat`)
- Kết quả `apply --check` (thành công hay lỗi)

Hỏi: **"Áp patch Lệnh đợt 1 vào main?"** Dừng ở đây cho tới khi người dùng trả lời.

- [ ] **Step 4: Áp vào main (chỉ sau khi người dùng đồng ý)**

```bash
git -C "$MAIN" apply "$WT/docs/superpowers/patches/2026-12-13-orders-phase-1.patch"
rtk git -C "$MAIN" status --short
```

Expected: exit 0. `status` cho thấy các file đã sửa/thêm khớp Bản đồ file.

- [ ] **Step 5: Kiểm lại trên main**

Run:
```bash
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
cd "$MAIN" && pnpm --filter @icd/web typecheck
```
Expected: exit 0.

Run:
```bash
cd "$MAIN" && rtk pnpm --filter @icd/api test -- movement-order
cd "$MAIN" && rtk pnpm --filter @icd/api test -- release-order
cd "$MAIN" && rtk pnpm --filter @icd/api test -- status-counts
```
Expected: mọi suite PASS.

- [ ] **Step 6: Checkpoint** (không commit ở cả worktree lẫn main).

---

### Task 25: Dữ liệu demo + xem giao diện (chỉ khi người dùng đồng ý)

**Files:**
- Create: `D:/tmp/orders-demo/demo_orders.py` (ngoài repo)

Ghi chú:
- API main chạy trên cổng 3002 (`http://localhost:3002/api`), web main trên cổng 5174.
- Script dùng Python thuần (`urllib`), không cần thư viện ngoài, chạy với `python -I`.
- Chế độ `check` chỉ đọc. Chế độ `apply` ghi dữ liệu qua API thật, chỉ chạy sau khi người dùng đồng ý.
- Script **không in** email, mật khẩu hay token.
- Nếu API từ chối vì thiếu dữ liệu nền: in `STOPPED — <bước>` và thoát. Không tự chèn dữ liệu.
- Endpoint authorize movement order: `POST /api/movement-orders/{id}/authorize` nhận body `{ "expiresAt": "<ISO 8601 string>" }` (DTO dùng `@Type(() => Date)`; NestJS chuyển đổi string sang Date khi nhận).
- Endpoint cancel movement order: `POST /api/movement-orders/{id}/cancel` nhận body `{ "reason": "..." }` (optional).
- Endpoint authorize release order: `PUT /api/release-orders/{id}/authorize` — không có body.
- Endpoint cancel release order: `PUT /api/release-orders/{id}/cancel` — không có body.

- [ ] **Step 1: Viết script**

```python
# D:/tmp/orders-demo/demo_orders.py
"""Demo data for orders phase 1. Usage: python -I demo_orders.py <root .env> check|apply"""
import json
import sys
import urllib.request
import urllib.error
from datetime import datetime, timedelta, timezone

sys.stdout.reconfigure(encoding='utf-8')

API = 'http://localhost:3002/api'

env = {}
for line in open(sys.argv[1], encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('#') or '=' not in line:
        continue
    k, v = line.split('=', 1)
    env[k.strip()] = v.strip().strip('"').strip("'")

mode = sys.argv[2] if len(sys.argv) > 2 else 'check'
assert mode in ('check', 'apply'), 'mode must be check or apply'


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(API + path, data=data, headers=headers, method=method)
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e:
        return {'HTTP_ERROR': e.code, 'body': json.loads(e.read() or b'{}')}


def error_of(res):
    body = res.get('body', {})
    err = body.get('error') if isinstance(body.get('error'), dict) else {}
    return f"HTTP {res['HTTP_ERROR']} {body.get('message') or err.get('message') or ''}".strip()


login = call('POST', '/auth/login', {
    'email': env['BOOTSTRAP_ADMIN_EMAIL'],
    'password': env['BOOTSTRAP_ADMIN_PASSWORD'],
})
d = login.get('data', login)
TOKEN = d.get('accessToken') or d.get('access_token')
assert TOKEN, 'login failed — API chưa chạy hoặc .env sai. Không in nội dung .env.'


def get(path):
    res = call('GET', path, token=TOKEN)
    if 'HTTP_ERROR' in res:
        sys.exit(f'GET {path}: {error_of(res)}')
    return res


def post(path, body):
    res = call('POST', path, body, token=TOKEN)
    return (None, error_of(res)) if 'HTTP_ERROR' in res else (res.get('data', res), None)


def put(path, body=None):
    res = call('PUT', path, body, token=TOKEN)
    return (None, error_of(res)) if 'HTTP_ERROR' in res else (res.get('data', res), None)


def iso_now_plus(seconds):
    """Return ISO 8601 UTC string for now + seconds."""
    dt = datetime.now(tz=timezone.utc) + timedelta(seconds=seconds)
    return dt.strftime('%Y-%m-%dT%H:%M:%S.000Z')


def iso6346_check(s10):
    """Return check digit char for a 10-char ISO 6346 prefix."""
    val = {}
    n = 10
    for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
        while n % 11 == 0:
            n += 1
        val[c] = n
        n += 1
    total = sum(
        (val[c] if c.isalpha() else int(c)) * (2 ** i)
        for i, c in enumerate(s10)
    )
    d = total % 11
    return str(0 if d == 10 else d)


def make_fallback_containers(count):
    result = []
    for i in range(1, count + 1):
        prefix = f'DMRU{i:06d}'
        result.append(prefix + iso6346_check(prefix))
    return result


# ── CHECK MODE ────────────────────────────────────────────────────────────────

mo_counts = get('/movement-orders?pageSize=1')['meta'].get('statusCounts', {})
ro_counts = get('/release-orders?pageSize=1')['meta'].get('statusCounts', {})
pending_visits_res = get('/containers?state=PENDING&pageSize=200')
pending_visits = pending_visits_res.get('data', [])

master = get('/admin/master-data')
consignees = master.get('consignees') or master.get('data', {}).get('consignees', [])
first_consignee = consignees[0] if consignees else None

print('--- Lệnh di chuyển statusCounts:', json.dumps(mo_counts, ensure_ascii=False))
print('--- Lệnh xuất hàng statusCounts:', json.dumps(ro_counts, ensure_ascii=False))
print(f'--- Container visit PENDING có sẵn: {len(pending_visits)}')
print(f'--- Consignee đầu tiên: {first_consignee["name"] if first_consignee else "(không có)"}')

mo_need = 4
ro_need = 3
print(f'--- Cần tạo: {mo_need} lệnh di chuyển (cần {mo_need} visit PENDING), '
      f'{ro_need} lệnh xuất hàng')
if len(pending_visits) < mo_need:
    print(f'WARNING: chỉ có {len(pending_visits)} visit PENDING, cần ít nhất {mo_need}.')
if not first_consignee:
    print('WARNING: không có consignee nào trong master data.')

if mode == 'check':
    sys.exit(0)

# ── APPLY MODE ────────────────────────────────────────────────────────────────

if not first_consignee:
    print('STOPPED — không có consignee trong master data. Chạy seed hoặc tạo consignee trước.')
    sys.exit(1)

# Lấy pool visit PENDING
pool = [(cv['id'], cv.get('container', {}).get('containerNumber', '?'))
        for cv in pending_visits]

# ── Lệnh di chuyển ────────────────────────────────────────────────────────────

print('\n=== Lệnh di chuyển ===')

created_mo = []
for visit_id, cn in pool:
    if len(created_mo) >= mo_need:
        break
    mo, err = post(f'/containers/{visit_id}/movement-orders', {})
    if err:
        print(f'  skip visit {cn}: {err}')
        continue
    mo_id = mo['id'] if isinstance(mo, dict) else mo
    created_mo.append((mo_id, cn))
    print(f'  tạo lệnh {mo_id[:8].upper()} cho container {cn}')

if len(created_mo) < mo_need:
    print(f'STOPPED — chỉ tạo được {len(created_mo)}/{mo_need} lệnh di chuyển. '
          f'Cần thêm container visit PENDING thuộc manifest đã nộp.')
    sys.exit(1)

# Duyệt lệnh 0: hạn +1 ngày
mo0_id, mo0_cn = created_mo[0]
_, err = post(f'/movement-orders/{mo0_id}/authorize', {'expiresAt': iso_now_plus(86400)})
if err:
    print(f'STOPPED — authorize lệnh {mo0_id[:8].upper()} (+1 ngày) thất bại: {err}')
    sys.exit(1)
print(f'  duyệt lệnh {mo0_id[:8].upper()} (hạn +1 ngày): OK')

# Duyệt lệnh 1: hạn +3 phút (để thấy "Quá hạn")
mo1_id, mo1_cn = created_mo[1]
_, err = post(f'/movement-orders/{mo1_id}/authorize', {'expiresAt': iso_now_plus(180)})
if err:
    print(f'STOPPED — authorize lệnh {mo1_id[:8].upper()} (+3 phút) thất bại: {err}')
    sys.exit(1)
print(f'  duyệt lệnh {mo1_id[:8].upper()} (hạn +3 phút, sẽ hiện "Quá hạn"): OK')

# Huỷ lệnh 2
mo2_id, mo2_cn = created_mo[2]
_, err = post(f'/movement-orders/{mo2_id}/cancel', {'reason': 'Demo huỷ'})
if err:
    print(f'STOPPED — cancel lệnh {mo2_id[:8].upper()} thất bại: {err}')
    sys.exit(1)
print(f'  huỷ lệnh {mo2_id[:8].upper()} (lý do: Demo huỷ): OK')

# Lệnh 3 giữ DRAFT
mo3_id, mo3_cn = created_mo[3]
print(f'  lệnh {mo3_id[:8].upper()} giữ ở DRAFT')

mo_counts_after = get('/movement-orders?pageSize=1')['meta'].get('statusCounts', {})
print('  statusCounts sau:', json.dumps(mo_counts_after, ensure_ascii=False))

# ── Lệnh xuất hàng ────────────────────────────────────────────────────────────

print('\n=== Lệnh xuất hàng ===')

consignee_id = first_consignee['id']

# Tìm container visit thuộc consignee này (nếu có)
all_visits_res = get(f'/containers?pageSize=200')
all_visits = all_visits_res.get('data', [])
consignee_containers = [
    cv.get('container', {}).get('containerNumber', '')
    for cv in all_visits
    if cv.get('consignee', {}) and cv['consignee'].get('id') == consignee_id
       and cv.get('container', {}).get('containerNumber')
][:3]

if consignee_containers:
    items = [{'containerNumber': cn} for cn in consignee_containers]
    print(f'  dùng container có thật của consignee: {consignee_containers}')
else:
    fallback = make_fallback_containers(3)
    items = [{'containerNumber': cn} for cn in fallback]
    print(f'  không tìm thấy container của consignee, dùng số container hợp lệ ISO 6346: {fallback}')

created_ro = []

# Tạo lệnh 0 (không validUntil)
ro0, err = post('/release-orders', {'consigneeId': consignee_id, 'items': items[:1]})
if err:
    print(f'STOPPED — tạo lệnh xuất 0 thất bại: {err}')
    sys.exit(1)
ro0_id = ro0['id']
ro0_ref = ro0.get('referenceNumber') or ro0_id[:8].upper()
created_ro.append((ro0_id, ro0_ref))
print(f'  tạo lệnh xuất {ro0_ref}: OK')

# Tạo lệnh 1 (validUntil +3 phút — sẽ thấy "Quá hạn")
ro1, err = post('/release-orders', {
    'consigneeId': consignee_id,
    'validUntil': iso_now_plus(180),
    'items': items[1:2],
})
if err:
    print(f'STOPPED — tạo lệnh xuất 1 (validUntil +3 phút) thất bại: {err}')
    sys.exit(1)
ro1_id = ro1['id']
ro1_ref = ro1.get('referenceNumber') or ro1_id[:8].upper()
created_ro.append((ro1_id, ro1_ref))
print(f'  tạo lệnh xuất {ro1_ref} (hiệu lực +3 phút, sẽ hiện "Quá hạn"): OK')

# Tạo lệnh 2
ro2, err = post('/release-orders', {'consigneeId': consignee_id, 'items': items[2:3]})
if err:
    print(f'STOPPED — tạo lệnh xuất 2 thất bại: {err}')
    sys.exit(1)
ro2_id = ro2['id']
ro2_ref = ro2.get('referenceNumber') or ro2_id[:8].upper()
created_ro.append((ro2_id, ro2_ref))
print(f'  tạo lệnh xuất {ro2_ref}: OK')

# Duyệt lệnh xuất 0
_, err = put(f'/release-orders/{ro0_id}/authorize')
if err:
    print(f'STOPPED — authorize lệnh xuất {ro0_ref} thất bại: {err}')
    sys.exit(1)
print(f'  duyệt lệnh xuất {ro0_ref}: OK')

# Huỷ lệnh xuất 2
_, err = put(f'/release-orders/{ro2_id}/cancel')
if err:
    print(f'STOPPED — cancel lệnh xuất {ro2_ref} thất bại: {err}')
    sys.exit(1)
print(f'  huỷ lệnh xuất {ro2_ref}: OK')

# Lệnh xuất 1 giữ PENDING
print(f'  lệnh xuất {ro1_ref} giữ ở PENDING')

ro_counts_after = get('/release-orders?pageSize=1')['meta'].get('statusCounts', {})
print('  statusCounts sau:', json.dumps(ro_counts_after, ensure_ascii=False))

print('\nHoàn tất. Dữ liệu demo đã sẵn sàng.')
```

- [ ] **Step 2: Chạy `check` (chỉ đọc)**

Tạo thư mục trước:
```bash
mkdir -p D:/tmp/orders-demo
```

Run:
```bash
python -I D:/tmp/orders-demo/demo_orders.py "$MAIN/.env" check
```
Expected:
- in ra `statusCounts` lệnh di chuyển và lệnh xuất hàng hiện tại;
- in ra số visit PENDING và consignee đầu tiên;
- in ra số lệnh cần tạo;
- không ghi gì vào DB.

Nếu `login failed`: API main (`http://localhost:3002/api`) chưa chạy hoặc `$MAIN/.env` chưa có `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD`. Báo người dùng, **không** in nội dung `.env`.

- [ ] **Step 3: Hỏi người dùng**

Báo kết quả `check`: số visit PENDING, consignee đầu tiên, danh sách sẽ tạo. Hỏi: **"Tạo dữ liệu demo cho bảng Lệnh?"** Dừng tới khi người dùng trả lời.

- [ ] **Step 4: Chạy `apply` (chỉ sau khi người dùng đồng ý)**

Run:
```bash
python -I D:/tmp/orders-demo/demo_orders.py "$MAIN/.env" apply
```
Expected:
- mỗi bước in kết quả;
- cuối cùng: `statusCounts` lệnh di chuyển có DRAFT ≥ 1, AUTHORIZED ≥ 2, CANCELLED ≥ 1; lệnh xuất hàng có PENDING ≥ 1, AUTHORIZED ≥ 1, CANCELLED ≥ 1.

Nếu có dòng `STOPPED — …`: dừng ở bước đó. Báo nguyên văn dòng này cho người dùng, không tự chèn dữ liệu.

- [ ] **Step 5: Xem giao diện trên main**

Mở web main cổng 5174. Tự đăng nhập bằng `D:/tmp/yardmap/login_inject_main.py`:
```bash
python -I D:/tmp/yardmap/login_inject_main.py "$MAIN/.env" D:/tmp/orders-demo/login_out.js
```
Đọc nội dung file `D:/tmp/orders-demo/login_out.js`, đưa vào `javascript_tool` trong tab main-web, rồi xoá file.

Kiểm và chụp màn hình hai view:

**Tab Lệnh di chuyển** (`http://localhost:5174/app/movement-orders`):
1. Tab mặc định "Nháp" hiện lệnh vừa tạo. Số đếm trên tab đúng.
2. Chuyển tab "Đã duyệt" → thấy 2 lệnh, 1 lệnh có nhãn "Quá hạn" màu hồng.
3. Chuyển tab "Đã huỷ" → thấy 1 lệnh.
4. Tab "Tất cả" hiển thị đủ 4 lệnh.
5. Nút thao tác dòng: DRAFT có "Duyệt" và "Huỷ"; AUTHORIZED còn hạn có "Tạo chuyến xe"; mọi dòng có "Xem".

**Tab Lệnh xuất hàng** (`http://localhost:5174/app/release-orders`):
1. Tab mặc định "Chờ duyệt" hiện lệnh giữ PENDING.
2. Tab "Đã duyệt" hiện lệnh đã authorize.
3. Tab "Đã huỷ" hiện lệnh đã cancel.
4. Lệnh PENDING có hạn ngắn hiện nhãn "Quá hạn" ở cột "Hiệu lực đến".
5. Nút thao tác: PENDING có "Duyệt" và "Huỷ"; AUTHORIZED có "Huỷ"; mọi dòng có "Xem".

**Không** bấm nút thực hiện thao tác (Duyệt, Huỷ, Tạo lệnh) trên giao diện nếu người dùng chưa yêu cầu.

- [ ] **Step 6: Checkpoint** — báo người dùng kết quả kèm ảnh chụp. Không commit.

---

## Sai khác so với spec (đã cân nhắc, giữ nguyên)

| Spec | Plan | Lý do |
|---|---|---|
| §3.4 `isOverdue(status, deadline, now)` — 3 tham số | Thêm tham số `activeStatuses: readonly string[]` trước `now` | Spec §4.3 và §5.2 đều nói danh sách trạng thái "hoạt động" do bảng truyền vào; đặt thành tham số rõ ràng để hàm thuần dùng chung cho cả 2 bảng mà không import từng file |
| §4.3 drawer Xem hiện lý do huỷ | Không hiện lý do huỷ | Bảng `MovementOrder` không có cột `cancelReason`; không đổi schema (§1.1.6); không cần placeholder |
| §2.3 gọi `releaseOrdersService.findById` trực tiếp | Gọi qua `fetchReleaseOrderRow` (bọc `findById` + mapper) | Drawer `ReleaseOrderDetail` nhận `ReleaseOrderRow` đã ánh xạ (`consignee.name`, `authorizedBy.name`, `items`); gọi thẳng `findById` trả kiểu raw khác |
| §3.3 chỉ thêm 2 trường (`type`, `validate`) vào `ConfirmDialogInput` | Thêm thêm hàm xuất `confirmInputError` | Để test được thứ tự `required → validate` bằng `renderToStaticMarkup` không có jsdom; hàm thuần tách riêng dễ kiểm tra hơn |
| §3.4 `futureDateTimeError` không nhắc trong spec | Thêm vào `lib/order-deadline.ts` | Dùng chung cho ô "Hạn lệnh" (Task 16) và ô "Hiệu lực đến" (Task 22); tránh copy logic kiểm tra datetime |
| §4.3/§5.2 `MOVEMENT_ORDER_ACTIVE_STATUSES` đặt ở đâu | Đặt tại `movement-order-actions.ts`, không tại `movement-orders-table.tsx` | Nếu đặt ở table thì actions phải import table → vòng import; đặt ở actions thì table import từ actions (đúng chiều) |
| §4.2 cột "Mã lệnh" = `orderCode` (type cũ có sẵn) | Dùng `id.slice(0, 8).toUpperCase()` tại mapper | API không trả `orderCode`; `MovementOrder` không có cột đó trong schema Prisma; theo đúng spec §4.2 (8 ký tự đầu id) |
| §5.2 `releaseOrderActions` — AUTHORIZED có thể huỷ nhờ quyền `release_order.authorize` | Giữ nguyên theo contract §6 (task 18) | Quyền `authorize` đang được dùng cho cả `cancel` ở controller; đây là quyết định của API hiện tại, không sửa trong đợt này |
| §9.4 script demo chỉ cần các container của consignee | Thêm hàm `iso6346_check` tính check digit ISO 6346 để sinh container fallback | Consignee có thể không có visit nào; cần container hợp lệ để API không từ chối dòng hàng |
| §9.4 script demo đơn giản | Script xử lý `STOPPED` và in nguyên văn rồi `sys.exit` | Đúng cách spec §9.4 mô tả ("dừng và báo rõ bước bị thiếu") |
