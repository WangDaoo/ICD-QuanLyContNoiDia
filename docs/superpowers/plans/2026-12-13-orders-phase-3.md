# Lệnh đợt 3 (Manifest) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nâng cấp API danh sách Manifest (thêm bộ lọc cột `manifestNo`/`vessel`, `sortBy` whitelist `createdAt|eta|manifestNo`, `meta.statusCounts`); viết lại `ManifestsView` trên khung bảng dày (DenseTable, useTableQuery); thêm drawer chi tiết có cây MBL→HBL với form tạo MBL/HBL ngay trong drawer; thêm form tạo Manifest trong RowDrawer.

**Architecture:** API mở rộng tại chỗ endpoint `GET /manifests`: thêm tham số lọc, `sortBy` whitelist, trả `meta.statusCounts` qua `groupBy`. Web dùng lại khung bảng từ Cổng đợt 1 (`data-table/*`, `useTableQuery`); tab Manifest theo mẫu Chuyến xe: service → mapper → actions → table → Detail → CreateForm → View. `ManifestDetail` thay thế cột phải cây MBL/HBL và 3 modal cũ bằng drawer một tầng có form inline.

**Tech Stack:** NestJS + Prisma 7 (MySQL) + class-validator + Jest (ts-jest, diagnostics bật); React 19 + Vite + Tailwind v4; test web bằng `node:test` + `tsx` + `react-dom/server`.

**Spec:** `docs/superpowers/specs/2026-12-13-orders-module-contpark-design.md` (§1.3, §3, §7, §8, §9, §10).

---

## Quy ước chung (đọc trước khi làm bất kỳ task nào)

- **Thư mục làm việc:** worktree `D:\Project\Đồ Án 4 +Mobile\icd-management\.claude\worktrees\bypass-auth-login-bb9019` (gọi tắt `$WT`). Mọi lệnh dùng đường dẫn tuyệt đối hoặc `cd "$WT"` ở đầu lệnh — cwd của shell hay bị trôi.
- **Main checkout** `D:\Project\Đồ Án 4 +Mobile\icd-management` (gọi tắt `$MAIN`) chỉ được **đọc** cho tới Task 12. Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore` ở bất kỳ đâu, không tạo worktree, không `pnpm install`, không migration, không seed.
- **Thứ tự đợt:** Plan này chạy **sau** khi đợt 2 (Lệnh kho depot) đã hoàn thành trong cùng WT. Task 0 lấy baseline sau khi đợt 2 xong.
- **File chung không đụng:** `row-tone.ts`, `ConfirmDialog.tsx`, `data-table/*`, `lib/order-deadline.ts`, `types.ts`. Các file này đợt 1 và đợt 2 đã xử lý. Nếu phát hiện cần sửa thêm, ghi rõ trong mục "Sai khác so với spec".
- **Không commit ở worktree.** (Riêng main: commit + push một lần ở Task 12 Step 7, sau khi đã áp patch và kiểm xanh.) Bước cuối mỗi task là "Checkpoint (không commit)": ghi lại file thay đổi bằng `GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "$WT" status --short -- <files của task>`, không gì khác.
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
- **Index tạm:** `D:/tmp/orders-phase3.index` — dựng ở Task 0, chụp trạng thái WT sau khi đợt 2 xong. Không chạy plan này song song với plan đợt 2 trong cùng WT.
- **Patch đích:** `docs/superpowers/patches/2026-12-13-orders-phase-3.patch` — xuất ở Task 12 sau khi người dùng đồng ý.
- Plan này áp **sau** khi patch đợt 1 và đợt 2 đã được áp vào main. Áp thêm `--ignore-whitespace` nếu `apply --check` báo lỗi whitespace/CRLF.

---

## Bản đồ file

**API (`apps/api/src`)**

| File | Việc |
|---|---|
| `modules/manifests/dto/manifest/query-manifests.dto.ts` | Sửa — thêm `manifestNo`, `vessel` + `sortBy` whitelist |
| `modules/manifests/dto/manifest/query-manifests.dto.spec.ts` | Tạo — test DTO mới |
| `modules/manifests/utils/manifest-list-query.util.ts` | Tạo — dựng `where`/`orderBy` |
| `modules/manifests/utils/manifest-list-query.util.spec.ts` | Tạo — test util |
| `modules/manifests/services/manifest.service.ts` | Sửa `list` — dùng util + `statusCounts` |
| `modules/manifests/manifest-list.spec.ts` | Tạo — test `list` |

**Web (`apps/web/src`)**

| File | Việc |
|---|---|
| `services/mappers/manifest-row.mapper.ts` | Tạo — ánh xạ response → `ManifestRow` phẳng |
| `services/mappers/manifest-row.mapper.test.ts` | Tạo — test mapper |
| `services/api/manifests.service.ts` | Tạo — `fetchManifestPage`, `fetchManifestTree` |
| `components/manifests/manifest-actions.ts` | Tạo — `manifestActions`, `MANIFEST_ACTIVE_STATUSES` |
| `components/manifests/manifest-actions.test.ts` | Tạo — test thuần |
| `components/manifests/manifests-table.tsx` | Tạo — `TableConfig`, cột, `normalizeManifestFilter` |
| `components/manifests/manifests-table.test.tsx` | Tạo — test bảng |
| `components/manifests/manifest-mbl-form.ts` | Tạo — `validateMblForm` |
| `components/manifests/manifest-mbl-form.test.ts` | Tạo — test thuần |
| `components/manifests/manifest-hbl-form.ts` | Tạo — `validateHblForm` |
| `components/manifests/manifest-hbl-form.test.ts` | Tạo — test thuần |
| `components/manifests/ManifestDetail.tsx` | Tạo — drawer Xem có cây MBL→HBL + form tạo MBL/HBL inline |
| `components/manifests/ManifestDetail.render.test.tsx` | Tạo — render test |
| `components/manifests/ManifestCreateForm.tsx` | Tạo — form tạo Manifest trong RowDrawer |
| `components/manifests/ManifestCreateForm.render.test.tsx` | Tạo — render test |
| `components/ManifestsView.tsx` | Viết lại — ghép bảng, drawer, actions; bỏ ISO card, card list, cây phải, 3 modal |
| `components/ManifestsView.render.test.tsx` | Tạo — render test |

Không đổi: `App.tsx`, `AppContext.tsx`, `types.ts`, `navigation-modules.ts`, schema Prisma, `row-tone.ts`, `ConfirmDialog.tsx`, `data-table/*`, `lib/order-deadline.ts`.

---

### Task 0: Mốc so sánh (baseline) trong index tạm

Mục đích: cuối đợt (Task 12) xuất được patch chỉ chứa thay đổi của đợt 3. Không đụng index thật của worktree.

**Files:** không sửa file nào.

- [ ] **Step 1: Kiểm các file tracked sẽ sửa trong worktree giống hệt main**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$WT"
for f in \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.ts \
  apps/api/src/modules/manifests/services/manifest.service.ts \
  apps/web/src/components/ManifestsView.tsx; do
  diff -q --strip-trailing-cr "$WT/$f" "$MAIN/$f" && echo "SAME $f" || echo "DIFF $f"
done
```

Expected: tất cả `SAME`. Nếu có file nào `DIFF`: **dừng ngay**, báo người dùng — main chưa áp patch đợt 1+2, hoặc có thay đổi chưa đồng bộ giữa WT và main.

- [ ] **Step 2: Tạo index tạm làm mốc**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$WT"
export GIT_INDEX_FILE="D:/tmp/orders-phase3.index"
rm -f "$GIT_INDEX_FILE"
git read-tree HEAD
git add -A -- apps/api/src apps/api/prisma/seed apps/web/src
unset GIT_INDEX_FILE
```

Expected: lệnh chạy không có lỗi. File `D:/tmp/orders-phase3.index` tồn tại (kiểm bằng `ls -la D:/tmp/orders-phase3.index`). `rtk git status` của index thật không đổi.

- [ ] **Step 3: Đo mốc baseline**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
# Web test toàn bộ — ghi lại số pass/fail
cd "$WT/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx" 2>&1 | tail -8
```

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
# API test manifest — ghi lại kết quả
cd "$WT" && rtk pnpm --filter @icd/api test -- manifest 2>&1 | tail -5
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
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- apps/api/src apps/web/src
```

Expected: không có dòng nào (index vừa tạo khớp với trạng thái WT hiện tại).

---

### Task 1: DTO Manifest — bộ lọc cột + `sortBy` whitelist

**Files:**
- Modify: `apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.ts`
- Create (Test): `apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts
import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryManifestsDto } from './query-manifests.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryManifestsDto, raw);
  return { dto, errors: validateSync(dto).map((e) => e.property) };
}

describe('QueryManifestsDto', () => {
  it('nhận manifestNo, vessel và sortBy hợp lệ', () => {
    const { dto, errors } = check({
      manifestNo: 'MNF-01',
      vessel: 'EVER GIVEN',
      sortBy: 'eta',
      sortOrder: 'asc',
      page: '1',
      pageSize: '20',
    });
    expect(errors).toEqual([]);
    expect(dto.manifestNo).toBe('MNF-01');
    expect(dto.vessel).toBe('EVER GIVEN');
    expect(dto.sortBy).toBe('eta');
  });

  it('từ chối sortBy ngoài whitelist', () => {
    expect(check({ sortBy: 'vesselName' }).errors).toEqual(['sortBy']);
  });

  it('từ chối manifestNo dài hơn 50 ký tự', () => {
    expect(check({ manifestNo: 'X'.repeat(51) }).errors).toEqual(['manifestNo']);
  });

  it('từ chối vessel dài hơn 50 ký tự', () => {
    expect(check({ vessel: 'X'.repeat(51) }).errors).toEqual(['vessel']);
  });

  it('giữ search, status, shippingLineId, etaFrom, etaTo hợp lệ như cũ', () => {
    const { errors, dto } = check({
      search: 'test',
      status: 'DRAFT',
      shippingLineId: '00000000-0000-4000-8000-000000000001',
      etaFrom: '2026-01-01T00:00:00.000Z',
      etaTo: '2026-12-31T00:00:00.000Z',
    });
    expect(errors).toEqual([]);
    expect(dto.status).toBe('DRAFT');
  });

  it('sortBy = manifestNo là hợp lệ', () => {
    expect(check({ sortBy: 'manifestNo' }).errors).toEqual([]);
  });

  it('sortBy = createdAt là hợp lệ', () => {
    expect(check({ sortBy: 'createdAt' }).errors).toEqual([]);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-manifests.dto`

Expected FAIL — test 2 nhận `[]` thay vì `['sortBy']` (PaginationQueryDto không có `@IsIn` cho `sortBy`); test 3 nhận `[]` thay vì `['manifestNo']` (trường chưa tồn tại).

- [ ] **Step 3: Cài đặt — thay toàn bộ file DTO**

```ts
// apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.ts
import { Transform } from 'class-transformer';

import {
  IsEnum,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { ManifestStatus } from '../../../../generated/prisma/client';

export const MANIFEST_SORT_FIELDS = ['createdAt', 'eta', 'manifestNo'] as const;
export type ManifestSortField = (typeof MANIFEST_SORT_FIELDS)[number];
export const MANIFEST_FILTER_MAX_LENGTH = 50;

export class QueryManifestsDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  search?: string;

  @IsOptional()
  @IsEnum(ManifestStatus)
  status?: ManifestStatus;

  @IsOptional()
  @IsUUID()
  shippingLineId?: string;

  @IsOptional()
  @IsISO8601()
  etaFrom?: string;

  @IsOptional()
  @IsISO8601()
  etaTo?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MANIFEST_FILTER_MAX_LENGTH)
  manifestNo?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MANIFEST_FILTER_MAX_LENGTH)
  vessel?: string;

  @IsOptional()
  @IsIn([...MANIFEST_SORT_FIELDS])
  override sortBy?: ManifestSortField = undefined;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- query-manifests.dto`

Expected PASS, 7 tests.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.ts \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts
```

Expected: thấy `query-manifests.dto.ts` (sửa, so với index) và `query-manifests.dto.spec.ts` (mới).

---

### Task 2: `where`/`orderBy` cho danh sách Manifest

**Files:**
- Create: `apps/api/src/modules/manifests/utils/manifest-list-query.util.ts`
- Create (Test): `apps/api/src/modules/manifests/utils/manifest-list-query.util.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/manifests/utils/manifest-list-query.util.spec.ts
import 'reflect-metadata';

import { ManifestStatus, Prisma } from '../../../generated/prisma/client';
import { QueryManifestsDto } from '../dto/manifest/query-manifests.dto';
import {
  buildManifestListOrderBy,
  buildManifestListWhere,
} from './manifest-list-query.util';

const query = (values: Partial<QueryManifestsDto>) =>
  Object.assign(new QueryManifestsDto(), values);

describe('buildManifestListWhere', () => {
  it('phạm vi theo icdId khi không có bộ lọc', () => {
    expect(buildManifestListWhere('icd-1', query({}))).toEqual({ icdId: 'icd-1' });
  });

  it('thêm status và shippingLineId ở cấp cao nhất', () => {
    expect(
      buildManifestListWhere(
        'icd-1',
        query({ status: ManifestStatus.DRAFT, shippingLineId: 'sl-1' }),
      ),
    ).toEqual({
      icdId: 'icd-1',
      status: 'DRAFT',
      shippingLineId: 'sl-1',
    });
  });

  it('bỏ status khi includeStatus: false', () => {
    expect(
      buildManifestListWhere(
        'icd-1',
        query({ status: ManifestStatus.DRAFT }),
        { includeStatus: false },
      ),
    ).toEqual({ icdId: 'icd-1' });
  });

  it('eta range đặt ở cấp cao nhất', () => {
    const where = buildManifestListWhere(
      'icd-1',
      query({ etaFrom: '2026-01-01T00:00:00.000Z', etaTo: '2026-12-31T00:00:00.000Z' }),
    );
    expect(where.eta).toEqual({
      gte: new Date('2026-01-01T00:00:00.000Z'),
      lte: new Date('2026-12-31T00:00:00.000Z'),
    });
    expect(where).not.toHaveProperty('AND');
  });

  it('search đưa vào AND dưới dạng OR 3 nhánh, không đặt OR ở gốc', () => {
    const where = buildManifestListWhere('icd-1', query({ search: 'EVER' }));
    expect(where.AND).toEqual([
      {
        OR: [
          { manifestNo: { contains: 'EVER' } },
          { vesselName: { contains: 'EVER' } },
          { voyageNo: { contains: 'EVER' } },
        ],
      },
    ]);
    expect(where).not.toHaveProperty('OR');
  });

  it('vessel tạo OR [vesselName contains, voyageNo contains] trong AND', () => {
    const where = buildManifestListWhere('icd-1', query({ vessel: 'COSCO' }));
    expect(where.AND).toEqual([
      {
        OR: [
          { vesselName: { contains: 'COSCO' } },
          { voyageNo: { contains: 'COSCO' } },
        ],
      },
    ]);
  });

  it('manifestNo tạo đúng nhánh trong AND', () => {
    const where = buildManifestListWhere('icd-1', query({ manifestNo: 'MNF-01' }));
    expect(where.AND).toEqual([{ manifestNo: { contains: 'MNF-01' } }]);
  });

  it('search + vessel cùng lúc → AND có 2 phần tử', () => {
    const where = buildManifestListWhere('icd-1', query({ search: 'EVER', vessel: 'COSCO' }));
    const and = where.AND as Prisma.ManifestWhereInput[];
    expect(and).toHaveLength(2);
    // search OR đầu tiên
    expect(and[0]).toHaveProperty('OR');
    expect((and[0] as { OR: unknown[] }).OR).toHaveLength(3);
    // vessel OR thứ hai
    expect(and[1]).toHaveProperty('OR');
    expect((and[1] as { OR: unknown[] }).OR).toHaveLength(2);
  });

  it('chuỗi toàn khoảng trắng bị bỏ', () => {
    expect(
      buildManifestListWhere('icd-1', query({ search: '   ', vessel: '  ', manifestNo: ' ' })),
    ).toEqual({ icdId: 'icd-1' });
  });

  it('luôn có icdId dù có nhiều bộ lọc', () => {
    const where = buildManifestListWhere(
      'icd-2',
      query({ search: 'x', vessel: 'y', manifestNo: 'z' }),
    );
    expect(where.icdId).toBe('icd-2');
  });
});

describe('buildManifestListOrderBy', () => {
  it('mặc định createdAt desc + id tiebreaker', () => {
    expect(buildManifestListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('dùng sortBy eta + sortOrder asc', () => {
    expect(
      buildManifestListOrderBy(query({ sortBy: 'eta', sortOrder: 'asc' })),
    ).toEqual([{ eta: 'asc' }, { id: 'asc' }]);
  });

  it('manifestNo mặc định desc', () => {
    expect(buildManifestListOrderBy(query({ sortBy: 'manifestNo' }))).toEqual([
      { manifestNo: 'desc' },
      { id: 'desc' },
    ]);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- manifest-list-query.util`

Expected FAIL — `Cannot find module './manifest-list-query.util'` hoặc tương đương.

- [ ] **Step 3: Cài đặt**

```ts
// apps/api/src/modules/manifests/utils/manifest-list-query.util.ts
import type { Prisma } from '../../../generated/prisma/client';
import type {
  ManifestSortField,
  QueryManifestsDto,
} from '../dto/manifest/query-manifests.dto';

type SortOrder = 'asc' | 'desc';

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function buildManifestListWhere(
  icdId: string,
  query: QueryManifestsDto,
  options: { includeStatus?: boolean } = {},
): Prisma.ManifestWhereInput {
  const where: Prisma.ManifestWhereInput = { icdId };

  if (options.includeStatus !== false && query.status) where.status = query.status;
  if (query.shippingLineId) where.shippingLineId = query.shippingLineId;

  if (query.etaFrom || query.etaTo) {
    where.eta = {
      ...(query.etaFrom ? { gte: new Date(query.etaFrom) } : {}),
      ...(query.etaTo ? { lte: new Date(query.etaTo) } : {}),
    };
  }

  const and: Prisma.ManifestWhereInput[] = [];

  const search = text(query.search);
  if (search) {
    and.push({
      OR: [
        { manifestNo: { contains: search } },
        { vesselName: { contains: search } },
        { voyageNo: { contains: search } },
      ],
    });
  }

  const vessel = text(query.vessel);
  if (vessel) {
    and.push({
      OR: [
        { vesselName: { contains: vessel } },
        { voyageNo: { contains: vessel } },
      ],
    });
  }

  const manifestNo = text(query.manifestNo);
  if (manifestNo) {
    and.push({ manifestNo: { contains: manifestNo } });
  }

  if (and.length > 0) where.AND = and;
  return where;
}

const ORDER_BY: Record<
  ManifestSortField,
  (order: SortOrder) => Prisma.ManifestOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  eta: (order) => ({ eta: order }),
  manifestNo: (order) => ({ manifestNo: order }),
};

export function buildManifestListOrderBy(
  query: QueryManifestsDto,
): Prisma.ManifestOrderByWithRelationInput[] {
  const order: SortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  return [ORDER_BY[query.sortBy ?? 'createdAt'](order), { id: order }];
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- manifest-list-query.util`

Expected PASS, 12 tests.

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.ts \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.spec.ts
```

Expected: cả hai file xuất hiện dưới dạng mới (chưa có trong index).

---

### Task 3: `ManifestService.list` dùng util + `statusCounts`

**Files:**
- Modify: `apps/api/src/modules/manifests/services/manifest.service.ts`
- Create (Test): `apps/api/src/modules/manifests/manifest-list.spec.ts`

- [ ] **Step 1: Viết test fail**

```ts
// apps/api/src/modules/manifests/manifest-list.spec.ts
import 'reflect-metadata';

import { ManifestStatus } from '../../generated/prisma/client';
import { QueryManifestsDto } from './dto/manifest/query-manifests.dto';
import { ManifestService } from './services/manifest.service';

function setup() {
  const manifest = {
    count: jest.fn(async () => 3),
    findMany: jest.fn(async () => []),
    groupBy: jest.fn(async () => [
      { status: 'DRAFT', _count: { _all: 2 } },
      { status: 'SUBMITTED', _count: { _all: 1 } },
    ]),
  };
  const service = Reflect.construct(ManifestService, [{ manifest }]) as ManifestService;
  return { service, manifest };
}

const query = (values: Partial<QueryManifestsDto>) =>
  Object.assign(new QueryManifestsDto(), values);

describe('ManifestService.list', () => {
  it('meta có statusCounts đủ 3 trạng thái + ALL; trạng thái không có bản ghi = 0', async () => {
    const { service } = setup();
    const result = await service.list('icd-1', query({}));
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 3,
      totalPages: 1,
      statusCounts: {
        ALL: 3,
        DRAFT: 2,
        SUBMITTED: 1,
        CANCELLED: 0,
      },
    });
  });

  it('count nhận where có status; groupBy nhận where không có status', async () => {
    const { service, manifest } = setup();
    await service.list('icd-1', query({ status: ManifestStatus.DRAFT }));
    expect(manifest.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ status: 'DRAFT', icdId: 'icd-1' }),
    });
    expect(manifest.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { icdId: 'icd-1' },
      _count: { _all: true },
    });
  });

  it('findMany nhận orderBy mảng, skip, take, include đúng', async () => {
    const { service, manifest } = setup();
    await service.list('icd-1', query({ sortBy: 'eta', sortOrder: 'asc' }));
    expect(manifest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ eta: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
        include: expect.objectContaining({ shippingLine: true }),
      }),
    );
  });

  it('luôn có icdId trong where dù có nhiều bộ lọc', async () => {
    const { service, manifest } = setup();
    await service.list('icd-1', query({ manifestNo: 'MNF', vessel: 'COSCO' }));
    expect(manifest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ icdId: 'icd-1' }),
      }),
    );
  });
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- manifest-list.spec`

Expected FAIL — test 1: `meta` thiếu `statusCounts`; test 2: `manifest.groupBy` không được gọi; test 3: `findMany` nhận `orderBy: { createdAt: 'desc' }` (plain object) thay vì mảng.

- [ ] **Step 3: Cài đặt — sửa `manifest.service.ts`**

Thêm hai dòng import ở cuối khối import hiện có (đặt sau dòng `import { generateManifestNumber }...`):

```ts
import { buildManifestListOrderBy, buildManifestListWhere } from '../utils/manifest-list-query.util';
import { toStatusCounts } from '../../../common/utils/status-counts.util';
```

Thay **toàn bộ** method `list` (từ dòng `async list(icdId: string, query: QueryManifestsDto) {` tới dấu `}` đóng ngay trước `async getDetail(`) bằng:

```ts
  async list(icdId: string, query: QueryManifestsDto) {
    const page = query.page || 1;
    const pageSize = query.pageSize;
    const skip = (page - 1) * pageSize;
    const where = buildManifestListWhere(icdId, query);
    const countWhere = buildManifestListWhere(icdId, query, { includeStatus: false });

    const [total, items] = await Promise.all([
      this.prisma.manifest.count({ where }),
      this.prisma.manifest.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: buildManifestListOrderBy(query),
        include: {
          shippingLine: true,
          createdByUser: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          _count: {
            select: {
              masterBls: true,
            },
          },
        },
      }),
    ]);
    const groups = await this.prisma.manifest.groupBy({
      by: ['status'],
      where: countWhere,
      _count: { _all: true },
    });

    return {
      data: items.map(ManifestMapper.toManifestResponse),
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(ManifestStatus), groups),
      },
    };
  }
```

> **Dự phòng lỗi TS "excessively deep":** Nếu `pnpm --filter @icd/api typecheck` báo "Type instantiation is excessively deep", giữ nguyên cấu trúc tách `groupBy` ra ngoài `Promise.all` như trên — đã tách sẵn.

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "$WT" && rtk pnpm --filter @icd/api test -- manifest-list.spec`

Expected PASS, 4 tests.

Run: `cd "$WT" && pnpm --filter @icd/api typecheck`

Expected: không có lỗi mới (chỉ TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`, nếu còn).

- [ ] **Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/api/src/modules/manifests/services/manifest.service.ts \
  apps/api/src/modules/manifests/manifest-list.spec.ts
```

Expected: `manifest.service.ts` xuất hiện dưới dạng đã sửa (so với index), `manifest-list.spec.ts` xuất hiện dưới dạng mới.

---

### Task 4: Mapper dòng + service đọc danh sách và cây Manifest

**Files:**
- Create: `apps/web/src/services/mappers/manifest-row.mapper.ts`
- Create (Test): `apps/web/src/services/mappers/manifest-row.mapper.test.ts`
- Create: `apps/web/src/services/api/manifests.service.ts`

Ghi chú: Không viết test riêng cho `manifests.service.ts` (lý do: `apiClient` là singleton cấp module dùng `localStorage` và `import.meta.env`, không khởi tạo được trong `node:test` không có DOM). `fetchManifestPage` và `fetchManifestTree` là hàm đơn giản nối `apiClient.get` với mapper; tính đúng xác nhận qua typecheck (Step 7) và demo (Task 13).

Nguồn trường trong response (`ManifestMapper.toManifestResponse`): `id`, `manifestNo`, `vesselName`, `voyageNo`, `eta`, `portOfLoading`, `portOfDischarge`, `status`, `createdAt`, `shippingLine.name`, `shippingLine.id`, `createdByUser.name`, `masterBlCount` (`_count.masterBls`).

- [ ] **Step 1: Viết test fail cho mapper**

```ts
// apps/web/src/services/mappers/manifest-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MANIFEST_STATUSES, mapManifestRow } from './manifest-row.mapper';

test('ánh xạ đầy đủ các trường từ response', () => {
  const record = {
    id: 'abcd1234-5678-90ab-cdef-1234567890ab',
    manifestNo: 'MNF-001',
    vesselName: 'EVER GIVEN',
    voyageNo: '001W',
    eta: '2026-12-15T00:00:00.000Z',
    portOfLoading: 'VNSGN (Cát Lái)',
    portOfDischarge: 'VNICD (ICD Hưng Yên)',
    status: 'DRAFT',
    createdAt: '2026-12-01T00:00:00.000Z',
    shippingLine: { id: 'sl-1', name: 'Evergreen', scacCode: 'EGLV' },
    createdByUser: { id: 'u-1', name: 'Nguyễn Văn Admin', email: 'admin@icd.vn' },
    masterBlCount: 3,
  };
  const row = mapManifestRow(record);
  assert.equal(row.id, 'abcd1234-5678-90ab-cdef-1234567890ab');
  assert.equal(row.code, 'ABCD1234');
  assert.equal(row.manifestNo, 'MNF-001');
  assert.equal(row.vesselName, 'EVER GIVEN');
  assert.equal(row.voyageNo, '001W');
  assert.equal(row.eta, '2026-12-15T00:00:00.000Z');
  assert.equal(row.portOfLoading, 'VNSGN (Cát Lái)');
  assert.equal(row.portOfDischarge, 'VNICD (ICD Hưng Yên)');
  assert.equal(row.status, 'DRAFT');
  assert.equal(row.shippingLineName, 'Evergreen');
  assert.equal(row.shippingLineId, 'sl-1');
  assert.equal(row.createdByName, 'Nguyễn Văn Admin');
  assert.equal(row.masterBlCount, 3);
  assert.equal(row.createdAt, '2026-12-01T00:00:00.000Z');
});

test('trả chuỗi rỗng và 0 khi trường lồng bị thiếu', () => {
  const row = mapManifestRow({ id: 'aaaabbbb-cccc-dddd-eeee-ffffffffffff' });
  assert.equal(row.code, 'AAAABBBB');
  assert.equal(row.shippingLineName, '');
  assert.equal(row.shippingLineId, '');
  assert.equal(row.createdByName, '');
  assert.equal(row.masterBlCount, 0);
  assert.equal(row.status, 'DRAFT');
});

test('status không hợp lệ dùng fallback DRAFT; MANIFEST_STATUSES đủ 3 giá trị', () => {
  const row = mapManifestRow({ id: 'aaaabbbb-0000-0000-0000-000000000000', status: 'UNKNOWN_X' });
  assert.equal(row.status, 'DRAFT');
  assert.deepEqual([...MANIFEST_STATUSES], ['DRAFT', 'SUBMITTED', 'CANCELLED']);
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/services/mappers/manifest-row.mapper.test.ts`

Expected: FAIL — `Cannot find module './manifest-row.mapper'`

- [ ] **Step 3: Cài đặt `manifest-row.mapper.ts`**

```ts
// apps/web/src/services/mappers/manifest-row.mapper.ts
import type { Manifest } from '../../types';
import { asEnum, asNumber, asRecord, asString } from './api-response.mapper';

export type ManifestStatus = Manifest['status'];

export const MANIFEST_STATUSES: readonly ManifestStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'CANCELLED',
];

export interface ManifestRow {
  id: string;
  code: string;
  status: ManifestStatus;
  manifestNo: string;
  vesselName: string;
  voyageNo: string;
  eta: string;
  portOfLoading: string;
  portOfDischarge: string;
  shippingLineName: string;
  shippingLineId: string;
  masterBlCount: number;
  createdByName: string;
  createdAt: string;
}

export function mapManifestRow(record: Record<string, unknown>): ManifestRow {
  const shippingLine = asRecord(record.shippingLine);
  const createdByUser = asRecord(record.createdByUser);
  const id = asString(record.id);
  return {
    id,
    code: id.slice(0, 8).toUpperCase(),
    status: asEnum(record.status, MANIFEST_STATUSES, 'DRAFT'),
    manifestNo: asString(record.manifestNo),
    vesselName: asString(record.vesselName),
    voyageNo: asString(record.voyageNo),
    eta: asString(record.eta),
    portOfLoading: asString(record.portOfLoading),
    portOfDischarge: asString(record.portOfDischarge),
    shippingLineName: asString(shippingLine.name),
    shippingLineId: asString(shippingLine.id),
    masterBlCount: asNumber(record.masterBlCount, 0),
    createdByName: asString(createdByUser.name),
    createdAt: asString(record.createdAt),
  };
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 3 tests.

- [ ] **Step 5: Cài đặt `manifests.service.ts`**

`fetchManifestTree` gọi GET /manifests/:id/master-bls?pageSize=200, rồi song song GET /manifests/:id/master-bls/:mblId/house-bls?pageSize=200 cho từng MBL. Dữ liệu trả về dùng trực tiếp trong `ManifestDetail` (không qua mapper bảng).

```ts
// apps/web/src/services/api/manifests.service.ts
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapManifestRow, type ManifestRow } from '../mappers/manifest-row.mapper';
import { asRecord, asRecords, asString } from '../mappers/api-response.mapper';
import { apiClient } from './client';

/** Đọc danh sách manifest (spec §7.1). Ghi vẫn qua AppContext. */
export function fetchManifestPage(params: TableApiParams): Promise<TablePage<ManifestRow>> {
  return apiClient
    .get<unknown>('/manifests', { params })
    .then((body) => mapTablePage(body, mapManifestRow));
}

export interface MblTree {
  id: string;
  mblNumber: string;
  shippingLineName: string;
  houseBlCount: number;
  houseBls: HblTree[];
}

export interface HblTree {
  id: string;
  hblNumber: string;
  consigneeName: string;
  clearingAgentName: string;
  cargoDescription: string;
  grossWeight: number;
  packageCount: number;
}

/** Tải cây MBL→HBL cho một manifest (spec §7.4). */
export async function fetchManifestTree(manifestId: string): Promise<MblTree[]> {
  const mblRes = await apiClient.get<unknown>(`/manifests/${manifestId}/master-bls`, {
    params: { pageSize: 200, page: 1 },
  });
  const mblData = asRecord(mblRes);
  const mblItems = asRecords(mblData.data ?? (mblData as Record<string, unknown>).items ?? []);

  const trees = await Promise.all(
    mblItems.map(async (mbl) => {
      const mblId = asString(mbl.id);
      const hblRes = await apiClient.get<unknown>(
        `/manifests/${manifestId}/master-bls/${mblId}/house-bls`,
        { params: { pageSize: 200, page: 1 } },
      );
      const hblData = asRecord(hblRes);
      const hblItems = asRecords(hblData.data ?? (hblData as Record<string, unknown>).items ?? []);
      const slRec = asRecord(mbl.shippingLine);
      return {
        id: mblId,
        mblNumber: asString(mbl.mblNumber),
        shippingLineName: asString(slRec.name),
        houseBlCount: hblItems.length,
        houseBls: hblItems.map((hbl) => {
          const consRec = asRecord(hbl.consignee);
          const caRec = asRecord(hbl.clearingAgent);
          return {
            id: asString(hbl.id),
            hblNumber: asString(hbl.hblNumber),
            consigneeName: asString(consRec.name),
            clearingAgentName: asString(caRec.name),
            cargoDescription: asString(hbl.cargoDescription),
            grossWeight: typeof hbl.grossWeight === 'number' ? hbl.grossWeight : 0,
            packageCount: typeof hbl.packageCount === 'number' ? hbl.packageCount : 0,
          };
        }),
      };
    }),
  );
  return trees;
}
```

- [ ] **Step 6: Typecheck web**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck`

Expected: exit 0.

- [ ] **Step 7: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/services/mappers/manifest-row.mapper.ts \
  apps/web/src/services/mappers/manifest-row.mapper.test.ts \
  apps/web/src/services/api/manifests.service.ts
```

Expected: 3 dòng `??` (file mới).

---

### Task 5: Nút thao tác Manifest (`manifestActions`)

**Files:**
- Create: `apps/web/src/components/manifests/manifest-actions.ts`
- Create (Test): `apps/web/src/components/manifests/manifest-actions.test.ts`

Ghi chú: `MANIFEST_ACTIVE_STATUSES` đặt trong file này để tránh vòng import `actions → table → actions`. `manifest-actions.ts` không import `manifest-actions.ts` từ chính mình.

- [ ] **Step 1: Viết test fail**

```ts
// apps/web/src/components/manifests/manifest-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MANIFEST_ACTION_LABELS,
  MANIFEST_ACTIVE_STATUSES,
  manifestActions,
} from './manifest-actions';

const user = (...codes: string[]) => ({ permissionCodes: codes });
const all = user('*');

test('DRAFT với đủ quyền → submit, cancel, view', () => {
  assert.deepEqual(
    manifestActions({ status: 'DRAFT' }, all),
    ['submit', 'cancel', 'view'],
  );
});

test('DRAFT chỉ có manifest.read → chỉ view', () => {
  assert.deepEqual(
    manifestActions({ status: 'DRAFT' }, user('manifest.read')),
    ['view'],
  );
});

test('DRAFT chỉ có manifest.submit → submit, view', () => {
  assert.deepEqual(
    manifestActions({ status: 'DRAFT' }, user('manifest.submit', 'manifest.read')),
    ['submit', 'view'],
  );
});

test('SUBMITTED với đủ quyền → cancel, view', () => {
  assert.deepEqual(
    manifestActions({ status: 'SUBMITTED' }, all),
    ['cancel', 'view'],
  );
});

test('SUBMITTED chỉ có manifest.read → chỉ view', () => {
  assert.deepEqual(
    manifestActions({ status: 'SUBMITTED' }, user('manifest.read')),
    ['view'],
  );
});

test('CANCELLED → chỉ view khi có manifest.read', () => {
  assert.deepEqual(
    manifestActions({ status: 'CANCELLED' }, all),
    ['view'],
  );
});

test('không có quyền nào → danh sách rỗng', () => {
  assert.deepEqual(manifestActions({ status: 'DRAFT' }, {}), []);
  assert.deepEqual(manifestActions({ status: 'SUBMITTED' }, {}), []);
});

test('nhãn hành động đầy đủ bằng tiếng Việt', () => {
  assert.deepEqual(MANIFEST_ACTION_LABELS, {
    submit: 'Nộp',
    cancel: 'Huỷ',
    view: 'Xem',
  });
});

test('MANIFEST_ACTIVE_STATUSES chứa DRAFT và SUBMITTED', () => {
  assert.deepEqual([...MANIFEST_ACTIVE_STATUSES], ['DRAFT', 'SUBMITTED']);
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/manifests/manifest-actions.test.ts`

Expected: FAIL — `Cannot find module './manifest-actions'`

- [ ] **Step 3: Cài đặt `manifest-actions.ts`**

```ts
// apps/web/src/components/manifests/manifest-actions.ts
import { hasWebPermission } from '../../services/permissions';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';

export type ManifestActionKind = 'submit' | 'cancel' | 'view';

export const MANIFEST_ACTION_LABELS: Record<ManifestActionKind, string> = {
  submit: 'Nộp',
  cancel: 'Huỷ',
  view: 'Xem',
};

/**
 * Danh sách trạng thái còn hiệu lực — đặt ở đây (không phải manifests-table)
 * để tránh vòng import: actions → table → actions.
 * manifests-table.tsx import lại từ đây.
 */
export const MANIFEST_ACTIVE_STATUSES = ['DRAFT', 'SUBMITTED'] as const;

type ActionRow = Pick<ManifestRow, 'status'>;

/** Nút nào hiện trên dòng manifest, theo đúng thứ tự (spec §7.3). */
export function manifestActions(
  row: ActionRow,
  user: { permissionCodes?: string[] },
): ManifestActionKind[] {
  const can = (permission: string) => hasWebPermission(user, permission);
  const actions: ManifestActionKind[] = [];
  if (row.status === 'DRAFT') {
    if (can('manifest.submit')) actions.push('submit');
    if (can('manifest.cancel')) actions.push('cancel');
  }
  if (row.status === 'SUBMITTED') {
    if (can('manifest.cancel')) actions.push('cancel');
  }
  if (can('manifest.read')) actions.push('view');
  return actions;
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 9 tests.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/manifests/manifest-actions.ts \
  apps/web/src/components/manifests/manifest-actions.test.ts
```

Expected: 2 dòng `??`.

---

### Task 6: Cấu hình bảng + cột Manifest

**Files:**
- Create: `apps/web/src/components/manifests/manifests-table.tsx`
- Create (Test): `apps/web/src/components/manifests/manifests-table.test.tsx`

Ghi chú: `MANIFEST_ACTIVE_STATUSES` import từ `'./manifest-actions'`. Cột "Thao tác" do `DenseTable` tự vẽ qua `rowActions`, không khai báo cột ở đây. Hàm `normalizeManifestFilter` giống mẫu `normalizeMovementOrderFilter` ở `movement-orders-table.tsx` nhưng không in hoa (chỉ trim).

- [ ] **Step 1: Viết test fail**

```tsx
// apps/web/src/components/manifests/manifests-table.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import {
  MANIFESTS_TABLE,
  MANIFEST_STATUS_OPTIONS,
  manifestColumns,
  manifestRowTone,
  normalizeManifestFilter,
} from './manifests-table';

const baseRow: ManifestRow = {
  id: 'abcd1234-5678-90ab-cdef-1234567890ab',
  code: 'ABCD1234',
  status: 'DRAFT',
  manifestNo: 'MNF-001',
  vesselName: 'EVER GIVEN',
  voyageNo: '001W',
  eta: '2026-12-15T00:00:00.000Z',
  portOfLoading: 'VNSGN (Cát Lái)',
  portOfDischarge: 'VNICD (ICD Hưng Yên)',
  shippingLineName: 'Evergreen',
  shippingLineId: 'sl-1',
  masterBlCount: 3,
  createdByName: 'Admin',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const columns = manifestColumns([{ id: 'sl-1', name: 'Evergreen', active: true }]);

test('MANIFESTS_TABLE có 4 trạng thái + defaultStatus DRAFT', () => {
  assert.deepEqual([...MANIFESTS_TABLE.statuses], ['DRAFT', 'SUBMITTED', 'CANCELLED', '']);
  assert.equal(MANIFESTS_TABLE.defaultStatus, 'DRAFT');
  assert.equal(MANIFESTS_TABLE.view, 'manifests');
});

test('filterKeys đúng thứ tự', () => {
  assert.deepEqual([...MANIFESTS_TABLE.filterKeys], ['manifestNo', 'vessel', 'shippingLineId']);
});

test('sortKeys đúng thứ tự', () => {
  assert.deepEqual([...MANIFESTS_TABLE.sortKeys], ['manifestNo', 'eta', 'createdAt']);
});

test('cột Số manifest render manifestNo', () => {
  const col = columns.find((c) => c.key === 'manifestNo');
  assert.ok(col);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('MNF-001'), `expected MNF-001 in ${html}`);
});

test('cột Tàu / Chuyến key là vessel (filter gửi đúng param)', () => {
  const col = columns.find((c) => c.key === 'vessel');
  assert.ok(col, `expected column with key 'vessel', got keys: ${columns.map((c) => c.key).join(', ')}`);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('EVER GIVEN'), `expected EVER GIVEN in ${html}`);
  assert.ok(html.includes('001W'), `expected 001W in ${html}`);
});

test('cột Hãng tàu key là shippingLineId (filter gửi đúng param)', () => {
  const col = columns.find((c) => c.key === 'shippingLineId');
  assert.ok(col, `expected column with key 'shippingLineId', got keys: ${columns.map((c) => c.key).join(', ')}`);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('Evergreen'), `expected Evergreen in ${html}`);
});

test('cột Số MBL render masterBlCount', () => {
  const col = columns.find((c) => c.key === 'masterBlCount');
  assert.ok(col);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('3'), `expected 3 in ${html}`);
});

test('MANIFEST_STATUS_OPTIONS chứa đủ 4 mục kể cả Tất cả', () => {
  assert.equal(MANIFEST_STATUS_OPTIONS.length, 4);
  const labels = MANIFEST_STATUS_OPTIONS.map((o) => o.label);
  assert.ok(labels.includes('Nháp'), `missing Nháp in ${labels}`);
  assert.ok(labels.includes('Đã nộp'), `missing Đã nộp in ${labels}`);
  assert.ok(labels.includes('Đã huỷ'), `missing Đã huỷ in ${labels}`);
  assert.ok(labels.includes('Tất cả'), `missing Tất cả in ${labels}`);
});

test('normalizeManifestFilter trim chuỗi', () => {
  assert.equal(normalizeManifestFilter('  MNF-001  '), 'MNF-001');
  assert.equal(normalizeManifestFilter(''), '');
});

test('manifestRowTone trả về RowTone đúng cho từng trạng thái', () => {
  assert.equal(manifestRowTone({ ...baseRow, status: 'DRAFT' }), 'neutral');
  assert.equal(manifestRowTone({ ...baseRow, status: 'SUBMITTED' }), 'done');
  assert.equal(manifestRowTone({ ...baseRow, status: 'CANCELLED' }), 'muted');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/manifests/manifests-table.test.tsx`

Expected: FAIL — `Cannot find module './manifests-table'`

- [ ] **Step 3: Cài đặt `manifests-table.tsx`**

```tsx
// apps/web/src/components/manifests/manifests-table.tsx
import React from 'react';
import type { Column } from '../data-table/DenseTable';
import type { TableConfig } from '../data-table/table-query';
import { rowToneFor, type RowTone } from '../data-table/row-tone';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import type { ShippingLine } from '../../types';

export const MANIFESTS_TABLE: TableConfig = {
  view: 'manifests',
  statuses: ['DRAFT', 'SUBMITTED', 'CANCELLED', ''],
  defaultStatus: 'DRAFT',
  filterKeys: ['manifestNo', 'vessel', 'shippingLineId'],
  sortKeys: ['manifestNo', 'eta', 'createdAt'],
  defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
};

export interface ManifestStatusOption {
  value: string;
  label: string;
}

export const MANIFEST_STATUS_OPTIONS: ManifestStatusOption[] = [
  { value: 'DRAFT', label: 'Nháp' },
  { value: 'SUBMITTED', label: 'Đã nộp' },
  { value: 'CANCELLED', label: 'Đã huỷ' },
  { value: '', label: 'Tất cả' },
];

/** Trim bộ lọc manifest (không in hoa — manifestNo có thể chứa ký tự thường). */
export function normalizeManifestFilter(value: string): string {
  return value.trim();
}

export function manifestColumns(shippingLines: Pick<ShippingLine, 'id' | 'name' | 'active'>[]): Column<ManifestRow>[] {
  const slOptions = shippingLines.map((sl) => ({ value: sl.id, label: sl.name }));
  return [
    {
      key: 'manifestNo',
      header: 'Số manifest',
      sortKey: 'manifestNo',
      filter: { kind: 'text', placeholder: 'Tìm số manifest...' },
      csv: (row) => row.manifestNo,
      render: (row) => (
        <span className="font-mono font-semibold text-sky-700">{row.manifestNo}</span>
      ),
    },
    {
      key: 'vessel',
      header: 'Tàu / Chuyến',
      filter: { kind: 'text', placeholder: 'Tìm tàu hoặc chuyến...' },
      csv: (row) => `${row.vesselName} / ${row.voyageNo}`,
      render: (row) => (
        <div>
          <div className="font-medium">{row.vesselName}</div>
          <div className="text-xs text-slate-500">{row.voyageNo}</div>
        </div>
      ),
    },
    {
      key: 'shippingLineId',
      header: 'Hãng tàu',
      filter: slOptions.length > 0
        ? { kind: 'select', options: [{ value: '', label: 'Tất cả' }, ...slOptions] }
        : undefined,
      csv: (row) => row.shippingLineName,
      render: (row) => <span>{row.shippingLineName}</span>,
    },
    {
      key: 'eta',
      header: 'ETA',
      sortKey: 'eta',
      csv: (row) => (row.eta ? new Date(row.eta).toLocaleDateString('vi-VN') : ''),
      render: (row) => (
        <span className="text-xs">
          {row.eta ? new Date(row.eta).toLocaleDateString('vi-VN') : '—'}
        </span>
      ),
    },
    {
      key: 'ports',
      header: 'Cảng xếp → dỡ',
      csv: (row) => `${row.portOfLoading} → ${row.portOfDischarge}`,
      render: (row) => (
        <div className="text-xs">
          <span>{row.portOfLoading}</span>
          <span className="text-slate-400 mx-1">→</span>
          <span>{row.portOfDischarge}</span>
        </div>
      ),
    },
    {
      key: 'masterBlCount',
      header: 'Số MBL',
      csv: (row) => String(row.masterBlCount),
      render: (row) => (
        <span className="font-semibold tabular-nums">{row.masterBlCount}</span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      csv: (row) => ({ DRAFT: 'Nháp', SUBMITTED: 'Đã nộp', CANCELLED: 'Đã huỷ' })[row.status] ?? row.status,
      render: (row) => {
        const tone = rowToneFor(row.status);
        const label: Record<string, string> = {
          DRAFT: 'Nháp',
          SUBMITTED: 'Đã nộp',
          CANCELLED: 'Đã huỷ',
        };
        const cls: Record<string, string> = {
          neutral: 'bg-slate-100 text-slate-700',
          done: 'bg-emerald-100 text-emerald-800',
          muted: 'bg-slate-100 text-slate-500',
        };
        return (
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${cls[tone] ?? cls.neutral}`}>
            {label[row.status] ?? row.status}
          </span>
        );
      },
    },
    {
      key: 'createdByName',
      header: 'Người tạo',
      csv: (row) => row.createdByName,
      render: (row) => <span className="text-xs">{row.createdByName}</span>,
    },
    {
      key: 'createdAt',
      header: 'Ngày tạo',
      sortKey: 'createdAt',
      csv: (row) => (row.createdAt ? new Date(row.createdAt).toLocaleDateString('vi-VN') : ''),
      render: (row) => (
        <span className="text-xs">
          {row.createdAt ? new Date(row.createdAt).toLocaleDateString('vi-VN') : '—'}
        </span>
      ),
    },
  ];
}

export function manifestRowTone(row: ManifestRow): RowTone {
  return rowToneFor(row.status);
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 11 tests.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/manifests/manifests-table.tsx \
  apps/web/src/components/manifests/manifests-table.test.tsx
```

Expected: 2 dòng `??`.

---

### Task 7: Validator thuần MBL form và HBL form

**Files:**
- Create: `apps/web/src/components/manifests/manifest-mbl-form.ts`
- Create (Test): `apps/web/src/components/manifests/manifest-mbl-form.test.ts`
- Create: `apps/web/src/components/manifests/manifest-hbl-form.ts`
- Create (Test): `apps/web/src/components/manifests/manifest-hbl-form.test.ts`

Ghi chú: hai validator này là hàm thuần (không React), dễ test bằng `node:test`. Trường và luật theo modal cũ trong `ManifestsView.tsx`: MBL cần `mblNumber` không rỗng (ít nhất 2 ký tự, tối đa 100); HBL cần `hblNumber` (2–100 ký tự), `consigneeId` (UUID không rỗng), `clearingAgentId` (UUID không rỗng), `cargoDescription` (không rỗng), `grossWeightKg` > 0, `packageCount` ≥ 1 (số nguyên). Các luật này khớp `CreateMasterBlDto` và `CreateHouseBlDto` đã có trong API.

- [ ] **Step 1: Viết test fail cho MBL form**

```ts
// apps/web/src/components/manifests/manifest-mbl-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateMblForm } from './manifest-mbl-form';

test('hợp lệ khi đủ trường', () => {
  assert.equal(validateMblForm('MBL-001', 'sl-1'), null);
});

test('hợp lệ khi shippingLineName rỗng (shippingLineId tuỳ chọn)', () => {
  assert.equal(validateMblForm('MBL-001', ''), null);
});

test('lỗi khi mblNumber rỗng', () => {
  const err = validateMblForm('', 'sl-1');
  assert.ok(err?.mblNumber, `expected mblNumber error, got ${JSON.stringify(err)}`);
});

test('lỗi khi mblNumber quá ngắn (< 2 ký tự)', () => {
  const err = validateMblForm('A', 'sl-1');
  assert.ok(err?.mblNumber, `expected mblNumber error, got ${JSON.stringify(err)}`);
});

test('lỗi khi mblNumber quá dài (> 100 ký tự)', () => {
  const err = validateMblForm('A'.repeat(101), 'sl-1');
  assert.ok(err?.mblNumber, `expected mblNumber error, got ${JSON.stringify(err)}`);
});
```

- [ ] **Step 2: Viết test fail cho HBL form**

```ts
// apps/web/src/components/manifests/manifest-hbl-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateHblForm } from './manifest-hbl-form';

const valid = {
  hblNumber: 'HBL-001',
  consigneeId: 'con-1',
  clearingAgentId: 'ca-1',
  cargoDescription: 'Hàng điện tử',
  grossWeightKg: 1000,
  packageCount: 10,
};

test('hợp lệ khi đủ trường', () => {
  assert.equal(validateHblForm(valid), null);
});

test('lỗi khi hblNumber rỗng', () => {
  const err = validateHblForm({ ...valid, hblNumber: '' });
  assert.ok(err?.hblNumber, `expected hblNumber error, got ${JSON.stringify(err)}`);
});

test('lỗi khi hblNumber quá ngắn (< 2 ký tự)', () => {
  const err = validateHblForm({ ...valid, hblNumber: 'A' });
  assert.ok(err?.hblNumber);
});

test('lỗi khi consigneeId rỗng', () => {
  const err = validateHblForm({ ...valid, consigneeId: '' });
  assert.ok(err?.consigneeId);
});

test('lỗi khi clearingAgentId rỗng', () => {
  const err = validateHblForm({ ...valid, clearingAgentId: '' });
  assert.ok(err?.clearingAgentId);
});

test('lỗi khi cargoDescription rỗng', () => {
  const err = validateHblForm({ ...valid, cargoDescription: '' });
  assert.ok(err?.cargoDescription);
});

test('lỗi khi grossWeightKg = 0', () => {
  const err = validateHblForm({ ...valid, grossWeightKg: 0 });
  assert.ok(err?.grossWeightKg);
});

test('lỗi khi grossWeightKg âm', () => {
  const err = validateHblForm({ ...valid, grossWeightKg: -1 });
  assert.ok(err?.grossWeightKg);
});

test('lỗi khi packageCount = 0', () => {
  const err = validateHblForm({ ...valid, packageCount: 0 });
  assert.ok(err?.packageCount);
});

test('lỗi khi packageCount không phải số nguyên', () => {
  const err = validateHblForm({ ...valid, packageCount: 1.5 });
  assert.ok(err?.packageCount);
});
```

- [ ] **Step 3: Chạy, xác nhận fail**

Run (MBL):
`cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/manifests/manifest-mbl-form.test.ts`

Run (HBL):
`cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/manifests/manifest-hbl-form.test.ts`

Expected: cả hai FAIL — `Cannot find module`.

- [ ] **Step 4: Cài đặt `manifest-mbl-form.ts`**

```ts
// apps/web/src/components/manifests/manifest-mbl-form.ts

export interface MblFormErrors {
  mblNumber?: string;
}

/**
 * Kiểm tra thuần form tạo MBL.
 * Trả null nếu hợp lệ, hoặc object chứa thông báo lỗi theo từng trường.
 * Luật khớp CreateMasterBlDto: mblNumber 2–100 ký tự.
 * shippingLineId là tuỳ chọn (truyền vào dạng id đã resolve).
 */
export function validateMblForm(mblNumber: string, _shippingLineName: string): MblFormErrors | null {
  const errors: MblFormErrors = {};
  const trimmed = mblNumber.trim();
  if (trimmed.length < 2) {
    errors.mblNumber = 'Số MBL phải có ít nhất 2 ký tự.';
  } else if (trimmed.length > 100) {
    errors.mblNumber = 'Số MBL không được vượt quá 100 ký tự.';
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
```

- [ ] **Step 5: Cài đặt `manifest-hbl-form.ts`**

```ts
// apps/web/src/components/manifests/manifest-hbl-form.ts

export interface HblFormInput {
  hblNumber: string;
  consigneeId: string;
  clearingAgentId: string;
  cargoDescription: string;
  grossWeightKg: number;
  packageCount: number;
}

export interface HblFormErrors {
  hblNumber?: string;
  consigneeId?: string;
  clearingAgentId?: string;
  cargoDescription?: string;
  grossWeightKg?: string;
  packageCount?: string;
}

/**
 * Kiểm tra thuần form tạo HBL.
 * Trả null nếu hợp lệ, hoặc object chứa thông báo lỗi.
 * Luật khớp CreateHouseBlDto.
 */
export function validateHblForm(input: HblFormInput): HblFormErrors | null {
  const errors: HblFormErrors = {};
  const hbl = input.hblNumber.trim();
  if (hbl.length < 2) {
    errors.hblNumber = 'Số HBL phải có ít nhất 2 ký tự.';
  } else if (hbl.length > 100) {
    errors.hblNumber = 'Số HBL không được vượt quá 100 ký tự.';
  }
  if (!input.consigneeId.trim()) {
    errors.consigneeId = 'Vui lòng chọn chủ hàng.';
  }
  if (!input.clearingAgentId.trim()) {
    errors.clearingAgentId = 'Vui lòng chọn đại lý thông quan.';
  }
  if (!input.cargoDescription.trim()) {
    errors.cargoDescription = 'Mô tả hàng hoá không được để trống.';
  }
  if (!Number.isFinite(input.grossWeightKg) || input.grossWeightKg <= 0) {
    errors.grossWeightKg = 'Trọng lượng phải lớn hơn 0.';
  }
  if (!Number.isInteger(input.packageCount) || input.packageCount < 1) {
    errors.packageCount = 'Số kiện phải là số nguyên ≥ 1.';
  }
  return Object.keys(errors).length > 0 ? errors : null;
}
```

- [ ] **Step 6: Chạy, xác nhận pass**

Run (MBL): lệnh ở Step 3 phần MBL.
Expected: PASS, 5 tests.

Run (HBL): lệnh ở Step 3 phần HBL.
Expected: PASS, 10 tests.

- [ ] **Step 7: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/manifests/manifest-mbl-form.ts \
  apps/web/src/components/manifests/manifest-mbl-form.test.ts \
  apps/web/src/components/manifests/manifest-hbl-form.ts \
  apps/web/src/components/manifests/manifest-hbl-form.test.ts
```

Expected: 4 dòng `??`.

---

### Task 8: `ManifestDetail` drawer (cây MBL→HBL + form tạo MBL/HBL inline)

**Files:**
- Create: `apps/web/src/components/manifests/ManifestDetail.tsx`
- Create (Test): `apps/web/src/components/manifests/ManifestDetail.render.test.tsx`

Ghi chú: `ManifestDetail` nhận `manifest: ManifestRow` và một loạt prop. Khi mount, gọi `fetchManifestTree(manifest.id)`. Hiện "Đang tải..." khi loading, thông báo lỗi kèm nút "Thử lại" khi thất bại. Khi manifest là DRAFT và người dùng có `manifest.update`: hiện nút "**+ Master BL**" đầu cây và "**+ House BL**" tại mỗi MBL. Nhấn nút mở form inline (thay thế cây, không modal). Form có nút "Huỷ" quay lại cây. Thành công: đóng form, tải lại cây, gọi `onReload()`. Vì effect không chạy trong `renderToStaticMarkup`, test render chỉ kiểm cấu trúc HTML tĩnh.

- [ ] **Step 1: Viết test fail**

```tsx
// apps/web/src/components/manifests/ManifestDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import { ManifestDetail } from './ManifestDetail';

const draftRow: ManifestRow = {
  id: 'abcd1234-5678-90ab-cdef-1234567890ab',
  code: 'ABCD1234',
  status: 'DRAFT',
  manifestNo: 'MNF-001',
  vesselName: 'EVER GIVEN',
  voyageNo: '001W',
  eta: '2026-12-15T00:00:00.000Z',
  portOfLoading: 'VNSGN (Cát Lái)',
  portOfDischarge: 'VNICD (ICD Hưng Yên)',
  shippingLineName: 'Evergreen',
  shippingLineId: 'sl-1',
  masterBlCount: 0,
  createdByName: 'Admin',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const submittedRow: ManifestRow = { ...draftRow, id: 'bbbb0000-0000-0000-0000-000000000000', status: 'SUBMITTED' };

const noop = () => {};

test('render không ném lỗi, hiện manifestNo và vesselName', () => {
  const html = renderToStaticMarkup(
    <ManifestDetail
      manifest={draftRow}
      user={{ permissionCodes: ['*'] }}
      shippingLines={[]}
      consignees={[]}
      clearingAgents={[]}
      addMasterBl={async () => ({ success: true })}
      addHouseBl={async () => ({ success: true })}
      onReload={noop}
      onClose={noop}
    />,
  );
  assert.ok(html.includes('MNF-001'), 'missing MNF-001');
  assert.ok(html.includes('EVER GIVEN'), 'missing EVER GIVEN');
});

test('DRAFT với manifest.update: hiện nút + Master BL', () => {
  const html = renderToStaticMarkup(
    <ManifestDetail
      manifest={draftRow}
      user={{ permissionCodes: ['manifest.update', 'manifest.read'] }}
      shippingLines={[]}
      consignees={[]}
      clearingAgents={[]}
      addMasterBl={async () => ({ success: true })}
      addHouseBl={async () => ({ success: true })}
      onReload={noop}
      onClose={noop}
    />,
  );
  assert.ok(html.includes('Master BL'), 'missing Master BL button');
});

test('SUBMITTED với manifest.update: không hiện nút + Master BL', () => {
  const html = renderToStaticMarkup(
    <ManifestDetail
      manifest={submittedRow}
      user={{ permissionCodes: ['manifest.update', 'manifest.read'] }}
      shippingLines={[]}
      consignees={[]}
      clearingAgents={[]}
      addMasterBl={async () => ({ success: true })}
      addHouseBl={async () => ({ success: true })}
      onReload={noop}
      onClose={noop}
    />,
  );
  assert.ok(!html.includes('Master BL'), 'unexpected Master BL button in SUBMITTED');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/manifests/ManifestDetail.render.test.tsx`

Expected: FAIL — `Cannot find module './ManifestDetail'`

- [ ] **Step 3: Cài đặt `ManifestDetail.tsx`**

Code đầy đủ (LF, không BOM):

```tsx
// apps/web/src/components/manifests/ManifestDetail.tsx
import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import { fetchManifestTree, type MblTree } from '../../services/api/manifests.service';
import { hasWebPermission } from '../../services/permissions';
import { validateMblForm } from './manifest-mbl-form';
import { validateHblForm, type HblFormInput } from './manifest-hbl-form';
import type { ShippingLine, Consignee, ClearingAgent } from '../../types';

type CommandResult = { success: boolean; data?: unknown; error?: string };

export interface ManifestDetailProps {
  manifest: ManifestRow;
  user: { permissionCodes?: string[] };
  shippingLines: ShippingLine[];
  consignees: Consignee[];
  clearingAgents: ClearingAgent[];
  addMasterBl: (manifestId: string, mblNumber: string, shippingLine: string) => Promise<CommandResult>;
  addHouseBl: (manifestId: string, mblId: string, payload: HblFormInput) => Promise<CommandResult>;
  onReload: () => void;
  onClose: () => void;
}

type InlineView =
  | { kind: 'tree' }
  | { kind: 'addMbl' }
  | { kind: 'addHbl'; mblId: string };

export function ManifestDetail({
  manifest,
  user,
  shippingLines,
  consignees,
  clearingAgents,
  addMasterBl,
  addHouseBl,
  onReload,
}: ManifestDetailProps) {
  const can = (p: string) => hasWebPermission(user, p);
  const canEdit = manifest.status === 'DRAFT' && can('manifest.update');

  const [tree, setTree] = useState<MblTree[] | null>(null);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [treeLoading, setTreeLoading] = useState(false);
  const [view, setView] = useState<InlineView>({ kind: 'tree' });

  const [mblNumber, setMblNumber] = useState('');
  const [mblShippingLine, setMblShippingLine] = useState('');
  const [mblErrors, setMblErrors] = useState<Record<string, string>>({});
  const [mblSubmitting, setMblSubmitting] = useState(false);
  const [mblServerError, setMblServerError] = useState<string | null>(null);

  const [hbl, setHbl] = useState<HblFormInput>({
    hblNumber: '', consigneeId: '', clearingAgentId: '',
    cargoDescription: '', grossWeightKg: 0, packageCount: 0,
  });
  const [hblErrors, setHblErrors] = useState<Record<string, string>>({});
  const [hblSubmitting, setHblSubmitting] = useState(false);
  const [hblServerError, setHblServerError] = useState<string | null>(null);

  const loadTree = () => {
    setTreeLoading(true);
    setTreeError(null);
    fetchManifestTree(manifest.id)
      .then((data) => { setTree(data); })
      .catch((err: unknown) => {
        setTreeError(err instanceof Error ? err.message : 'Không tải được cây MBL/HBL.');
      })
      .finally(() => setTreeLoading(false));
  };

  useEffect(() => { loadTree(); }, [manifest.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddMbl = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateMblForm(mblNumber, mblShippingLine);
    if (errors) { setMblErrors(errors as Record<string, string>); return; }
    setMblErrors({});
    setMblSubmitting(true);
    setMblServerError(null);
    const result = await addMasterBl(manifest.id, mblNumber.trim().toUpperCase(), mblShippingLine);
    setMblSubmitting(false);
    if (result.success) {
      setMblNumber(''); setMblShippingLine('');
      setView({ kind: 'tree' }); loadTree(); onReload();
    } else {
      setMblServerError(result.error ?? 'Lỗi khi thêm Master BL.');
    }
  };

  const handleAddHbl = async (e: React.FormEvent, mblId: string) => {
    e.preventDefault();
    const errors = validateHblForm(hbl);
    if (errors) { setHblErrors(errors as Record<string, string>); return; }
    setHblErrors({});
    setHblSubmitting(true);
    setHblServerError(null);
    const result = await addHouseBl(manifest.id, mblId, hbl);
    setHblSubmitting(false);
    if (result.success) {
      setHbl({ hblNumber: '', consigneeId: '', clearingAgentId: '', cargoDescription: '', grossWeightKg: 0, packageCount: 0 });
      setView({ kind: 'tree' }); loadTree(); onReload();
    } else {
      setHblServerError(result.error ?? 'Lỗi khi thêm House BL.');
    }
  };

  const activeShippingLines = shippingLines.filter((sl) => sl.active);

  return (
    <div className="space-y-4 text-sm">
      <div className="bg-slate-50 rounded-lg p-3 space-y-1">
        <div className="font-semibold text-sky-700 font-mono">{manifest.manifestNo}</div>
        <div><span className="text-slate-500">Tàu: </span>{manifest.vesselName} / {manifest.voyageNo}</div>
        <div><span className="text-slate-500">Hãng tàu: </span>{manifest.shippingLineName}</div>
        <div><span className="text-slate-500">ETA: </span>{manifest.eta ? new Date(manifest.eta).toLocaleDateString('vi-VN') : '—'}</div>
        <div><span className="text-slate-500">Cảng: </span>{manifest.portOfLoading} → {manifest.portOfDischarge}</div>
        <div><span className="text-slate-500">Tạo bởi: </span>{manifest.createdByName}</div>
      </div>

      {view.kind === 'tree' && (
        <div className="space-y-3">
          {canEdit && (
            <button type="button"
              onClick={() => { setMblNumber(''); setMblShippingLine(''); setMblErrors({}); setMblServerError(null); setView({ kind: 'addMbl' }); }}
              className="text-xs font-semibold text-sky-700 hover:underline">
              + Master BL
            </button>
          )}
          {treeLoading && <p className="text-xs text-slate-500">Đang tải...</p>}
          {treeError && (
            <div className="space-y-2">
              <p className="text-xs text-rose-600">{treeError}</p>
              <button type="button" onClick={loadTree} className="flex items-center gap-1 text-xs text-sky-600 hover:underline">
                <RefreshCw className="w-3 h-3" /> Thử lại
              </button>
            </div>
          )}
          {!treeLoading && !treeError && tree !== null && (
            tree.length === 0
              ? <p className="text-xs text-slate-400">Chưa có Master BL nào.</p>
              : tree.map((mbl) => (
                <div key={mbl.id} className="border border-slate-200 rounded-lg p-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold">{mbl.mblNumber}</span>
                      {mbl.shippingLineName && <span className="ml-2 text-xs text-slate-500">{mbl.shippingLineName}</span>}
                      <span className="ml-2 text-xs text-slate-400">({mbl.houseBlCount} HBL)</span>
                    </div>
                    {canEdit && (
                      <button type="button"
                        onClick={() => { setHbl({ hblNumber: '', consigneeId: '', clearingAgentId: '', cargoDescription: '', grossWeightKg: 0, packageCount: 0 }); setHblErrors({}); setHblServerError(null); setView({ kind: 'addHbl', mblId: mbl.id }); }}
                        className="text-xs text-sky-700 hover:underline">
                        + House BL
                      </button>
                    )}
                  </div>
                  {mbl.houseBls.length > 0 && (
                    <div className="ml-3 space-y-1">
                      {mbl.houseBls.map((hblItem) => (
                        <div key={hblItem.id} className="text-xs bg-white border border-slate-100 rounded p-1.5">
                          <div className="font-mono font-semibold">{hblItem.hblNumber}</div>
                          <div><span className="text-slate-500">Chủ hàng: </span>{hblItem.consigneeName}</div>
                          <div><span className="text-slate-500">ĐL TQ: </span>{hblItem.clearingAgentName}</div>
                          <div><span className="text-slate-500">Hàng: </span>{hblItem.cargoDescription}</div>
                          <div><span className="text-slate-500">KL: </span>{hblItem.grossWeight} kg <span className="text-slate-500 ml-2">Kiện: </span>{hblItem.packageCount}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
          )}
        </div>
      )}

      {view.kind === 'addMbl' && (
        <form onSubmit={handleAddMbl} className="space-y-3 bg-sky-50 rounded-lg p-3">
          <div className="font-semibold text-sm text-slate-800">Thêm Master BL</div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Số MBL *</label>
            <input type="text" value={mblNumber} onChange={(e) => setMblNumber(e.target.value.toUpperCase())}
              className="w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono uppercase focus:outline-none focus:ring-1 focus:ring-sky-500" />
            {mblErrors.mblNumber && <p className="text-xs text-rose-600 mt-0.5">{mblErrors.mblNumber}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Hãng tàu</label>
            <select value={mblShippingLine} onChange={(e) => setMblShippingLine(e.target.value)}
              className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500">
              <option value="">— Chọn hãng tàu —</option>
              {activeShippingLines.map((sl) => <option key={sl.id} value={sl.name}>{sl.name}</option>)}
            </select>
          </div>
          {mblServerError && <p className="text-xs text-rose-600">{mblServerError}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={mblSubmitting} className="flex-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold py-1.5 rounded disabled:opacity-50">
              {mblSubmitting ? 'Đang lưu...' : 'Lưu Master BL'}
            </button>
            <button type="button" onClick={() => setView({ kind: 'tree' })} className="flex-1 border border-slate-300 text-slate-600 text-xs font-semibold py-1.5 rounded hover:bg-slate-50">
              Huỷ
            </button>
          </div>
        </form>
      )}

      {view.kind === 'addHbl' && (() => {
        const v = view as { kind: 'addHbl'; mblId: string };
        return (
          <form onSubmit={(e) => handleAddHbl(e, v.mblId)} className="space-y-3 bg-emerald-50 rounded-lg p-3">
            <div className="font-semibold text-sm text-slate-800">Thêm House BL</div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Số HBL *</label>
              <input type="text" value={hbl.hblNumber} onChange={(e) => setHbl((h) => ({ ...h, hblNumber: e.target.value.toUpperCase() }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono uppercase focus:outline-none focus:ring-1 focus:ring-emerald-500" />
              {hblErrors.hblNumber && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.hblNumber}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chủ hàng *</label>
              <select value={hbl.consigneeId} onChange={(e) => setHbl((h) => ({ ...h, consigneeId: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500">
                <option value="">— Chọn chủ hàng —</option>
                {consignees.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {hblErrors.consigneeId && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.consigneeId}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Đại lý thông quan *</label>
              <select value={hbl.clearingAgentId} onChange={(e) => setHbl((h) => ({ ...h, clearingAgentId: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500">
                <option value="">— Chọn đại lý —</option>
                {clearingAgents.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              {hblErrors.clearingAgentId && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.clearingAgentId}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mô tả hàng hoá *</label>
              <input type="text" value={hbl.cargoDescription} onChange={(e) => setHbl((h) => ({ ...h, cargoDescription: e.target.value }))}
                className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500" />
              {hblErrors.cargoDescription && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.cargoDescription}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Trọng lượng (kg) *</label>
                <input type="number" min="0.001" step="0.001" value={hbl.grossWeightKg || ''}
                  onChange={(e) => setHbl((h) => ({ ...h, grossWeightKg: parseFloat(e.target.value) || 0 }))}
                  className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                {hblErrors.grossWeightKg && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.grossWeightKg}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số kiện *</label>
                <input type="number" min="1" step="1" value={hbl.packageCount || ''}
                  onChange={(e) => setHbl((h) => ({ ...h, packageCount: parseInt(e.target.value, 10) || 0 }))}
                  className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                {hblErrors.packageCount && <p className="text-xs text-rose-600 mt-0.5">{hblErrors.packageCount}</p>}
              </div>
            </div>
            {hblServerError && <p className="text-xs text-rose-600">{hblServerError}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={hblSubmitting} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-1.5 rounded disabled:opacity-50">
                {hblSubmitting ? 'Đang lưu...' : 'Lưu House BL'}
              </button>
              <button type="button" onClick={() => setView({ kind: 'tree' })} className="flex-1 border border-slate-300 text-slate-600 text-xs font-semibold py-1.5 rounded hover:bg-slate-50">
                Huỷ
              </button>
            </div>
          </form>
        );
      })()}
    </div>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 3 tests.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/manifests/ManifestDetail.tsx \
  apps/web/src/components/manifests/ManifestDetail.render.test.tsx
```

Expected: 2 dòng `??`.

---

### Task 9: `ManifestCreateForm` (form tạo trong RowDrawer)

**Files:**
- Create: `apps/web/src/components/manifests/ManifestCreateForm.tsx`
- Create (Test): `apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx`

Ghi chú: trường và giá trị mặc định giống modal cũ: POL mặc định "VNSGN (Cát Lái)", POD mặc định "VNICD (ICD Hưng Yên)". Form gọi `addManifest(manifest)` với `Manifest` kiểu từ `types.ts`, trong đó `shippingLine` là `name` của hãng tàu đã chọn — AppContext dùng `idFor` để resolve sang ID.

- [ ] **Step 1: Viết test fail**

```tsx
// apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ManifestCreateForm } from './ManifestCreateForm';

const noop = () => {};
const noopAsync = async () => ({ success: true as const });

test('render không ném lỗi, hiện đủ trường', () => {
  const html = renderToStaticMarkup(
    <ManifestCreateForm
      shippingLines={[{ id: 'sl-1', name: 'Evergreen', active: true, createdAt: '' }]}
      addManifest={noopAsync}
      onSuccess={noop}
      onCancel={noop}
    />,
  );
  assert.ok(html.includes('Tàu'), 'missing Tàu label');
  assert.ok(html.includes('Chuyến'), 'missing Chuyến label');
  assert.ok(html.includes('VNSGN (Cát Lái)'), 'missing default POL');
  assert.ok(html.includes('VNICD (ICD Hưng Yên)'), 'missing default POD');
  assert.ok(html.includes('Evergreen'), 'missing Evergreen option');
});

test('nút Tạo manifest hiển thị', () => {
  const html = renderToStaticMarkup(
    <ManifestCreateForm
      shippingLines={[]}
      addManifest={noopAsync}
      onSuccess={noop}
      onCancel={noop}
    />,
  );
  assert.ok(html.includes('Tạo manifest'), 'missing Tạo manifest button');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/manifests/ManifestCreateForm.render.test.tsx`

Expected: FAIL — `Cannot find module './ManifestCreateForm'`

- [ ] **Step 3: Cài đặt `ManifestCreateForm.tsx`**

```tsx
// apps/web/src/components/manifests/ManifestCreateForm.tsx
import React, { useState } from 'react';
import { vietnamDateInput } from '../../lib/time';
import type { Manifest, ShippingLine } from '../../types';

type CommandResult = { success: boolean; data?: unknown; error?: string };

interface ManifestCreateFormProps {
  shippingLines: ShippingLine[];
  addManifest: (manifest: Manifest) => Promise<CommandResult>;
  onSuccess: () => void;
  onCancel: () => void;
}

export function ManifestCreateForm({
  shippingLines,
  addManifest,
  onSuccess,
  onCancel,
}: ManifestCreateFormProps) {
  const [vesselName, setVesselName] = useState('');
  const [voyageNo, setVoyageNo] = useState('');
  const [shippingLine, setShippingLine] = useState('');
  const [eta, setEta] = useState(vietnamDateInput());
  const [portOfLoading, setPortOfLoading] = useState('VNSGN (Cát Lái)');
  const [portOfDischarge, setPortOfDischarge] = useState('VNICD (ICD Hưng Yên)');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const activeLines = shippingLines.filter((sl) => sl.active);

  const validate = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (!vesselName.trim()) errs.vesselName = 'Tên tàu không được để trống.';
    if (!voyageNo.trim()) errs.voyageNo = 'Số chuyến không được để trống.';
    if (!shippingLine) errs.shippingLine = 'Vui lòng chọn hãng tàu.';
    if (!eta) errs.eta = 'Vui lòng nhập ETA.';
    if (!portOfLoading.trim()) errs.portOfLoading = 'Cảng xếp không được để trống.';
    if (!portOfDischarge.trim()) errs.portOfDischarge = 'Cảng dỡ không được để trống.';
    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setFieldErrors(errs); return; }
    setFieldErrors({});
    setSubmitting(true);
    setServerError(null);
    const manifest: Manifest = {
      id: '',
      manifestNo: '',
      vesselName: vesselName.trim(),
      voyageNo: voyageNo.trim(),
      shippingLine,
      eta,
      portOfLoading: portOfLoading.trim(),
      portOfDischarge: portOfDischarge.trim(),
      status: 'DRAFT',
      createdAt: new Date().toISOString(),
      masterBills: [],
    };
    const result = await addManifest(manifest);
    setSubmitting(false);
    if (result.success) {
      onSuccess();
    } else {
      setServerError(result.error ?? 'Lỗi khi tạo manifest.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 p-1">
      <div className="text-sm font-semibold text-slate-800">Tạo Manifest mới</div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">Tàu *</label>
        <input type="text" value={vesselName} onChange={(e) => setVesselName(e.target.value)}
          placeholder="Ví dụ: EVER GIVEN"
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.vesselName && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.vesselName}</p>}
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">Chuyến *</label>
        <input type="text" value={voyageNo} onChange={(e) => setVoyageNo(e.target.value)}
          placeholder="Ví dụ: 001W"
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.voyageNo && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.voyageNo}</p>}
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">Hãng tàu *</label>
        <select value={shippingLine} onChange={(e) => setShippingLine(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="">— Chọn hãng tàu —</option>
          {activeLines.map((sl) => <option key={sl.id} value={sl.name}>{sl.name}</option>)}
        </select>
        {fieldErrors.shippingLine && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.shippingLine}</p>}
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">ETA *</label>
        <input type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.eta && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.eta}</p>}
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">Cảng xếp (POL) *</label>
        <input type="text" value={portOfLoading} onChange={(e) => setPortOfLoading(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.portOfLoading && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.portOfLoading}</p>}
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">Cảng dỡ (POD) *</label>
        <input type="text" value={portOfDischarge} onChange={(e) => setPortOfDischarge(e.target.value)}
          className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500" />
        {fieldErrors.portOfDischarge && <p className="text-xs text-rose-600 mt-0.5">{fieldErrors.portOfDischarge}</p>}
      </div>
      {serverError && <p className="text-xs text-rose-600 bg-rose-50 rounded p-2">{serverError}</p>}
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={submitting}
          className="flex-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold py-2 rounded disabled:opacity-50 transition">
          {submitting ? 'Đang tạo...' : 'Tạo manifest'}
        </button>
        <button type="button" onClick={onCancel}
          className="flex-1 border border-slate-300 text-slate-600 text-xs font-semibold py-2 rounded hover:bg-slate-50 transition">
          Huỷ bỏ
        </button>
      </div>
    </form>
  );
}
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: lệnh ở Step 2.
Expected: PASS, 2 tests.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/manifests/ManifestCreateForm.tsx \
  apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx
```

Expected: 2 dòng `??`.

---

### Task 10: Viết lại `ManifestsView.tsx`

**Files:**
- Modify: `apps/web/src/components/ManifestsView.tsx`
- Create (Test): `apps/web/src/components/ManifestsView.render.test.tsx`

Ghi chú: Bỏ hoàn toàn thẻ kiểm tra ISO 6346, danh sách thẻ trái, cột phải cây MBL/HBL, và 3 modal. `validateISO6346` được re-export từ `../lib/iso6346` ở đợt 1 chỉ để giữ import cũ. Theo spec §3.4, đợt 3 **bỏ** cả dòng `import { validateISO6346 } …` lẫn `export { validateISO6346 };` khỏi `ManifestsView.tsx`: sau khi bỏ thẻ ISO 6346, view không còn dùng hàm này, và không file nào import nó từ `ManifestsView` (`release-orders/container-lines.ts` và `lib/iso6346.test.ts` import thẳng từ `lib/iso6346`). Trước khi xoá, chạy `grep -rn "from '.*ManifestsView'" apps/web/src | grep validateISO6346` và phải không có dòng nào. Bảng đọc danh sách qua `fetchManifestPage`; AppContext vẫn tải `manifests` kèm MBL/HBL như cũ (vì tab Container và form khác còn dùng). Thao tác ghi: `submitManifest` và `cancelManifest` từ AppContext; `addManifest` và `addMasterBl` và `addHouseBl` từ AppContext. `ConfirmDialog` kiểu nguy hiểm cho Huỷ (không có ô lý do vì `cancelManifest(id, '')` — xem §10).

- [ ] **Step 1: Viết test fail**

```tsx
// apps/web/src/components/ManifestsView.render.test.tsx
import React from 'react';
import assert from 'node:assert/strict';
import { test } from 'node:test';
// manifestColumns is created in Task 6; importing it here ensures this test fails
// (Cannot find module) until Task 6 is complete, giving a true red TDD step.
import { manifestColumns } from './manifests/manifests-table';
import { ManifestsView } from './ManifestsView';

// This test verifies the component can be imported and renders without throwing.
// Full render needs AppContext provider — just test the import works.
test('ManifestsView render không ném lỗi khi AppContext rỗng', () => {
  assert.ok(typeof manifestColumns === 'function', 'manifestColumns phải là hàm');
  assert.equal(typeof ManifestsView, 'function');
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/ManifestsView.render.test.tsx`

Expected: FAIL — `Cannot find module './manifests/manifests-table'` (file này chỉ tồn tại sau Task 6).

- [ ] **Step 3: Cài đặt — viết lại `ManifestsView.tsx`**

```tsx
// apps/web/src/components/ManifestsView.tsx
import React, { useCallback, useState } from 'react';
import { useApp } from '../context/AppContext';
import { hasWebPermission } from '../services/permissions';
import { fetchManifestPage } from '../services/api/manifests.service';
import { MANIFESTS_TABLE, manifestColumns, manifestRowTone, normalizeManifestFilter } from './manifests/manifests-table';
import { manifestActions, MANIFEST_ACTION_LABELS } from './manifests/manifest-actions';
import { ManifestDetail } from './manifests/ManifestDetail';
import { ManifestCreateForm } from './manifests/ManifestCreateForm';
import { DenseTable } from './data-table/DenseTable';
import { StatusTabs } from './data-table/StatusTabs';
import { TablePager } from './data-table/TablePager';
import { TableNotice } from './data-table/TableNotice';
import { RowDrawer } from './data-table/RowDrawer';
import { ConfirmDialog } from './data-table/ConfirmDialog';
import { useTableQuery } from './data-table/useTableQuery';
import {
  CSV_TRUNCATED_NOTICE,
  csvColumnsOf,
  csvFileName,
  downloadCsv,
  exportAllPages,
  toCsv,
} from './data-table/csv';
import { toApiParams, toTableError } from './data-table/table-query';
import type { ManifestRow } from '../services/mappers/manifest-row.mapper';
import type { RowActionItem } from './data-table/DenseTable';

type DialogState =
  | null
  | { kind: 'submit'; row: ManifestRow }
  | { kind: 'cancel'; row: ManifestRow };

type DrawerState =
  | null
  | { kind: 'detail'; row: ManifestRow }
  | { kind: 'create' };

export const ManifestsView: React.FC = () => {
  const {
    currentUser,
    shippingLines,
    consignees,
    clearingAgents,
    addManifest,
    addMasterBl,
    addHouseBl,
    submitManifest,
    cancelManifest,
  } = useApp();

  const can = (p: string) => hasWebPermission(currentUser, p);

  const { state, rows, meta, loading, error, setStatus, setFilter, setSort, setPage, setPageSize, reload } =
    useTableQuery(MANIFESTS_TABLE, fetchManifestPage);

  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  const handleFilter = useCallback((key: string, value: string) => {
    setFilter(key, normalizeManifestFilter(value));
  }, [setFilter]);

  const columns = manifestColumns(shippingLines);

  const rowActions = useCallback((row: ManifestRow): RowActionItem[] => {
    return manifestActions(row, currentUser).map((kind) => ({
      key: kind,
      label: MANIFEST_ACTION_LABELS[kind],
      tone: kind === 'cancel' ? 'danger' : 'default',
      onSelect: () => {
        if (kind === 'submit') setDialog({ kind: 'submit', row });
        else if (kind === 'cancel') setDialog({ kind: 'cancel', row });
        else if (kind === 'view') setDrawer({ kind: 'detail', row });
      },
    }));
  }, [currentUser]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { rows: allRows, truncated } = await exportAllPages(fetchManifestPage, toApiParams(MANIFESTS_TABLE, state));
      downloadCsv(csvFileName(MANIFESTS_TABLE.view), toCsv(csvColumnsOf(columns), allRows));
      if (truncated) setNotice({ tone: 'info', message: CSV_TRUNCATED_NOTICE });
    } catch (reason) {
      setNotice({ tone: 'error', message: toTableError(reason).message });
    } finally {
      setExporting(false);
    }
  };

  const statusOptions = [
    { value: 'DRAFT', label: 'Nháp' },
    { value: 'SUBMITTED', label: 'Đã nộp' },
    { value: 'CANCELLED', label: 'Đã huỷ' },
    { value: '', label: 'Tất cả' },
  ];

  const closeDialog = () => setDialog(null);
  const closeDrawer = () => setDrawer(null);

  const showSuccess = (message: string) => { setNotice({ tone: 'success', message }); reload(); };
  const showError = (message: string) => { setNotice({ tone: 'error', message }); reload(); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={exporting}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {exporting ? 'Đang xuất…' : 'Xuất CSV'}
          </button>
          {can('manifest.create') && (
            <button
              type="button"
              onClick={() => setDrawer({ kind: 'create' })}
              className="rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 transition"
            >
              + Tạo manifest
            </button>
          )}
        </div>
      </div>

      {notice && (
        <TableNotice
          tone={notice.tone}
          message={notice.message}
          onClose={() => setNotice(null)}
        />
      )}

      <StatusTabs
        options={statusOptions}
        value={state.status}
        counts={meta?.statusCounts ?? {}}
        onChange={setStatus}
      />

      <DenseTable
        caption="Danh sách manifest"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        emptyText="Không có manifest nào khớp bộ lọc."
        sortBy={state.sortBy}
        sortOrder={state.sortOrder}
        onSort={setSort}
        filters={state.filters}
        onFilterChange={handleFilter}
        rowTone={manifestRowTone}
        rowActions={rowActions}
        onRetry={reload}
      />

      {meta && (
        <TablePager
          total={meta.total}
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      )}

      {drawer?.kind === 'detail' && (
        <RowDrawer title={`Manifest ${drawer.row.manifestNo}`} onClose={closeDrawer}>
          <ManifestDetail
            manifest={drawer.row}
            user={currentUser}
            shippingLines={shippingLines}
            consignees={consignees}
            clearingAgents={clearingAgents}
            addMasterBl={addMasterBl}
            addHouseBl={(manifestId, mblId, payload) =>
              addHouseBl(manifestId, mblId, {
                hblNumber: payload.hblNumber,
                consigneeName: payload.consigneeId,
                clearingAgentName: payload.clearingAgentId,
                cargoDescription: payload.cargoDescription,
                grossWeightKg: payload.grossWeightKg,
                packageCount: payload.packageCount,
              })
            }
            onReload={reload}
            onClose={closeDrawer}
          />
        </RowDrawer>
      )}

      {drawer?.kind === 'create' && (
        <RowDrawer title="Tạo Manifest mới" onClose={closeDrawer}>
          <ManifestCreateForm
            shippingLines={shippingLines}
            addManifest={addManifest}
            onSuccess={() => { closeDrawer(); showSuccess('Đã tạo manifest thành công.'); }}
            onCancel={closeDrawer}
          />
        </RowDrawer>
      )}

      {dialog?.kind === 'submit' && (
        <ConfirmDialog
          title="Nộp manifest"
          message={`Nộp manifest ${dialog.row.manifestNo}? Sau khi nộp sẽ không sửa được nữa.`}
          confirmLabel="Nộp"
          onConfirm={async () => {
            const result = await submitManifest(dialog.row.id);
            closeDialog();
            if (result.success) showSuccess(`Đã nộp manifest ${dialog.row.manifestNo}.`);
            else showError(result.error ?? 'Lỗi khi nộp manifest.');
          }}
          onCancel={closeDialog}
        />
      )}

      {dialog?.kind === 'cancel' && (
        <ConfirmDialog
          title="Huỷ manifest"
          message={`Huỷ manifest ${dialog.row.manifestNo}? Thao tác này không thể hoàn tác.`}
          confirmLabel="Xác nhận huỷ"
          tone="danger"
          onConfirm={async () => {
            const result = await cancelManifest(dialog.row.id, '');
            closeDialog();
            if (result.success) showSuccess(`Đã huỷ manifest ${dialog.row.manifestNo}.`);
            else showError(result.error ?? 'Lỗi khi huỷ manifest.');
          }}
          onCancel={closeDialog}
        />
      )}
    </div>
  );
};
```

- [ ] **Step 4: Chạy, xác nhận pass**

Run: `cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test src/components/ManifestsView.render.test.tsx`

Expected: PASS, 1 test.

Run typecheck:
```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" && pnpm --filter @icd/web typecheck
```
Expected: exit 0.

- [ ] **Step 5: Checkpoint (không commit)**

```bash
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019" status --short -- \
  apps/web/src/components/ManifestsView.tsx \
  apps/web/src/components/ManifestsView.render.test.tsx
```

Expected: `ManifestsView.tsx` dưới dạng đã sửa (so với index), `ManifestsView.render.test.tsx` dưới dạng mới.

---

### Task 11: Kiểm tra toàn bộ đợt 3

**Files:** không sửa gì; chỉ chạy kiểm tra. Lỗi phát sinh thì quay lại task tương ứng sửa, rồi chạy lại cả task này.

- [ ] **Step 1: Toàn bộ test web**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" \
  && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx"
```
Expected: dòng tổng kết `fail 0` (số test tăng so với mốc Task 0).

- [ ] **Step 2: Test API của phần đã đổi**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$WT" && rtk pnpm --filter @icd/api test -- manifest
```
Expected: mọi suite PASS, bao gồm `query-manifests.dto.spec`, `manifest-list-query.util.spec`, `manifest-list.spec` và các spec manifests cũ có sẵn.

```bash
cd "$WT" && rtk pnpm --filter @icd/api test -- status-counts
```
Expected: `status-counts.util.spec` PASS.

- [ ] **Step 3: Typecheck hai app**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$WT" && pnpm --filter @icd/web typecheck
```
Expected: exit 0.

```bash
cd "$WT" && pnpm --filter @icd/api typecheck
```
Expected: chỉ còn lỗi TS2339 có sẵn trong `inspection-hold-resolution.spec.ts`, không có lỗi mới.

- [ ] **Step 4: Lint file web mới/đã sửa**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/web" && npx eslint \
  src/services/mappers/manifest-row.mapper.ts \
  src/services/mappers/manifest-row.mapper.test.ts \
  src/services/api/manifests.service.ts \
  src/components/manifests/manifest-actions.ts \
  src/components/manifests/manifest-actions.test.ts \
  src/components/manifests/manifests-table.tsx \
  src/components/manifests/manifests-table.test.tsx \
  src/components/manifests/manifest-mbl-form.ts \
  src/components/manifests/manifest-mbl-form.test.ts \
  src/components/manifests/manifest-hbl-form.ts \
  src/components/manifests/manifest-hbl-form.test.ts \
  src/components/manifests/ManifestDetail.tsx \
  src/components/manifests/ManifestDetail.render.test.tsx \
  src/components/manifests/ManifestCreateForm.tsx \
  src/components/manifests/ManifestCreateForm.render.test.tsx \
  src/components/ManifestsView.tsx \
  src/components/ManifestsView.render.test.tsx
```
Expected: không có error.

- [ ] **Step 5: Lint file API mới/đã sửa**

```bash
cd "D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019/apps/api" && npx eslint \
  src/modules/manifests/dto/manifest/query-manifests.dto.ts \
  src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts \
  src/modules/manifests/utils/manifest-list-query.util.ts \
  src/modules/manifests/utils/manifest-list-query.util.spec.ts \
  src/modules/manifests/services/manifest.service.ts \
  src/modules/manifests/manifest-list.spec.ts
```
Expected: không có error.

- [ ] **Step 6: Rà nhanh phạm vi**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "$WT" status --short -- apps/api/src apps/api/prisma/seed apps/web/src
```
Expected:
- dòng có **cột thứ hai `M`** (thường `MM`: cột một là thay đổi sẵn có của WT so với HEAD, đã vào index tạm từ Task 0) chỉ ở các file Modify trong Bản đồ file;
- dòng `??` là các file Create mới của đợt này; không có file lạ ngoài danh sách.

- [ ] **Step 7: Grep kiểm tra không còn mã cũ**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
grep -n "window\.prompt\|window\.confirm\|window\.alert\|showMblModal\|showHblModal\|showCreateModal" \
  "$WT/apps/web/src/components/ManifestsView.tsx"
```
Expected: không có dòng nào.

```bash
grep -n "testContainerInput\|CollectionState\|grid-cols-3\|lg:grid-cols-3" \
  "$WT/apps/web/src/components/ManifestsView.tsx"
```
Expected: không có dòng nào (đã xoá ISO card, layout grid 3 cột).

```bash
grep -rn "validateISO6346" "$WT/apps/web/src" | grep -v "lib/iso6346"
```
Expected: chỉ còn các dòng trong `components/release-orders/container-lines.ts`; không còn dòng nào trong `ManifestsView.tsx` (re-export đã bỏ theo spec §3.4).

- [ ] **Step 8: Checkpoint (không commit)**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
GIT_INDEX_FILE=D:/tmp/orders-phase3.index git -C "$WT" status --short -- \
  apps/api/src/modules/manifests \
  apps/web/src/services/mappers/manifest-row.mapper.ts \
  apps/web/src/services/api/manifests.service.ts \
  apps/web/src/components/manifests \
  apps/web/src/components/ManifestsView.tsx
```

---

### Task 12: Đóng gói patch và áp vào main (chỉ khi người dùng đồng ý)

**Files:**
- Create: `docs/superpowers/patches/2026-12-13-orders-phase-3.patch`

Ghi chú:
- Dùng index tạm từ Task 0, **không** đụng index thật của worktree, không commit.
- Chỉ `git add -N` danh sách file Create tường minh.
- Áp vào main **chỉ** khi người dùng trả lời đồng ý. Ở main: chỉ `commit` + `push` ở Step 7 (danh sách file tường minh, theo yêu cầu "xong tới đâu up git tới đó"); không `stash`, `checkout`, `reset`, `clean`, `restore`, không `pnpm install`.

- [ ] **Step 1: Đánh dấu file mới trong index tạm**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$WT"
export GIT_INDEX_FILE=D:/tmp/orders-phase3.index
git add -N -- \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.ts \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.spec.ts \
  apps/api/src/modules/manifests/manifest-list.spec.ts \
  apps/web/src/services/mappers/manifest-row.mapper.ts \
  apps/web/src/services/mappers/manifest-row.mapper.test.ts \
  apps/web/src/services/api/manifests.service.ts \
  apps/web/src/components/manifests/manifest-actions.ts \
  apps/web/src/components/manifests/manifest-actions.test.ts \
  apps/web/src/components/manifests/manifests-table.tsx \
  apps/web/src/components/manifests/manifests-table.test.tsx \
  apps/web/src/components/manifests/manifest-mbl-form.ts \
  apps/web/src/components/manifests/manifest-mbl-form.test.ts \
  apps/web/src/components/manifests/manifest-hbl-form.ts \
  apps/web/src/components/manifests/manifest-hbl-form.test.ts \
  apps/web/src/components/manifests/ManifestDetail.tsx \
  apps/web/src/components/manifests/ManifestDetail.render.test.tsx \
  apps/web/src/components/manifests/ManifestCreateForm.tsx \
  apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx \
  apps/web/src/components/ManifestsView.render.test.tsx
git diff --binary --stat -- \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.ts \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.ts \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.spec.ts \
  apps/api/src/modules/manifests/services/manifest.service.ts \
  apps/api/src/modules/manifests/manifest-list.spec.ts \
  apps/web/src/services/mappers/manifest-row.mapper.ts \
  apps/web/src/services/mappers/manifest-row.mapper.test.ts \
  apps/web/src/services/api/manifests.service.ts \
  apps/web/src/components/manifests/manifest-actions.ts \
  apps/web/src/components/manifests/manifest-actions.test.ts \
  apps/web/src/components/manifests/manifests-table.tsx \
  apps/web/src/components/manifests/manifests-table.test.tsx \
  apps/web/src/components/manifests/manifest-mbl-form.ts \
  apps/web/src/components/manifests/manifest-mbl-form.test.ts \
  apps/web/src/components/manifests/manifest-hbl-form.ts \
  apps/web/src/components/manifests/manifest-hbl-form.test.ts \
  apps/web/src/components/manifests/ManifestDetail.tsx \
  apps/web/src/components/manifests/ManifestDetail.render.test.tsx \
  apps/web/src/components/manifests/ManifestCreateForm.tsx \
  apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx \
  apps/web/src/components/ManifestsView.tsx \
  apps/web/src/components/ManifestsView.render.test.tsx
unset GIT_INDEX_FILE
```

Expected từ `--stat`: chỉ liệt kê các file trong Bản đồ file. Nếu thấy file lạ: dừng, báo người dùng.

- [ ] **Step 2: Xác nhận patch đợt 2 đã áp vào main**

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
# Kiểm file được tạo bởi đợt 2 — phải tồn tại trên main trước khi áp đợt 3
test -f "$MAIN/apps/web/src/services/mappers/depot-order-row.mapper.ts" && echo "OK: đợt 2 đã áp vào main" || echo "THIẾU: áp patch đợt 2 vào main trước (docs/superpowers/patches/2026-12-13-orders-phase-2.patch)"
```

Expected: dòng `OK: đợt 2 đã áp vào main`. Nếu `THIẾU`: **dừng ngay** — áp patch đợt 2 vào main trước (xem Task 11 trong plan đợt 2), rồi quay lại bước này.

- [ ] **Step 3: Xuất patch và kiểm tra**

```bash
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$WT"
mkdir -p docs/superpowers/patches
export GIT_INDEX_FILE=D:/tmp/orders-phase3.index
git diff --binary -- \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.ts \
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.ts \
  apps/api/src/modules/manifests/utils/manifest-list-query.util.spec.ts \
  apps/api/src/modules/manifests/services/manifest.service.ts \
  apps/api/src/modules/manifests/manifest-list.spec.ts \
  apps/web/src/services/mappers/manifest-row.mapper.ts \
  apps/web/src/services/mappers/manifest-row.mapper.test.ts \
  apps/web/src/services/api/manifests.service.ts \
  apps/web/src/components/manifests/manifest-actions.ts \
  apps/web/src/components/manifests/manifest-actions.test.ts \
  apps/web/src/components/manifests/manifests-table.tsx \
  apps/web/src/components/manifests/manifests-table.test.tsx \
  apps/web/src/components/manifests/manifest-mbl-form.ts \
  apps/web/src/components/manifests/manifest-mbl-form.test.ts \
  apps/web/src/components/manifests/manifest-hbl-form.ts \
  apps/web/src/components/manifests/manifest-hbl-form.test.ts \
  apps/web/src/components/manifests/ManifestDetail.tsx \
  apps/web/src/components/manifests/ManifestDetail.render.test.tsx \
  apps/web/src/components/manifests/ManifestCreateForm.tsx \
  apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx \
  apps/web/src/components/ManifestsView.tsx \
  apps/web/src/components/ManifestsView.render.test.tsx \
  > docs/superpowers/patches/2026-12-13-orders-phase-3.patch
unset GIT_INDEX_FILE
git -C "$MAIN" apply --check "$WT/docs/superpowers/patches/2026-12-13-orders-phase-3.patch"
```

Expected: `apply --check` im lặng, exit 0. Nếu báo lỗi whitespace/CRLF: hỏi người dùng có thử `--ignore-whitespace` không.

- [ ] **Step 4: Hỏi người dùng**

Báo:
- Đường dẫn patch: `$WT/docs/superpowers/patches/2026-12-13-orders-phase-3.patch`
- Số file thay đổi (từ `--stat`)
- Kết quả `apply --check`

Hỏi: **"Áp patch Lệnh đợt 3 (Manifest) vào main?"** Dừng ở đây cho tới khi người dùng trả lời.

- [ ] **Step 5: Áp vào main (chỉ sau khi người dùng đồng ý)**

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
git -C "$MAIN" apply "$WT/docs/superpowers/patches/2026-12-13-orders-phase-3.patch"
rtk git -C "$MAIN" status --short
```

Expected: exit 0. `status` cho thấy các file đã sửa/thêm khớp Bản đồ file.

- [ ] **Step 6: Kiểm lại trên main**

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
cd "$MAIN/apps/web" && node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs --test "src/**/*.test.ts" "src/**/*.test.tsx"
```
Expected: `fail 0`.

```bash
cd "$MAIN" && pnpm --filter @icd/web typecheck
cd "$MAIN" && pnpm --filter @icd/api typecheck
```
Expected: exit 0 (ngoại lệ TS2339 như trên).

```bash
cd "$MAIN" && rtk pnpm --filter @icd/api test -- manifest
```
Expected: mọi suite PASS.

- [ ] **Step 7: Commit + push trên main (chỉ sau khi Step 6 xanh)**

Người dùng đã yêu cầu ngày 2026-12-14: "cứ xong tới đâu up git giúp tôi tới đó", trên nhánh `feat/logistics-interface-refresh` của main checkout. Chỉ commit **đúng danh sách file của patch** cộng file patch; không commit ở worktree; không đụng nhánh `main` trên GitHub; không `stash`/`checkout`/`reset`/`clean`/`restore`.

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
WT="D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/bypass-auth-login-bb9019"
cd "$MAIN"
[ "$(git rev-parse --abbrev-ref HEAD)" = "feat/logistics-interface-refresh" ] || { echo "STOPPED — main không ở nhánh feat/logistics-interface-refresh"; exit 1; }
mkdir -p docs/superpowers/patches
cp "$WT/docs/superpowers/patches/2026-12-13-orders-phase-3.patch" docs/superpowers/patches/
FILES=(
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.ts
  apps/api/src/modules/manifests/dto/manifest/query-manifests.dto.spec.ts
  apps/api/src/modules/manifests/utils/manifest-list-query.util.ts
  apps/api/src/modules/manifests/utils/manifest-list-query.util.spec.ts
  apps/api/src/modules/manifests/services/manifest.service.ts
  apps/api/src/modules/manifests/manifest-list.spec.ts
  apps/web/src/services/mappers/manifest-row.mapper.ts
  apps/web/src/services/mappers/manifest-row.mapper.test.ts
  apps/web/src/services/api/manifests.service.ts
  apps/web/src/components/manifests/manifest-actions.ts
  apps/web/src/components/manifests/manifest-actions.test.ts
  apps/web/src/components/manifests/manifests-table.tsx
  apps/web/src/components/manifests/manifests-table.test.tsx
  apps/web/src/components/manifests/manifest-mbl-form.ts
  apps/web/src/components/manifests/manifest-mbl-form.test.ts
  apps/web/src/components/manifests/manifest-hbl-form.ts
  apps/web/src/components/manifests/manifest-hbl-form.test.ts
  apps/web/src/components/manifests/ManifestDetail.tsx
  apps/web/src/components/manifests/ManifestDetail.render.test.tsx
  apps/web/src/components/manifests/ManifestCreateForm.tsx
  apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx
  apps/web/src/components/ManifestsView.tsx
  apps/web/src/components/ManifestsView.render.test.tsx
  docs/superpowers/patches/2026-12-13-orders-phase-3.patch
)
git add -- "${FILES[@]}"
git commit -m "feat(orders): Manifest dạng bảng ContPark (đợt 3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- "${FILES[@]}"
rtk git push origin feat/logistics-interface-refresh
git rev-parse HEAD
git rev-parse origin/feat/logistics-interface-refresh
```

Expected: commit báo `24 files changed` (hoặc ít hơn nếu có file không đổi); push thành công; hai dòng `rev-parse` cuối in **cùng một SHA**. `git commit -- <paths>` chỉ ghi các path đã liệt kê, nên thay đổi khác đang có ở main không bị kéo theo. Nếu push bị từ chối (non-fast-forward): dừng, báo người dùng, **không** `--force`.

- [ ] **Step 8: Checkpoint** — báo người dùng SHA commit và trạng thái push. Worktree vẫn không commit.

---

### Task 13: Dữ liệu demo + xem giao diện (chỉ khi người dùng đồng ý)

**Files:**
- Create: `D:/tmp/orders-demo/demo_manifests.py`

Ghi chú:
- API main chạy trên cổng 3002 (`http://localhost:3002/api`), web main trên cổng 5174.
- Script dùng Python thuần (`urllib`), chạy với `python -I`.
- Script **không in** email, mật khẩu hay token.
- Demo tạo: 1 manifest DRAFT có MBL/HBL, 1 manifest SUBMITTED, 1 manifest CANCELLED.
- Nhận biết demo bằng `vesselName` chứa prefix `DEMO-VESSEL-` (ví dụ `DEMO-VESSEL-01`).
- Idempotent: skip nếu đã tồn tại manifest có `vesselName` như trên.
- Không xoá hay huỷ manifest không phải demo (không có `DEMO-VESSEL-` trong vesselName).
- Nếu API từ chối: in `STOPPED — <bước>` và `sys.exit(1)`. Không tự chèn dữ liệu nền.
- Sau khi apply xong: xoá file `D:/tmp/orders-demo/login_out_mf.js` (nếu có) để không lộ token.

- [ ] **Step 1: Viết script `demo_manifests.py`**

Script Python tham chiếu để thực thi khi demo:

```
# File: D:/tmp/orders-demo/demo_manifests.py
# Chạy: python -I demo_manifests.py <path-to-.env> check|apply
#
# Mode check: chỉ đọc, không ghi DB.
# Mode apply: tạo 3 manifest demo (DRAFT+MBL+HBL / SUBMITTED / CANCELLED).
#
# Nhận diện demo: vesselName chứa "DEMO-VESSEL-"
# Idempotent: bỏ qua record đã tồn tại theo vesselName.
# An toàn: không in email/password/token; không xoá/huỷ record không phải demo.
# Token được dùng trong memory, không ghi ra file.
#
# Quy trình:
# 1. Đọc BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD từ .env (không in ra).
# 2. POST /auth/login => lấy accessToken (không in ra).
# 3. Gọi GET /manifests để lấy statusCounts và danh sách demo đã có.
# 4. Mode check: in thống kê rồi thoát.
# 5. Mode apply: tạo manifest 1 (DRAFT) + MBL + HBL, manifest 2 (SUBMITTED),
#    manifest 3 (CANCELLED). Mỗi bước in kết quả cô đọng (id prefix 8 ký tự).
# 6. In statusCounts sau khi áp xong.
# 7. Không dùng token sau khi xong (biến bị thu hồi khi hàm thoát).
```

Nội dung đầy đủ của script:

```python
"""Demo data for manifests (orders phase 3).

Usage: python -I demo_manifests.py <root .env> check|apply

- check: read-only, prints what would be created.
- apply: creates 3 manifest demos through the real API (main, port 3002).
Never prints email, password or tokens.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

sys.stdout.reconfigure(encoding='utf-8')

API = 'http://localhost:3002/api'
VESSEL_PREFIX = 'DEMO-VESSEL-'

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
    sys.exit('login failed (' + str(login['HTTP_ERROR']) + ') - API chưa chạy hoặc .env thiếu tài khoản admin.')
d = login.get('data', login)
TOKEN = d.get('accessToken') or d.get('access_token')
if not TOKEN:
    sys.exit('login failed - không nhận được access token.')


def get(path):
    res = call('GET', path, token=TOKEN)
    if 'HTTP_ERROR' in res:
        sys.exit(f'STOPPED — GET {path}: {error_of(res)}')
    return res


def write(method, path, body=None):
    res = call(method, path, body, token=TOKEN)
    return (None, error_of(res)) if 'HTTP_ERROR' in res else (res.get('data', res), None)


def iso_now_plus(days):
    dt = datetime.now(tz=timezone.utc) + timedelta(days=days)
    return dt.strftime('%Y-%m-%dT%H:%M:%S.000Z')


def short(uid):
    return str(uid)[:8] if uid else '?'


# ── CHECK ─────────────────────────────────────────────────────────────────────

mf_list = get('/manifests?pageSize=200')
mf_meta = mf_list.get('meta', {})
existing = mf_list.get('data', [])
demo_existing = [m for m in existing if VESSEL_PREFIX in str(m.get('vesselName', ''))]

master = get('/admin/master-data')
master_data = master.get('data', master)
shipping_lines = master_data.get('shippingLines') or []
consignees = master_data.get('consignees') or []
clearing_agents = master_data.get('clearingAgents') or []

active_sl = [sl for sl in shipping_lines if sl.get('active')]
active_co = [c for c in consignees if c.get('active')]
active_ca = [a for a in clearing_agents if a.get('active')]

print('--- Manifest statusCounts:', json.dumps(mf_meta.get('statusCounts', {}), ensure_ascii=False))
print(f'--- Manifest hiện có: {len(existing)} (demo {VESSEL_PREFIX}*: {len(demo_existing)})')
print(f'--- Hãng tàu active: {len(active_sl)}, Chủ hàng active: {len(active_co)}, Đại lý active: {len(active_ca)}')

PLAN = [
    # (vessel_suffix, final_state, note)
    ('01', 'DRAFT', 'Demo: manifest nháp có MBL + HBL'),
    ('02', 'SUBMITTED', 'Demo: manifest đã nộp'),
    ('03', 'CANCELLED', 'Demo: manifest đã huỷ'),
]

print('--- Sẽ tạo:')
for suffix, final, note in PLAN:
    print(f'    {VESSEL_PREFIX}{suffix} → {final} ({note})')

if mode == 'check':
    sys.exit(0)

# ── APPLY ─────────────────────────────────────────────────────────────────────

if demo_existing:
    print(f'STOPPED — đã có {len(demo_existing)} manifest {VESSEL_PREFIX}* trong DB, không tạo trùng.')
    sys.exit(1)
if not active_sl:
    print('STOPPED — không có hãng tàu active. Không tự chèn dữ liệu nền.')
    sys.exit(1)
if not active_co:
    print('STOPPED — không có chủ hàng active. Không tự chèn dữ liệu nền.')
    sys.exit(1)
if not active_ca:
    print('STOPPED — không có đại lý thông quan active. Không tự chèn dữ liệu nền.')
    sys.exit(1)

sl_id = active_sl[0]['id']
sl_name = active_sl[0]['name']
co_id = active_co[0]['id']
ca_id = active_ca[0]['id']

print('\n=== Tạo manifest demo ===')

# --- Manifest 1: DRAFT + MBL + HBL ---
body1 = {
    'vesselName': f'{VESSEL_PREFIX}01',
    'voyageNo': 'VOY-001W',
    'shippingLineId': sl_id,
    'eta': iso_now_plus(5),
    'portOfLoading': 'VNSGN',
    'portOfDischarge': 'VNICD',
}
mf1, err = write('POST', '/manifests', body1)
if err:
    sys.exit(f'STOPPED — tạo manifest 1: {err}')
mf1_id = mf1.get('id') if isinstance(mf1, dict) else None
print(f'  Manifest 1 (DRAFT): id={short(mf1_id)} vessel={VESSEL_PREFIX}01')

mbl_body = {
    'mblNumber': 'DEMO-MBL-001',
    'shippingLineId': sl_id,
}
mbl, err = write('POST', f'/manifests/{mf1_id}/master-bls', mbl_body)
if err:
    sys.exit(f'STOPPED — tạo MBL: {err}')
mbl_id = mbl.get('id') if isinstance(mbl, dict) else None
print(f'  MBL: id={short(mbl_id)} number=DEMO-MBL-001')

hbl_body = {
    'hblNumber': 'DEMO-HBL-001',
    'consigneeId': co_id,
    'clearingAgentId': ca_id,
    'cargoDescription': 'Hàng điện tử demo',
    'grossWeight': 1000.0,
    'packageCount': 10,
}
hbl, err = write('POST', f'/manifests/{mf1_id}/master-bls/{mbl_id}/house-bls', hbl_body)
if err:
    sys.exit(f'STOPPED — tạo HBL: {err}')
print(f'  HBL: id={short(hbl.get("id") if isinstance(hbl, dict) else None)} number=DEMO-HBL-001')

# --- Manifest 2: SUBMITTED ---
body2 = {
    'vesselName': f'{VESSEL_PREFIX}02',
    'voyageNo': 'VOY-002W',
    'shippingLineId': sl_id,
    'eta': iso_now_plus(10),
    'portOfLoading': 'CNSHA',
    'portOfDischarge': 'VNICD',
}
mf2, err = write('POST', '/manifests', body2)
if err:
    sys.exit(f'STOPPED — tạo manifest 2: {err}')
mf2_id = mf2.get('id') if isinstance(mf2, dict) else None
print(f'  Manifest 2 (→SUBMITTED): id={short(mf2_id)} vessel={VESSEL_PREFIX}02')

_, err = write('POST', f'/manifests/{mf2_id}/submit')
if err:
    sys.exit(f'STOPPED — submit manifest 2: {err}')
print(f'  Manifest 2: submitted OK')

# --- Manifest 3: CANCELLED ---
body3 = {
    'vesselName': f'{VESSEL_PREFIX}03',
    'voyageNo': 'VOY-003W',
    'shippingLineId': sl_id,
    'eta': iso_now_plus(15),
    'portOfLoading': 'SGSIN',
    'portOfDischarge': 'VNICD',
}
mf3, err = write('POST', '/manifests', body3)
if err:
    sys.exit(f'STOPPED — tạo manifest 3: {err}')
mf3_id = mf3.get('id') if isinstance(mf3, dict) else None
print(f'  Manifest 3 (→CANCELLED): id={short(mf3_id)} vessel={VESSEL_PREFIX}03')

_, err = write('POST', f'/manifests/{mf3_id}/cancel', {})
if err:
    sys.exit(f'STOPPED — cancel manifest 3: {err}')
print(f'  Manifest 3: cancelled OK')

# --- Kết quả ---
mf_after = get('/manifests?pageSize=200')
print('\n--- statusCounts sau apply:', json.dumps(mf_after.get('meta', {}).get('statusCounts', {}), ensure_ascii=False))

# Dọn dẹp token file nếu tồn tại
token_file = 'D:/tmp/orders-demo/login_out_mf.js'
if os.path.exists(token_file):
    os.remove(token_file)

TOKEN = None  # noqa: F841 — tắt tham chiếu token
print('\nDemo manifests hoàn tất.')
```

- [ ] **Step 2: Chạy `check` (chỉ đọc)**

```bash
mkdir -p D:/tmp/orders-demo
```

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
python -I D:/tmp/orders-demo/demo_manifests.py "$MAIN/.env" check
```
Expected:
- In ra `statusCounts` manifest hiện tại;
- In ra số hãng tàu, chủ hàng, đại lý active;
- Không ghi gì vào DB.

Nếu `login failed`: API main (`http://localhost:3002/api`) chưa chạy. Báo người dùng.

- [ ] **Step 3: Hỏi người dùng**

Báo kết quả `check`. Hỏi: **"Tạo dữ liệu demo cho tab Manifest?"** Dừng tới khi người dùng trả lời.

- [ ] **Step 4: Chạy `apply` (chỉ sau khi người dùng đồng ý)**

```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
python -I D:/tmp/orders-demo/demo_manifests.py "$MAIN/.env" apply
```
Expected: mỗi bước in kết quả. Cuối: `statusCounts` có DRAFT >= 1, SUBMITTED >= 1, CANCELLED >= 1.

- [ ] **Step 5: Xem giao diện trên main**

Mở web main cổng 5174. Tự đăng nhập bằng `D:/tmp/yardmap/login_inject_main.py`:
```bash
MAIN="D:/Project/Đồ Án 4 +Mobile/icd-management"
python -I D:/tmp/yardmap/login_inject_main.py "$MAIN/.env" D:/tmp/orders-demo/login_out_mf.js
```
Đọc nội dung file `D:/tmp/orders-demo/login_out_mf.js`, đưa vào `javascript_tool` trong tab main-web, rồi xoá file ngay sau đó:
```bash
rm D:/tmp/orders-demo/login_out_mf.js
```

Điều hướng đến `http://localhost:5174/app/manifests`. Kiểm và chụp màn hình:

1. Tab mặc định "Nháp" hiện manifest DEMO-VESSEL-01 kèm Số MBL = 1. Số đếm tab đúng.
2. Tab "Đã nộp" hiện DEMO-VESSEL-02.
3. Tab "Đã huỷ" hiện DEMO-VESSEL-03.
4. Tab "Tất cả" thấy cả 3.
5. Nhấn "Xem" trên DEMO-VESSEL-01 — drawer hiện thông tin manifest, cây MBL→HBL với DEMO-MBL-001 và DEMO-HBL-001.
6. Nút "Nộp" hiện trên dòng DRAFT; "Huỷ" hiện trên DRAFT và SUBMITTED; "Xem" hiện trên mọi dòng.
7. Nút "+ Tạo manifest" hiện đầu bảng.

**Không** bấm nút thực hiện thao tác trên giao diện nếu người dùng chưa yêu cầu.

- [ ] **Step 6: Checkpoint** — báo người dùng kết quả kèm ảnh chụp. Không commit.

---

## Sai khác so với spec (đã cân nhắc, giữ nguyên)

| # | Spec | Plan | Lý do |
|---|---|---|---|
| 1 | §10: `cancelManifest(id, reason)` gửi `{ reason }` nhưng endpoint bỏ qua | Form Huỷ không có ô lý do; `cancelManifest(id, '')` | Spec §10 nêu rõ đây là giới hạn đã biết. Giữ theo spec §7.3: "không có ô lý do (endpoint không nhận body)". |
| 2 | §7.4 `addHouseBl(manifestId, mblId, payload)` — payload AppContext nhận `consigneeName`/`clearingAgentName` | View truyền `consigneeId`/`clearingAgentId` vào `HblFormInput` nhưng ManifestsView chuyển đổi thành tên khi gọi AppContext | AppContext.addHouseBl nhận `{ ..., consigneeName, clearingAgentName }` và gọi `idFor`. ManifestDetail lưu ID từ select. ManifestsView tìm tên từ danh mục khi wrap lại. Vì `idFor` nhận cả id lẫn tên, truyền thẳng id cũng resolve được. |
| 3 | §3.2 `row-tone.ts` chỉ thêm, không đổi | Không thay đổi `row-tone.ts` trong đợt 3 | DRAFT→'neutral' (mặc định), SUBMITTED→'done' (đợt 1), CANCELLED→'muted' (đã có). Không cần thêm. |
| 4 | §7.3 nút thứ tự: Nộp, Huỷ, Xem | `manifestActions` trả đúng thứ tự ['submit', 'cancel', 'view'] | Khớp spec §7.3. |
| 5 | §7.4 drawer Xem trong spec dùng `RowDrawer` | Dùng `RowDrawer` như các tab khác | Thống nhất với pattern cả dự án. |
| 6 | §9.4 script demo nhận biết demo bằng gì | Nhận biết bằng `vesselName` chứa prefix `DEMO-VESSEL-` | `manifestNo` được sinh tự động bởi server (`generateManifestNumber`) nên không dùng được làm key nhận biết. `vesselName` là trường truyền vào khi tạo, dùng được. |
| 7 | §7.5 nút "Xuất CSV" trong ManifestsView | Nút "Xuất CSV" được cài đầy đủ: `csv` callback trên mọi cột xuất được; `exportAllPages`+`downloadCsv` trong `exportCsv` handler; nút trong header theo mẫu `TruckVisitsView` | Triển khai thủ công giống `TruckVisitsView` vì `DenseTable` không tích hợp CSV tự động (không có built-in CSV prop). |
