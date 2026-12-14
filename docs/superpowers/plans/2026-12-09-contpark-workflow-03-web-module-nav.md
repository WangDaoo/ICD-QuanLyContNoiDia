# Luồng ContPark — Plan 03: Điều hướng web theo module

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thay `Sidebar` dọc của web bằng thanh module ngang (`ModuleBar`) và dải tab con (`ModuleTabs`) giống header navigation của ContPark. URL `/app/<tab>`, nhãn, icon, badge và phân quyền tab giữ nguyên.

**Architecture:**
- Dữ liệu điều hướng thuần (không React) đặt trong `apps/web/src/navigation-modules.ts` gồm `NavTabId`, `MODULES`, `moduleOf`, `visibleTabs`, `visibleModules`, `moduleTarget`, `TAB_LABELS`.
- Badge tính bằng hàm thuần trong `apps/web/src/navigation-badges.ts`. Hai file này test bằng `node:test`.
- Component React chỉ ghép dữ liệu với `useApp()`:
  - `ModuleBar` là thanh ngang, chỉ hiện từ `lg` trở lên.
  - `ModuleDrawer` là drawer dưới `lg`, chứa `ModuleBar variant="drawer"`.
  - `ModuleTabs` là dải tab con.
- Các component này được test render tĩnh bằng `renderToStaticMarkup`.
- Riêng hành vi click được test qua hàm thuần `moduleTarget`.

**Tech Stack:**
- React 19, react-router-dom v7, Tailwind v4 (token trong `apps/web/src/index.css`), lucide-react 0.546.
- Test: `node:test` chạy bằng `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-contpark-workflow-design.md` §13.1. Chỉ mục: `2026-12-09-contpark-workflow-00-index.md`. Tham chiếu UI: `docs/research/navis-n4-contpark-ui.md`:
- ContPark dùng "header navigation ngang (module sections)".
- N4 đổi chế độ làm việc thì "thay đổi toàn bộ thanh menu phía trên".

---

## 0. Môi trường và lệnh (đã xác nhận ngày 2026-12-09 trên main checkout)

- **Nơi chạy:** cwd là main checkout `D:\Project\Đồ Án 4 +Mobile\icd-management`. Áp dụng addendum X-1 trong chỉ mục §2:
  - Không `git commit/stash/checkout/reset/clean/restore`.
  - Không `pnpm install`.
  - Bước "Commit" được thay bằng **Checkpoint**.
- **Lệnh test web.** tsx chỉ có trong `apps/web/node_modules/.bin`, không được hoist lên root. Vì vậy chạy qua `pnpm exec` (cwd tự chuyển vào `apps/web`, đường dẫn tương đối theo `apps/web`):

  ```
  pnpm --filter @icd/web exec tsx --test src/navigation.test.ts
  ```

  - **Không** dùng `node --test --import tsx ...` ở root. Lệnh đó lỗi `ERR_MODULE_NOT_FOUND: Cannot find package 'tsx'`.
- **Toàn bộ test web:**

  ```
  pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"
  ```

  - Baseline hiện tại: `ℹ tests 107`, `ℹ pass 107`, `ℹ fail 0`.
- **Typecheck web:** `pnpm --filter @icd/web typecheck`. Baseline sạch: chỉ in `> tsc --noEmit`, exit 0.
- Số dòng trích bên dưới lấy từ main ngày 2026-12-09 và có thể lệch vài dòng. Luôn định vị bằng đoạn code trích nguyên văn.

## 1. Hiện trạng cần giữ nguyên khi bỏ `Sidebar`

`apps/web/src/components/Sidebar.tsx` hiện đảm nhiệm các việc sau. Plan này chuyển từng việc sang nơi mới:

| Trách nhiệm của Sidebar | Nơi mới |
|---|---|
| Kiểu `NavTabId` (27 tab), được 14 file import | `navigation-modules.ts` |
| Nhãn tiếng Việt và icon lucide cho từng tab | `TAB_LABELS` trong `navigation-modules.ts`, `TAB_ICONS` trong `components/navigation-icons.ts` |
| Lọc tab theo `canAccessWebTab`, bỏ nhóm rỗng | `visibleTabs`, `visibleModules` |
| Badge `work-queue` (số việc, `bg-rose-700 text-white`) | `computeNavBadges` |
| Badge `containers` (`${n} HOLD`, `bg-amber-600 text-white`) | `computeNavBadges` |
| Badge `handovers` (`${n} chờ duyệt`, `bg-amber-500 text-white`) | `computeNavBadges` |
| `aria-current="page"` cho tab đang mở | `ModuleTabs` |
| Drawer di động (nút menu trong Header, backdrop "Đóng menu điều hướng") | `ModuleDrawer`. Ngưỡng đổi từ `md` sang `lg` |
| Thẻ người dùng (tên, email, vai trò) ở chân sidebar | Chân `ModuleDrawer`. Ở desktop, Header đã hiện tên và vai trò, nay thêm `title` = email |

**Tab `admin`:** Sidebar không hiển thị tab này nhưng route `/app/admin` vẫn render `ReportsView`. Plan xếp `admin` vào module **Quản trị** đúng theo spec, nhưng đánh dấu ẩn trong `HIDDEN_TABS`:
- Tab vẫn định tuyến được và `moduleOf('admin')` trả về Quản trị.
- Tab không bao giờ xuất hiện trong `ModuleTabs`.
- Tab không làm module Quản trị hiện ra.

## 2. File Structure

| Hành động | File | Trách nhiệm |
|---|---|---|
| Tạo | `apps/web/src/navigation-modules.ts` | `NavTabId`, `ModuleId`, `NavModule`, `NavUser`, `MODULES` (8 module), `HIDDEN_TABS`, `TAB_LABELS`, `ALL_TABS`, `moduleOf`, `visibleTabs`, `visibleModules`, `moduleTarget`. Không import React hay lucide. |
| Tạo | `apps/web/src/navigation-modules.test.ts` | Mỗi tab thuộc đúng một module, có nhãn, URL và quyền; kiểm tra lọc module và module đích khi click. |
| Tạo | `apps/web/src/navigation-badges.ts` | `NavBadge`, `NavBadges`, `computeNavBadges`, `moduleBadgeCount`. |
| Tạo | `apps/web/src/navigation-badges.test.ts` | Badge giữ đúng chữ và màu cũ; badge module là tổng badge của các tab nhìn thấy. |
| Tạo | `apps/web/src/components/navigation-icons.ts` | `TAB_ICONS: Record<NavTabId, LucideIcon>`, `MODULE_ICONS: Record<ModuleId, LucideIcon>`. |
| Tạo | `apps/web/src/components/useNavBadges.ts` | Hook: `useApp()` → `computeNavBadges` (memo). |
| Tạo | `apps/web/src/components/ModuleTabs.tsx` | Dải tab con của module đang mở. |
| Tạo | `apps/web/src/components/ModuleTabs.render.test.tsx` | Test render tĩnh. |
| Tạo | `apps/web/src/components/ModuleBar.tsx` | Thanh module: variant `bar` (≥ `lg`) và `drawer`. |
| Tạo | `apps/web/src/components/ModuleBar.render.test.tsx` | Test render tĩnh. |
| Tạo | `apps/web/src/components/ModuleDrawer.tsx` | Drawer < `lg`: backdrop, `ModuleBar variant="drawer"`, thẻ người dùng, Esc để đóng. Export `MODULE_DRAWER_ID`. |
| Tạo | `apps/web/src/components/ModuleDrawer.render.test.tsx` | Test render tĩnh. |
| Tạo | `apps/web/src/components/Header.render.test.tsx` | Nút menu `lg:hidden`, `aria-expanded`, `aria-controls`. |
| Sửa | `apps/web/src/navigation.ts` | Import `NavTabId` từ `navigation-modules`. Bỏ mảng `tabs` trùng lặp, dùng `ALL_TABS`. |
| Sửa | `apps/web/src/App.tsx` | Bỏ `Sidebar`; ghép `ModuleBar`, `ModuleDrawer`, `ModuleTabs`. |
| Sửa | `apps/web/src/components/Header.tsx` | Prop `isMenuOpen`, `lg:hidden`, `aria-expanded`, `aria-controls`, `title` email. |
| Sửa (chỉ dòng import) | 12 view trong `apps/web/src/components/`: `BillingView`, `ContainersView`, `DashboardView`, `EirView`, `GateInView`, `GatePassView`, `HandoversView`, `MovementOrdersView`, `ReportsView`, `TruckVisitsView`, `WorkQueueView`, `YardView` | `NavTabId` lấy từ `../navigation-modules`. |
| **Xoá** | `apps/web/src/components/Sidebar.tsx` | Xoá file đã được git theo dõi trên main. Chỉ xoá trong working tree, không `git rm`, không commit (X-1). |

Không đổi: `services/permissions.ts`, `navigation.test.ts`, mọi view khác, CSS, router. URL `/app/<tab>` giữ nguyên.

---

## Task 1: `navigation-modules.ts` — bảng module và các hàm thuần

**Files:**
- Create: `apps/web/src/navigation-modules.test.ts`
- Create: `apps/web/src/navigation-modules.ts`

- [ ] **Step 1: Viết test (chưa có module nên sẽ đỏ)**

Tạo `apps/web/src/navigation-modules.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ALL_TABS,
  HIDDEN_TABS,
  MODULES,
  TAB_LABELS,
  moduleOf,
  moduleTarget,
  visibleModules,
  visibleTabs,
  type NavTabId,
} from './navigation-modules';
import { isKnownAppPath } from './navigation';
import { canAccessWebTab } from './services/permissions';

const EXPECTED_TABS: NavTabId[] = [
  'dashboard',
  'work-queue',
  'manifests',
  'containers',
  'movement-orders',
  'truck-visits',
  'gate-in',
  'eir',
  'trouble-gate',
  'gate-scheduling',
  'yard',
  'repair',
  'billing',
  'release-orders',
  'depot-orders',
  'gate-pass',
  'edi',
  'handovers',
  'partner-clients',
  'partner-api-logs',
  'customer-portal',
  'master-data',
  'users-roles',
  'settings',
  'reports',
  'admin',
  'activity',
];

test('the 8 modules follow spec §13.1 in order', () => {
  assert.deepEqual(
    MODULES.map((navModule) => [navModule.id, navModule.label, [...navModule.tabs]]),
    [
      ['overview', 'Tổng quan', ['dashboard', 'work-queue', 'reports']],
      ['orders', 'Lệnh', ['manifests', 'release-orders', 'depot-orders', 'movement-orders']],
      ['gate', 'Cổng', ['gate-scheduling', 'truck-visits', 'gate-in', 'eir', 'trouble-gate', 'gate-pass']],
      ['yard', 'Bãi', ['yard', 'containers']],
      ['mnr', 'M&R', ['repair']],
      ['finance', 'Tài chính', ['billing']],
      ['edi-partners', 'EDI & Đối tác', ['edi', 'handovers', 'partner-clients', 'partner-api-logs', 'customer-portal']],
      ['admin', 'Quản trị', ['master-data', 'users-roles', 'settings', 'activity', 'admin']],
    ],
  );
});

test('each of the 27 tabs belongs to exactly one module', () => {
  assert.equal(EXPECTED_TABS.length, 27);
  assert.equal(ALL_TABS.length, 27);
  assert.deepEqual([...ALL_TABS].sort(), [...EXPECTED_TABS].sort());
  for (const tab of EXPECTED_TABS) {
    const owners = MODULES.filter((navModule) => navModule.tabs.includes(tab));
    assert.equal(owners.length, 1, `${tab} must belong to exactly one module`);
    assert.equal(moduleOf(tab).id, owners[0].id, `${tab} moduleOf`);
  }
});

test('every tab keeps a label, a URL and a permission rule', () => {
  for (const tab of ALL_TABS) {
    assert.ok(TAB_LABELS[tab].trim().length > 0, `${tab} label`);
    assert.equal(isKnownAppPath(`/app/${tab}`), true, `${tab} url`);
    assert.equal(canAccessWebTab({ permissionCodes: ['*'] }, tab), true, `${tab} permission rule`);
  }
  assert.equal(TAB_LABELS['work-queue'], 'Danh sách công việc');
  assert.equal(TAB_LABELS['gate-pass'], 'Xuất cổng');
  assert.equal(TAB_LABELS.handovers, 'Bàn giao vận chuyển');
  assert.equal(TAB_LABELS.activity, 'Nhật ký kiểm toán');
});

test('admin is a routable alias inside Quản trị that is never shown as a tab', () => {
  assert.equal(moduleOf('admin').id, 'admin');
  assert.equal(HIDDEN_TABS.has('admin'), true);
  const adminModule = MODULES.find((navModule) => navModule.id === 'admin');
  assert.ok(adminModule);
  assert.deepEqual(visibleTabs(adminModule, { permissionCodes: ['*'] }), [
    'master-data',
    'users-roles',
    'settings',
    'activity',
  ]);
});

test('modules without an accessible visible tab are hidden', () => {
  const gateUser = { permissionCodes: ['container.read', 'gate_in.create'] };
  assert.deepEqual(visibleModules(gateUser).map((navModule) => navModule.id), ['overview', 'gate', 'yard']);
  // reports.read opens `reports` (Tổng quan) and the hidden `admin` alias: Quản trị stays hidden.
  assert.deepEqual(visibleModules({ permissionCodes: ['reports.read'] }).map((navModule) => navModule.id), ['overview']);
  assert.deepEqual(
    visibleModules({ permissionCodes: ['*'] }).map((navModule) => navModule.id),
    MODULES.map((navModule) => navModule.id),
  );
});

test('picking a module opens its first accessible tab; picking the current module stays put', () => {
  const gateUser = { permissionCodes: ['container.read', 'gate_in.create'] };
  assert.equal(moduleTarget('gate', 'dashboard', gateUser), 'gate-in');
  assert.equal(moduleTarget('yard', 'dashboard', gateUser), 'containers');
  assert.equal(moduleTarget('gate', 'trouble-gate', gateUser), null);
  assert.equal(moduleTarget('finance', 'dashboard', gateUser), null);
  assert.equal(moduleTarget('overview', 'containers', { permissionCodes: ['*'] }), 'dashboard');
});
```

- [ ] **Step 2: Chạy test để thấy đỏ**

Run:
```
pnpm --filter @icd/web exec tsx --test src/navigation-modules.test.ts
```
Expected: FAIL. Thông báo lỗi `ERR_MODULE_NOT_FOUND` (hoặc `Cannot find module`) chỉ tới `navigation-modules`, kèm `ℹ fail 1`.

- [ ] **Step 3: Viết code**

Tạo `apps/web/src/navigation-modules.ts`:

```ts
import { canAccessWebTab } from './services/permissions';

export type NavTabId =
  | 'dashboard'
  | 'work-queue'
  | 'manifests'
  | 'containers'
  | 'movement-orders'
  | 'truck-visits'
  | 'gate-in'
  | 'eir'
  | 'trouble-gate'
  | 'gate-scheduling'
  | 'yard'
  | 'repair'
  | 'billing'
  | 'release-orders'
  | 'depot-orders'
  | 'gate-pass'
  | 'edi'
  | 'handovers'
  | 'partner-clients'
  | 'partner-api-logs'
  | 'customer-portal'
  | 'master-data'
  | 'users-roles'
  | 'settings'
  | 'reports'
  | 'admin'
  | 'activity';

export type ModuleId = 'overview' | 'orders' | 'gate' | 'yard' | 'mnr' | 'finance' | 'edi-partners' | 'admin';

export interface NavModule {
  id: ModuleId;
  label: string;
  tabs: readonly NavTabId[];
}

export type NavUser = { permissionCodes?: string[]; role?: string };

/** Spec §13.1 — module order is the order of the module bar, tab order is the order of the tab strip. */
export const MODULES: readonly NavModule[] = [
  { id: 'overview', label: 'Tổng quan', tabs: ['dashboard', 'work-queue', 'reports'] },
  { id: 'orders', label: 'Lệnh', tabs: ['manifests', 'release-orders', 'depot-orders', 'movement-orders'] },
  {
    id: 'gate',
    label: 'Cổng',
    tabs: ['gate-scheduling', 'truck-visits', 'gate-in', 'eir', 'trouble-gate', 'gate-pass'],
  },
  { id: 'yard', label: 'Bãi', tabs: ['yard', 'containers'] },
  { id: 'mnr', label: 'M&R', tabs: ['repair'] },
  { id: 'finance', label: 'Tài chính', tabs: ['billing'] },
  {
    id: 'edi-partners',
    label: 'EDI & Đối tác',
    tabs: ['edi', 'handovers', 'partner-clients', 'partner-api-logs', 'customer-portal'],
  },
  { id: 'admin', label: 'Quản trị', tabs: ['master-data', 'users-roles', 'settings', 'activity', 'admin'] },
];

/** Alias tabs: routable (`/app/admin` renders ReportsView) but never shown in the tab strip. */
export const HIDDEN_TABS: ReadonlySet<NavTabId> = new Set<NavTabId>(['admin']);

export const TAB_LABELS: Record<NavTabId, string> = {
  dashboard: 'Tổng quan vận hành',
  'work-queue': 'Danh sách công việc',
  manifests: 'Manifest',
  containers: 'Container',
  'movement-orders': 'Lệnh di chuyển',
  'truck-visits': 'Chuyến xe ra/vào',
  'gate-in': 'Nhập cổng',
  eir: 'Biên bản EIR',
  'trouble-gate': 'Cổng sự cố',
  'gate-scheduling': 'Lịch hẹn cổng',
  yard: 'Bãi container',
  repair: 'Sửa chữa container',
  billing: 'Dịch vụ & Thanh toán',
  'release-orders': 'Lệnh xuất hàng',
  'depot-orders': 'Lệnh kho depot',
  'gate-pass': 'Xuất cổng',
  edi: 'EDI / CODECO',
  handovers: 'Bàn giao vận chuyển',
  'partner-clients': 'Đối tác tích hợp API',
  'partner-api-logs': 'Nhật ký API đối tác',
  'customer-portal': 'Cổng khách hàng',
  'master-data': 'Danh mục dùng chung',
  'users-roles': 'Người dùng & Phân quyền',
  settings: 'Cấu hình vận hành',
  reports: 'Báo cáo',
  admin: 'Báo cáo',
  activity: 'Nhật ký kiểm toán',
};

/** Every routable tab, derived from MODULES so the two lists can never drift. */
export const ALL_TABS: readonly NavTabId[] = MODULES.flatMap((navModule) => navModule.tabs);

const MODULE_BY_TAB = new Map<NavTabId, NavModule>(
  MODULES.flatMap((navModule) => navModule.tabs.map((tab) => [tab, navModule] as const)),
);

export function moduleOf(tab: NavTabId): NavModule {
  return MODULE_BY_TAB.get(tab) ?? MODULES[0];
}

export function visibleTabs(navModule: NavModule, user: NavUser): NavTabId[] {
  return navModule.tabs.filter((tab) => !HIDDEN_TABS.has(tab) && canAccessWebTab(user, tab));
}

export function visibleModules(user: NavUser): NavModule[] {
  return MODULES.filter((navModule) => visibleTabs(navModule, user).length > 0);
}

/** Tab to open when the user picks a module; `null` means stay on the current screen. */
export function moduleTarget(moduleId: ModuleId, activeTab: NavTabId, user: NavUser): NavTabId | null {
  if (moduleOf(activeTab).id === moduleId) return null;
  const navModule = MODULES.find((candidate) => candidate.id === moduleId);
  return navModule ? (visibleTabs(navModule, user)[0] ?? null) : null;
}
```

- [ ] **Step 4: Chạy test để thấy xanh**

Run:
```
pnpm --filter @icd/web exec tsx --test src/navigation-modules.test.ts src/navigation.test.ts
```
Expected: `ℹ tests 11`, `ℹ pass 11`, `ℹ fail 0` (6 test mới và 5 test cũ của `navigation.test.ts`).

- [ ] **Step 5: Checkpoint 1**
  - Run `pnpm --filter @icd/web typecheck`. Expected: chỉ in `> tsc --noEmit`, exit 0.
  - File đã đổi: `apps/web/src/navigation-modules.ts` (mới), `apps/web/src/navigation-modules.test.ts` (mới).
  - Không `git add`/`git commit` (X-1).

---

## Task 2: Chuyển `NavTabId` sang `navigation-modules.ts`

Đây là refactor thuần, không có test mới. `navigation.test.ts` và typecheck là lưới an toàn.

**Files:**
- Modify: `apps/web/src/navigation.ts`, `apps/web/src/App.tsx`, `apps/web/src/components/Sidebar.tsx` (tạm thời, sẽ xoá ở Task 9), và 12 view.

- [ ] **Step 1: Liệt kê importer hiện có**

Run:
```
grep -rn "NavTabId.*Sidebar\|from './components/Sidebar'\|from './Sidebar'" apps/web/src
```
Expected: đúng 14 dòng như sau:
- `App.tsx:14`, `navigation.ts:1`
- `BillingView.tsx:8`, `ContainersView.tsx:19`, `DashboardView.tsx:9`, `EirView.tsx:20`, `GateInView.tsx:3`, `GatePassView.tsx:9`, `HandoversView.tsx:17`, `MovementOrdersView.tsx:6`, `ReportsView.tsx:18`, `TruckVisitsView.tsx:7`, `WorkQueueView.tsx:15`, `YardView.tsx:6`

Nếu main có thêm importer mới (ví dụ do plan khác thêm), áp dụng cùng phép thay ở Step 4 cho file đó.

- [ ] **Step 2: `navigation.ts` dùng `ALL_TABS`**

Trong `apps/web/src/navigation.ts`:

1. Dòng 1. Thay
   ```ts
   import type { NavTabId } from './components/Sidebar';
   ```
   bằng
   ```ts
   import { ALL_TABS, type NavTabId } from './navigation-modules';
   ```
2. Xoá nguyên khối `const tabs: NavTabId[] = [` … `];` (khoảng dòng 19–47, 27 phần tử từ `'dashboard'` đến `'activity'`).
3. Trong `parseDestination`, thay
   ```ts
   const tab = tabs.find(value => value === candidate) ?? 'dashboard';
   ```
   bằng
   ```ts
   const tab = ALL_TABS.find(value => value === candidate) ?? 'dashboard';
   ```
4. Trong `isKnownAppPath`, thay
   ```ts
   return empty === '' && prefix === 'app' && rest.length === 0 && tabs.some(t => t === segment);
   ```
   bằng
   ```ts
   return empty === '' && prefix === 'app' && rest.length === 0 && ALL_TABS.some(t => t === segment);
   ```

Kiểm tra lại bằng `grep -n "\btabs\b" apps/web/src/navigation.ts`. Expected: không còn dòng nào.

- [ ] **Step 3: `App.tsx` và `Sidebar.tsx`**

Trong `apps/web/src/App.tsx`, thay
```ts
import { Sidebar, NavTabId } from './components/Sidebar';
```
bằng
```ts
import { Sidebar } from './components/Sidebar';
import type { NavTabId } from './navigation-modules';
```

Trong `apps/web/src/components/Sidebar.tsx`, thay nguyên khối `export type NavTabId =` … `| 'activity';` (union 27 dòng ngay sau import lucide) bằng
```ts
import type { NavTabId } from '../navigation-modules';
```
Sidebar vẫn dùng `NavTabId` nội bộ cho tới khi bị xoá ở Task 9.

- [ ] **Step 4: 12 view**

Trong mỗi file dưới đây, thay **đúng một dòng import** bằng
```ts
import type { NavTabId } from '../navigation-modules';
```

| File (`apps/web/src/components/`) | Dòng hiện tại |
|---|---|
| `BillingView.tsx` (~8) | `import { NavTabId } from './Sidebar';` |
| `ContainersView.tsx` (~19) | `import { NavTabId } from './Sidebar';` |
| `DashboardView.tsx` (~9) | `import { NavTabId } from './Sidebar';` |
| `EirView.tsx` (~20) | `import type { NavTabId } from './Sidebar';` |
| `GateInView.tsx` (~3) | `import { NavTabId } from './Sidebar';` |
| `GatePassView.tsx` (~9) | `import { NavTabId } from './Sidebar';` |
| `HandoversView.tsx` (~17) | `import { NavTabId } from './Sidebar';` |
| `MovementOrdersView.tsx` (~6) | `import { NavTabId } from './Sidebar';` |
| `ReportsView.tsx` (~18) | `import type { NavTabId } from './Sidebar';` |
| `TruckVisitsView.tsx` (~7) | `import { NavTabId } from './Sidebar';` |
| `WorkQueueView.tsx` (~15) | `import { NavTabId } from './Sidebar';` |
| `YardView.tsx` (~6) | `import type { NavTabId } from './Sidebar';` |

Các chỗ dùng như `'movement-orders' as NavTabId` (ContainersView ~850) và `tab: 'containers' as NavTabId` (DashboardView ~91–94) giữ nguyên.

- [ ] **Step 5: Xác nhận không còn importer cũ**

Run:
```
grep -rn "from './Sidebar'\|from './components/Sidebar'" apps/web/src
```
Expected: chỉ còn **một** dòng là `apps/web/src/App.tsx: import { Sidebar } from './components/Sidebar';`.

- [ ] **Step 6: Checkpoint 2**
  - Run `pnpm --filter @icd/web exec tsx --test src/navigation.test.ts src/navigation-modules.test.ts`. Expected: `ℹ pass 11`, `ℹ fail 0`.
  - Run `pnpm --filter @icd/web typecheck`. Expected: sạch, exit 0.
  - File đã đổi: `navigation.ts`, `App.tsx`, `components/Sidebar.tsx` và 12 view ở Step 4.

---

## Task 3: `navigation-badges.ts` — badge tab và badge module

**Files:**
- Create: `apps/web/src/navigation-badges.test.ts`
- Create: `apps/web/src/navigation-badges.ts`

- [ ] **Step 1: Viết test**

Tạo `apps/web/src/navigation-badges.test.ts`:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeNavBadges, moduleBadgeCount } from './navigation-badges';
import { MODULES, type ModuleId } from './navigation-modules';

const input = {
  workQueue: [{}, {}, {}],
  handovers: [{ status: 'PARTNER_CONFIRMED' }, { status: 'PARTNER_CONFIRMED' }, { status: 'DRAFT' }],
  holds: [
    { status: 'ACTIVE', containerVisitId: 'v1' },
    { status: 'ACTIVE', containerVisitId: 'v2' },
    { status: 'RELEASED', containerVisitId: 'v3' },
  ],
  containerVisits: [
    { id: 'v1', state: 'IN_YARD' },
    { id: 'v2', state: 'GATED_OUT' },
    { id: 'v3', state: 'IN_YARD' },
  ],
};

const moduleById = (id: ModuleId) => {
  const navModule = MODULES.find((candidate) => candidate.id === id);
  assert.ok(navModule, id);
  return navModule;
};

test('tab badges keep the Sidebar texts and colours', () => {
  assert.deepEqual(computeNavBadges(input), {
    'work-queue': { count: 3, text: '3', className: 'bg-rose-700 text-white' },
    containers: { count: 1, text: '1 HOLD', className: 'bg-amber-600 text-white' },
    handovers: { count: 2, text: '2 chờ duyệt', className: 'bg-amber-500 text-white' },
  });
});

test('no badge when nothing is pending', () => {
  assert.deepEqual(computeNavBadges({ workQueue: [], handovers: [], holds: [], containerVisits: [] }), {});
});

test('a module badge adds up the badges of the tabs the user can see', () => {
  const badges = computeNavBadges(input);
  const everything = { permissionCodes: ['*'] };
  assert.equal(moduleBadgeCount(moduleById('overview'), badges, everything), 3);
  assert.equal(moduleBadgeCount(moduleById('yard'), badges, everything), 1);
  assert.equal(moduleBadgeCount(moduleById('edi-partners'), badges, everything), 2);
  assert.equal(moduleBadgeCount(moduleById('finance'), badges, everything), 0);
  assert.equal(moduleBadgeCount(moduleById('overview'), badges, { permissionCodes: [] }), 0);
});
```

- [ ] **Step 2: Chạy test để thấy đỏ**

Run:
```
pnpm --filter @icd/web exec tsx --test src/navigation-badges.test.ts
```
Expected: FAIL do `ERR_MODULE_NOT_FOUND` (hoặc `Cannot find module`) ở `navigation-badges`, `ℹ fail 1`.

- [ ] **Step 3: Viết code**

Tạo `apps/web/src/navigation-badges.ts`:

```ts
import { visibleTabs, type NavModule, type NavTabId, type NavUser } from './navigation-modules';

export interface NavBadge {
  count: number;
  text: string;
  className: string;
}

export type NavBadges = Partial<Record<NavTabId, NavBadge>>;

export interface NavBadgeInput {
  workQueue: readonly unknown[];
  handovers: readonly { status: string }[];
  holds: readonly { status: string; containerVisitId: string }[];
  containerVisits: readonly { id: string; state: string }[];
}

export function computeNavBadges({ workQueue, handovers, holds, containerVisits }: NavBadgeInput): NavBadges {
  const badges: NavBadges = {};
  if (workQueue.length > 0) {
    badges['work-queue'] = {
      count: workQueue.length,
      text: String(workQueue.length),
      className: 'bg-rose-700 text-white',
    };
  }
  // HOLD badge: containers in yard with at least one active operational hold.
  const holdVisitIds = new Set(holds.filter((hold) => hold.status === 'ACTIVE').map((hold) => hold.containerVisitId));
  const holdCount = containerVisits.filter((visit) => visit.state === 'IN_YARD' && holdVisitIds.has(visit.id)).length;
  if (holdCount > 0) {
    badges.containers = { count: holdCount, text: `${holdCount} HOLD`, className: 'bg-amber-600 text-white' };
  }
  const pendingReview = handovers.filter((handover) => handover.status === 'PARTNER_CONFIRMED').length;
  if (pendingReview > 0) {
    badges.handovers = {
      count: pendingReview,
      text: `${pendingReview} chờ duyệt`,
      className: 'bg-amber-500 text-white',
    };
  }
  return badges;
}

export function moduleBadgeCount(navModule: NavModule, badges: NavBadges, user: NavUser): number {
  return visibleTabs(navModule, user).reduce((sum, tab) => sum + (badges[tab]?.count ?? 0), 0);
}
```

- [ ] **Step 4: Chạy test để thấy xanh**

Run:
```
pnpm --filter @icd/web exec tsx --test src/navigation-badges.test.ts
```
Expected: `ℹ tests 3`, `ℹ pass 3`, `ℹ fail 0`.

- [ ] **Step 5: Checkpoint 3**
  - Run `pnpm --filter @icd/web typecheck`. Expected: sạch.
  - File đã đổi: `apps/web/src/navigation-badges.ts` (mới), `apps/web/src/navigation-badges.test.ts` (mới).

---

## Task 4: `ModuleTabs` — dải tab con (kèm icon map và hook badge)

**Files:**
- Create: `apps/web/src/components/ModuleTabs.render.test.tsx`
- Create: `apps/web/src/components/navigation-icons.ts`
- Create: `apps/web/src/components/useNavBadges.ts`
- Create: `apps/web/src/components/ModuleTabs.tsx`

- [ ] **Step 1: Viết test render**

Tạo `apps/web/src/components/ModuleTabs.render.test.tsx`:

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { NavTabId } from '../navigation-modules';
import { ModuleTabs } from './ModuleTabs';

const contextFor = (permissionCodes: string[]) =>
  ({
    currentUser: { id: 'u1', name: 'Điều độ viên', email: 'ops@example.test', role: 'OPERATOR', permissionCodes },
    workQueue: [{ id: 't1' }, { id: 't2' }],
    handovers: [],
    holds: [{ id: 'h1', status: 'ACTIVE', containerVisitId: 'v1' }],
    containerVisits: [{ id: 'v1', state: 'IN_YARD' }],
  }) as unknown as AppContextType;

const render = (permissionCodes: string[], activeTab: NavTabId) =>
  renderToStaticMarkup(
    <AppContext.Provider value={contextFor(permissionCodes)}>
      <ModuleTabs activeTab={activeTab} onNavigate={() => {}} />
    </AppContext.Provider>,
  );

const tabsIn = (html: string) => [...html.matchAll(/data-tab="([^"]+)"/g)].map((match) => match[1]);
const buttonFor = (html: string, marker: string) =>
  html.split('<button').find((chunk) => chunk.includes(marker)) ?? '';

test('shows the active module tabs in order, with labels and the current tab marked', () => {
  const html = render(['*'], 'gate-in');
  assert.deepEqual(tabsIn(html), ['gate-scheduling', 'truck-visits', 'gate-in', 'eir', 'trouble-gate', 'gate-pass']);
  assert.match(html, /data-tab="gate-in" aria-current="page"/);
  assert.equal((html.match(/aria-current=/g) ?? []).length, 1);
  for (const label of ['Lịch hẹn cổng', 'Chuyến xe ra/vào', 'Nhập cổng', 'Biên bản EIR', 'Cổng sự cố', 'Xuất cổng']) {
    assert.ok(html.includes(`<span>${label}</span>`), label);
  }
});

test('hides tabs the user cannot open and keeps the HOLD badge', () => {
  const html = render(['container.read'], 'containers');
  assert.deepEqual(tabsIn(html), ['containers']);
  assert.match(buttonFor(html, 'data-tab="containers"'), /bg-amber-600 text-white[^>]*>1 HOLD<\/span>/);
});

test('keeps the work queue count badge on its own tab', () => {
  const html = render(['*'], 'dashboard');
  assert.deepEqual(tabsIn(html), ['dashboard', 'work-queue', 'reports']);
  assert.match(buttonFor(html, 'data-tab="work-queue"'), /bg-rose-700 text-white[^>]*>2<\/span>/);
  assert.doesNotMatch(buttonFor(html, 'data-tab="dashboard"'), /rounded-full/);
});

test('the admin alias opens Quản trị without highlighting any tab', () => {
  const html = render(['*'], 'admin');
  assert.deepEqual(tabsIn(html), ['master-data', 'users-roles', 'settings', 'activity']);
  assert.doesNotMatch(html, /aria-current=/);
});
```

- [ ] **Step 2: Chạy test để thấy đỏ**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/ModuleTabs.render.test.tsx
```
Expected: FAIL do `ERR_MODULE_NOT_FOUND` (hoặc `Cannot find module`) ở `ModuleTabs`, `ℹ fail 1`.

- [ ] **Step 3: Icon map**

Tạo `apps/web/src/components/navigation-icons.ts`. Icon của tab giữ y nguyên như trong Sidebar. Icon module là mới:

```ts
import {
  AlertTriangle,
  Boxes,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Database,
  DoorOpen,
  FileCode,
  FileText,
  Globe,
  History,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogIn,
  Network,
  PackageCheck,
  QrCode,
  Radio,
  Receipt,
  Route,
  Settings,
  ShieldCheck,
  Truck,
  TruckIcon,
  Users,
  Wallet,
  Warehouse,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { ModuleId, NavTabId } from '../navigation-modules';

export const TAB_ICONS: Record<NavTabId, LucideIcon> = {
  dashboard: LayoutDashboard,
  'work-queue': ListTodo,
  manifests: FileText,
  containers: Boxes,
  'movement-orders': Route,
  'truck-visits': Truck,
  'gate-in': LogIn,
  eir: ClipboardCheck,
  'trouble-gate': AlertTriangle,
  'gate-scheduling': CalendarClock,
  yard: Warehouse,
  repair: Wrench,
  billing: Receipt,
  'release-orders': PackageCheck,
  'depot-orders': Building2,
  'gate-pass': QrCode,
  edi: Radio,
  handovers: TruckIcon,
  'partner-clients': KeyRound,
  'partner-api-logs': FileCode,
  'customer-portal': Globe,
  'master-data': Database,
  'users-roles': Users,
  settings: Settings,
  reports: FileText,
  admin: FileText,
  activity: History,
};

export const MODULE_ICONS: Record<ModuleId, LucideIcon> = {
  overview: LayoutDashboard,
  orders: ClipboardList,
  gate: DoorOpen,
  yard: Warehouse,
  mnr: Wrench,
  finance: Wallet,
  'edi-partners': Network,
  admin: ShieldCheck,
};
```

- [ ] **Step 4: Hook badge**

Tạo `apps/web/src/components/useNavBadges.ts`:

```ts
import { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { computeNavBadges, type NavBadges } from '../navigation-badges';

export function useNavBadges(): NavBadges {
  const { workQueue, handovers, holds, containerVisits } = useApp();
  return useMemo(
    () => computeNavBadges({ workQueue, handovers, holds, containerVisits }),
    [workQueue, handovers, holds, containerVisits],
  );
}
```

- [ ] **Step 5: Component**

Tạo `apps/web/src/components/ModuleTabs.tsx`:

```tsx
import React from 'react';
import { useApp } from '../context/AppContext';
import { moduleOf, TAB_LABELS, visibleTabs, type NavTabId } from '../navigation-modules';
import { TAB_ICONS } from './navigation-icons';
import { useNavBadges } from './useNavBadges';

interface ModuleTabsProps {
  activeTab: NavTabId;
  onNavigate: (tab: NavTabId) => void;
}

export const ModuleTabs: React.FC<ModuleTabsProps> = ({ activeTab, onNavigate }) => {
  const { currentUser } = useApp();
  const badges = useNavBadges();
  const activeModule = moduleOf(activeTab);
  const tabs = visibleTabs(activeModule, currentUser);
  if (tabs.length === 0) return null;

  return (
    <nav
      aria-label={`Chức năng ${activeModule.label}`}
      className="flex h-11 shrink-0 items-stretch gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 text-xs sm:px-6"
    >
      {tabs.map((tab) => {
        const Icon = TAB_ICONS[tab];
        const isActive = tab === activeTab;
        const badge = badges[tab];
        return (
          <button
            key={tab}
            type="button"
            data-tab={tab}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onNavigate(tab)}
            className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 font-medium whitespace-nowrap transition-colors ${
              isActive
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
            <span>{TAB_LABELS[tab]}</span>
            {badge && (
              <span className={`rounded-full px-2 py-0.5 text-caption font-bold ${badge.className}`}>{badge.text}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
};
```

- [ ] **Step 6: Chạy test để thấy xanh**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/ModuleTabs.render.test.tsx
```
Expected: `ℹ tests 4`, `ℹ pass 4`, `ℹ fail 0`.

- [ ] **Step 7: Checkpoint 4**
  - Run `pnpm --filter @icd/web typecheck`. Expected: sạch. `Record<NavTabId, LucideIcon>` buộc phải có đủ 27 icon.
  - File mới: `components/navigation-icons.ts`, `components/useNavBadges.ts`, `components/ModuleTabs.tsx`, `components/ModuleTabs.render.test.tsx`.

---

## Task 5: `ModuleBar` — thanh module ngang

**Files:**
- Create: `apps/web/src/components/ModuleBar.render.test.tsx`
- Create: `apps/web/src/components/ModuleBar.tsx`

- [ ] **Step 1: Viết test render**

Tạo `apps/web/src/components/ModuleBar.render.test.tsx`:

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { NavTabId } from '../navigation-modules';
import { ModuleBar } from './ModuleBar';

const contextFor = (permissionCodes: string[]) =>
  ({
    currentUser: { id: 'u1', name: 'Điều độ viên', email: 'ops@example.test', role: 'OPERATOR', permissionCodes },
    workQueue: [{ id: 't1' }, { id: 't2' }],
    handovers: [],
    holds: [{ id: 'h1', status: 'ACTIVE', containerVisitId: 'v1' }],
    containerVisits: [{ id: 'v1', state: 'IN_YARD' }],
  }) as unknown as AppContextType;

const render = (permissionCodes: string[], activeTab: NavTabId, variant?: 'bar' | 'drawer') =>
  renderToStaticMarkup(
    <AppContext.Provider value={contextFor(permissionCodes)}>
      <ModuleBar activeTab={activeTab} onNavigate={() => {}} variant={variant} />
    </AppContext.Provider>,
  );

const modulesIn = (html: string) => [...html.matchAll(/data-module="([^"]+)"/g)].map((match) => match[1]);
const buttonFor = (html: string, marker: string) =>
  html.split('<button').find((chunk) => chunk.includes(marker)) ?? '';

test('lists the 8 modules of spec §13.1 for a full-access user', () => {
  const html = render(['*'], 'dashboard');
  assert.deepEqual(modulesIn(html), ['overview', 'orders', 'gate', 'yard', 'mnr', 'finance', 'edi-partners', 'admin']);
  for (const label of ['Tổng quan', 'Lệnh', 'Cổng', 'Bãi', 'M&amp;R', 'Tài chính', 'EDI &amp; Đối tác', 'Quản trị']) {
    assert.ok(html.includes(`<span>${label}</span>`), label);
  }
});

test('hides modules without an accessible tab and marks the module of the active tab', () => {
  const html = render(['container.read', 'gate_in.create'], 'trouble-gate');
  assert.deepEqual(modulesIn(html), ['overview', 'gate', 'yard']);
  assert.match(html, /data-module="gate" aria-current="true"/);
  assert.equal((html.match(/aria-current=/g) ?? []).length, 1);
});

test('module badges add up the badges of their visible tabs', () => {
  const html = render(['*'], 'dashboard');
  assert.match(buttonFor(html, 'data-module="overview"'), />2<\/span>/);
  assert.match(buttonFor(html, 'data-module="overview"'), /2 mục cần chú ý/);
  assert.match(buttonFor(html, 'data-module="yard"'), />1<\/span>/);
  assert.doesNotMatch(buttonFor(html, 'data-module="edi-partners"'), /rounded-full/);
});

test('the bar variant is desktop-only while the drawer variant is always laid out', () => {
  assert.match(render(['*'], 'dashboard'), /^<nav aria-label="Module nghiệp vụ" class="hidden [^"]*lg:flex/);
  const drawer = render(['*'], 'dashboard', 'drawer');
  assert.match(drawer, /^<nav aria-label="Module nghiệp vụ" class="flex flex-col/);
  assert.match(buttonFor(drawer, 'data-module="overview"'), /w-full/);
});
```

- [ ] **Step 2: Chạy test để thấy đỏ**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/ModuleBar.render.test.tsx
```
Expected: FAIL do `ERR_MODULE_NOT_FOUND` (hoặc `Cannot find module`) ở `ModuleBar`, `ℹ fail 1`.

- [ ] **Step 3: Component**

Tạo `apps/web/src/components/ModuleBar.tsx`:

```tsx
import React from 'react';
import { useApp } from '../context/AppContext';
import { moduleBadgeCount } from '../navigation-badges';
import { moduleOf, moduleTarget, visibleModules, type ModuleId, type NavTabId } from '../navigation-modules';
import { MODULE_ICONS } from './navigation-icons';
import { useNavBadges } from './useNavBadges';

interface ModuleBarProps {
  activeTab: NavTabId;
  onNavigate: (tab: NavTabId) => void;
  /** `bar`: horizontal strip under the Header, ≥ lg only. `drawer`: vertical list inside ModuleDrawer. */
  variant?: 'bar' | 'drawer';
  /** Called after every module click, including a click on the current module (the drawer closes itself). */
  onAfterSelect?: () => void;
}

export const ModuleBar: React.FC<ModuleBarProps> = ({ activeTab, onNavigate, variant = 'bar', onAfterSelect }) => {
  const { currentUser } = useApp();
  const badges = useNavBadges();
  const activeModuleId = moduleOf(activeTab).id;
  const isDrawer = variant === 'drawer';

  const handleSelect = (moduleId: ModuleId) => {
    const target = moduleTarget(moduleId, activeTab, currentUser);
    if (target) onNavigate(target);
    onAfterSelect?.();
  };

  return (
    <nav
      aria-label="Module nghiệp vụ"
      className={
        isDrawer
          ? 'flex flex-col gap-1 p-3 text-sm'
          : 'hidden h-11 shrink-0 items-center gap-1 overflow-x-auto bg-slate-900 px-3 text-xs sm:px-6 lg:flex'
      }
    >
      {visibleModules(currentUser).map((navModule) => {
        const Icon = MODULE_ICONS[navModule.id];
        const isActive = navModule.id === activeModuleId;
        const count = moduleBadgeCount(navModule, badges, currentUser);
        return (
          <button
            key={navModule.id}
            type="button"
            data-module={navModule.id}
            aria-current={isActive ? 'true' : undefined}
            onClick={() => handleSelect(navModule.id)}
            className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 font-medium whitespace-nowrap transition-colors ${
              isDrawer ? 'w-full' : ''
            } ${isActive ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
          >
            <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
            <span>{navModule.label}</span>
            {count > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="ml-auto rounded-full bg-rose-700 px-2 py-0.5 text-caption font-bold text-white"
                >
                  {count}
                </span>
                <span className="sr-only">{`, ${count} mục cần chú ý`}</span>
              </>
            )}
          </button>
        );
      })}
    </nav>
  );
};
```

- [ ] **Step 4: Chạy test để thấy xanh**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/ModuleBar.render.test.tsx
```
Expected: `ℹ tests 4`, `ℹ pass 4`, `ℹ fail 0`.

- [ ] **Step 5: Checkpoint 5**
  - Run `pnpm --filter @icd/web typecheck`. Expected: sạch.
  - File mới: `components/ModuleBar.tsx`, `components/ModuleBar.render.test.tsx`.

---

## Task 6: `ModuleDrawer` — menu module dưới `lg`

**Files:**
- Create: `apps/web/src/components/ModuleDrawer.render.test.tsx`
- Create: `apps/web/src/components/ModuleDrawer.tsx`

- [ ] **Step 1: Viết test render**

Tạo `apps/web/src/components/ModuleDrawer.render.test.tsx`:

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { ModuleDrawer } from './ModuleDrawer';

const data = {
  currentUser: { id: 'u1', name: 'Điều độ viên', email: 'ops@example.test', role: 'OPERATOR', permissionCodes: ['*'] },
  workQueue: [],
  handovers: [],
  holds: [],
  containerVisits: [],
} as unknown as AppContextType;

const render = (open: boolean) =>
  renderToStaticMarkup(
    <AppContext.Provider value={data}>
      <ModuleDrawer open={open} onClose={() => {}} activeTab="dashboard" onNavigate={() => {}} />
    </AppContext.Provider>,
  );

test('a closed drawer renders nothing', () => {
  assert.equal(render(false), '');
});

test('an open drawer shows a backdrop, the modules and the user card, below lg only', () => {
  const html = render(true);
  assert.match(html, /^<div class="lg:hidden">/);
  assert.match(html, /<button type="button" aria-label="Đóng menu điều hướng"/);
  assert.match(html, /id="module-drawer"/);
  assert.match(html, /<nav aria-label="Module nghiệp vụ" class="flex flex-col/);
  for (const text of ['Điều độ viên', 'ops@example.test', 'OPERATOR']) assert.ok(html.includes(text), text);
});
```

- [ ] **Step 2: Chạy test để thấy đỏ**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/ModuleDrawer.render.test.tsx
```
Expected: FAIL do `ERR_MODULE_NOT_FOUND` (hoặc `Cannot find module`) ở `ModuleDrawer`, `ℹ fail 1`.

- [ ] **Step 3: Component**

Tạo `apps/web/src/components/ModuleDrawer.tsx`:

```tsx
import React, { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import type { NavTabId } from '../navigation-modules';
import { ModuleBar } from './ModuleBar';

export const MODULE_DRAWER_ID = 'module-drawer';

interface ModuleDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: NavTabId;
  onNavigate: (tab: NavTabId) => void;
}

export const ModuleDrawer: React.FC<ModuleDrawerProps> = ({ open, onClose, activeTab, onNavigate }) => {
  const { currentUser } = useApp();
  const panel = useRef<HTMLDivElement>(null);

  // Focus only when the drawer opens, not on every parent re-render (data polling).
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('button[data-module]')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
      document.querySelector<HTMLElement>(`[aria-controls="${MODULE_DRAWER_ID}"]`)?.focus();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label="Đóng menu điều hướng"
        className="fixed inset-0 top-14 z-30 bg-slate-950/50"
        onClick={onClose}
      />
      <div
        ref={panel}
        id={MODULE_DRAWER_ID}
        className="fixed bottom-0 left-0 top-14 z-40 flex w-64 max-w-[85vw] flex-col border-r border-slate-800 bg-slate-900 text-slate-300"
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ModuleBar variant="drawer" activeTab={activeTab} onNavigate={onNavigate} onAfterSelect={onClose} />
        </div>
        <div className="space-y-1 border-t border-slate-800 bg-slate-950/60 p-3 text-caption text-slate-400">
          <div className="truncate font-semibold text-slate-200">{currentUser.name}</div>
          <div className="truncate">{currentUser.email}</div>
          <div className="text-blue-300">{currentUser.role}</div>
        </div>
      </div>
    </div>
  );
};
```

- [ ] **Step 4: Chạy test để thấy xanh**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/ModuleDrawer.render.test.tsx
```
Expected: `ℹ tests 2`, `ℹ pass 2`, `ℹ fail 0`.

- [ ] **Step 5: Checkpoint 6**
  - Run `pnpm --filter @icd/web typecheck`. Expected: sạch.
  - File mới: `components/ModuleDrawer.tsx`, `components/ModuleDrawer.render.test.tsx`.

---

## Task 7: Header — nút menu chỉ hiện dưới `lg`

**Files:**
- Create: `apps/web/src/components/Header.render.test.tsx`
- Modify: `apps/web/src/components/Header.tsx`

- [ ] **Step 1: Viết test render**

Tạo `apps/web/src/components/Header.render.test.tsx`:

```tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { Header } from './Header';

const data = {
  currentUser: { id: 'u1', name: 'Điều độ viên', email: 'ops@example.test', role: 'OPERATOR', permissionCodes: ['*'] },
  containerVisits: [],
  holds: [],
  visitSafetyStatus: {},
  resourceStatus: {},
  notifications: [],
  markNotificationRead: async () => ({ success: true }),
  markAllNotificationsRead: async () => ({ success: true }),
  logout: async () => {},
  isLoading: false,
  apiReady: true,
  refreshData: async () => {},
} as unknown as AppContextType;

const render = (isMenuOpen: boolean) =>
  renderToStaticMarkup(
    <AppContext.Provider value={data}>
      <Header currentTab="dashboard:" onMenuClick={() => {}} isMenuOpen={isMenuOpen} />
    </AppContext.Provider>,
  );

test('the menu button only shows below lg and reports the drawer state', () => {
  const closed = render(false);
  assert.match(
    closed,
    /aria-label="Mở menu điều hướng" aria-expanded="false" aria-controls="module-drawer" class="[^"]*lg:hidden"/,
  );
  assert.doesNotMatch(closed, /md:hidden/);
  assert.match(render(true), /aria-label="Mở menu điều hướng" aria-expanded="true"/);
  assert.match(closed, /title="ops@example.test"/);
});
```

- [ ] **Step 2: Chạy test để thấy đỏ**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/Header.render.test.tsx
```
Expected: FAIL với `AssertionError [ERR_ASSERTION]: The input did not match the regular expression /aria-label="Mở menu điều hướng" aria-expanded="false" …/`, `ℹ fail 1`. Nút hiện tại chưa có `aria-expanded` và vẫn là `md:hidden`.

- [ ] **Step 3: Sửa Header**

Trong `apps/web/src/components/Header.tsx`:

1. Thêm import sau dòng `import { canReadRoute } from '../services/read-permissions';`:
   ```ts
   import { MODULE_DRAWER_ID } from './ModuleDrawer';
   ```
2. Thay
   ```ts
   interface HeaderProps { currentTab: string; onMenuClick: () => void; }

   export const Header: React.FC<HeaderProps> = ({ currentTab, onMenuClick }) => {
   ```
   bằng
   ```ts
   interface HeaderProps { currentTab: string; onMenuClick: () => void; isMenuOpen?: boolean; }

   export const Header: React.FC<HeaderProps> = ({ currentTab, onMenuClick, isMenuOpen = false }) => {
   ```
3. Thay nút menu (khoảng dòng 64):
   ```tsx
   <button type="button" onClick={onMenuClick} aria-label="Mở menu điều hướng" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"><Menu className="h-5 w-5" /></button>
   ```
   bằng
   ```tsx
   <button type="button" onClick={onMenuClick} aria-label="Mở menu điều hướng" aria-expanded={isMenuOpen} aria-controls={MODULE_DRAWER_ID} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"><Menu aria-hidden="true" className="h-5 w-5" /></button>
   ```
4. Trong khối người dùng gần cuối file, thay
   ```tsx
   <div className="hidden lg:block text-right">
   ```
   bằng
   ```tsx
   <div className="hidden lg:block text-right" title={currentUser.email}>
   ```
   Sidebar từng hiện email; ở desktop nay xem được email qua tooltip, còn dưới `lg` email hiện trong drawer.

- [ ] **Step 4: Chạy test để thấy xanh**

Run:
```
pnpm --filter @icd/web exec tsx --test src/components/Header.render.test.tsx
```
Expected: `ℹ tests 1`, `ℹ pass 1`, `ℹ fail 0`.

- [ ] **Step 5: Checkpoint 7**
  - Run `pnpm --filter @icd/web typecheck`. Expected: sạch. `App.tsx` chưa truyền `isMenuOpen` vẫn hợp lệ vì prop này tuỳ chọn.
  - File đã đổi: `components/Header.tsx`. File mới: `components/Header.render.test.tsx`.

---

## Task 8: `App.tsx` — bỏ Sidebar, ghép ModuleBar, ModuleDrawer và ModuleTabs

**Files:**
- Modify: `apps/web/src/App.tsx`

- [ ] **Step 1: Import**

1. Thay dòng 1
   ```ts
   import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
   ```
   bằng
   ```ts
   import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
   ```
2. Thay (kết quả của Task 2)
   ```ts
   import { Sidebar } from './components/Sidebar';
   ```
   bằng
   ```ts
   import { ModuleBar } from './components/ModuleBar';
   import { ModuleDrawer } from './components/ModuleDrawer';
   import { ModuleTabs } from './components/ModuleTabs';
   ```
   Dòng `import type { NavTabId } from './navigation-modules';` giữ nguyên.

- [ ] **Step 2: State của drawer**

Trong `MainLayout`, thay
```ts
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
```
bằng
```ts
  const [isNavOpen, setIsNavOpen] = useState(false);
  // Stable identity: ModuleDrawer re-subscribes its Escape listener when onClose changes.
  const closeNav = useCallback(() => setIsNavOpen(false), []);
```

Ngay sau effect
```ts
  useEffect(() => {
    setVisited((old) => (old.includes(activeTab) ? old : [...old, activeTab]));
  }, [activeTab]);
```
thêm
```ts
  useEffect(() => {
    // Back/forward also lands on the new screen with the module drawer closed.
    setIsNavOpen(false);
  }, [location.key]);
```

Trong `handleNavigate`, thay `setIsSidebarOpen(false);` bằng `setIsNavOpen(false);`.

- [ ] **Step 3: Layout**

Thay khối
```tsx
      <Header
        currentTab={`${activeTab}:${location.search}`}
        onMenuClick={() => setIsSidebarOpen((open) => !open)}
      />
      <div className="flex min-h-0 flex-1">
        {isSidebarOpen && (
          <button
            type="button"
            aria-label="Đóng menu điều hướng"
            className="fixed inset-0 top-16 z-30 bg-slate-950/50 md:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
        <Sidebar activeTab={activeTab} setActiveTab={handleNavigate} isOpen={isSidebarOpen} />
        <main
```
bằng
```tsx
      <Header
        currentTab={`${activeTab}:${location.search}`}
        onMenuClick={() => setIsNavOpen((open) => !open)}
        isMenuOpen={isNavOpen}
      />
      <ModuleBar activeTab={activeTab} onNavigate={handleNavigate} />
      <ModuleDrawer open={isNavOpen} onClose={closeNav} activeTab={activeTab} onNavigate={handleNavigate} />
      <ModuleTabs activeTab={activeTab} onNavigate={handleNavigate} />
      <div className="flex min-h-0 flex-1">
        <main
```
Phần `<main …>` và mọi thứ bên trong giữ nguyên.

Ghi chú:
- `.app-shell` là flex column cao `100dvh`. `ModuleBar` và `ModuleTabs` có `shrink-0`, vùng `main` vẫn là `flex-1 overflow-y-auto` như cũ.
- Backdrop cũ dùng `top-16`, lệch so với Header `h-14`. Drawer mới dùng `top-14`.

- [ ] **Step 4: Xác nhận không còn tham chiếu cũ**

Run:
```
grep -n "Sidebar\|isSidebarOpen\|setIsSidebarOpen" apps/web/src/App.tsx
```
Expected: không có dòng nào (exit 1).

- [ ] **Step 5: Checkpoint 8**
  - Run `pnpm --filter @icd/web typecheck`. Expected: sạch.
  - Run:
    ```
    pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"
    ```
    Expected: `ℹ fail 0`.
  - File đã đổi: `apps/web/src/App.tsx`.

---

## Task 9: Xoá `Sidebar.tsx`

`apps/web/src/components/Sidebar.tsx` là file **đã được git theo dõi trên main**. Task này xoá file khỏi working tree. Theo X-1:
- Không dùng `git rm`.
- Không stage, không commit.
- `git status` sẽ hiện ` D apps/web/src/components/Sidebar.tsx`. Người dùng tự quyết định commit.

- [ ] **Step 1: Xác nhận file không còn được dùng**

Run:
```
grep -rn "Sidebar" apps/web/src --include=*.ts --include=*.tsx
```
Expected: chỉ còn các dòng **bên trong** `apps/web/src/components/Sidebar.tsx`. Không file nào khác import nó.

- [ ] **Step 2: Xoá file**

Run (Git Bash):
```
rm apps/web/src/components/Sidebar.tsx
```
PowerShell tương đương: `Remove-Item apps/web/src/components/Sidebar.tsx`.

- [ ] **Step 3: Xác nhận**

Run:
```
grep -rn "Sidebar" apps/web/src --include=*.ts --include=*.tsx
```
Expected: không có dòng nào (exit 1).

Run:
```
pnpm --filter @icd/web typecheck
```
Expected: sạch, exit 0.

Các file trong `audit/fixes/**` (bản chụp `App.tsx`/`Header.tsx` cũ) và `audit/*.md` có nhắc Sidebar. Đó là tài liệu lịch sử, **không sửa**.

- [ ] **Step 4: Checkpoint 9**
  - File đã xoá: `apps/web/src/components/Sidebar.tsx`. Không stage, không commit.

---

## Task 10: Kiểm tra toàn bộ và kiểm tra trên trình duyệt

- [ ] **Step 1: Toàn bộ test web**

Run:
```
pnpm --filter @icd/web exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"
```
Expected: `ℹ tests 127`, `ℹ pass 127`, `ℹ fail 0` (107 test cũ và 20 test mới):

| File test | Số test |
|---|---|
| `navigation-modules` | 6 |
| `navigation-badges` | 3 |
| `ModuleTabs` | 4 |
| `ModuleBar` | 4 |
| `ModuleDrawer` | 2 |
| `Header` | 1 |

Nếu main đã có thêm test từ plan khác thì tổng sẽ lớn hơn, nhưng `fail` phải bằng 0.

- [ ] **Step 2: Typecheck**

Run:
```
pnpm --filter @icd/web typecheck
```
Expected: sạch, exit 0.

- [ ] **Step 3: Chạy web để kiểm tra tay tại http://127.0.0.1:5173**

- Nếu API và web đang chạy sẵn thì dùng lại: Vite HMR tự nạp thay đổi.
- Nếu chưa chạy, mở hai tiến trình nền từ main checkout:
  ```
  pnpm dev:api
  ```
  ```
  pnpm --filter @icd/web dev --host 127.0.0.1
  ```
- Đăng nhập bằng hai tài khoản:
  - Tài khoản admin: email là biến `BOOTSTRAP_ADMIN_EMAIL` trong `.env` gốc.
  - Tài khoản `gate@icd.local`: mật khẩu ở `apps/api/prisma/seed/seed.ts`.
  - **Không** in mật khẩu ra chat hay log.

Danh sách kiểm (đánh dấu từng mục):

1. **Desktop (cửa sổ ≥ 1024px), admin:**
   - [ ] Dưới Header là thanh tối, có đủ 8 module theo thứ tự: Tổng quan, Lệnh, Cổng, Bãi, M&R, Tài chính, EDI & Đối tác, Quản trị.
   - [ ] Không còn sidebar dọc. Nút ☰ trong Header bị ẩn.
2. **Đổi module bằng click:**
   - [ ] Click **Cổng** → URL là `/app/gate-scheduling`, module Cổng nổi bật.
   - [ ] Dải tab hiện 6 tab có icon: Lịch hẹn cổng, Chuyến xe ra/vào, Nhập cổng, Biên bản EIR, Cổng sự cố, Xuất cổng.
   - [ ] Click **Nhập cổng** → URL là `/app/gate-in`, tab có gạch chân xanh.
   - [ ] Click lại **Cổng** → URL không đổi.
3. **Deep link giữ ngữ cảnh:**
   - [ ] Từ **Danh sách công việc**, mở một việc dẫn tới container hoặc bãi → URL `/app/containers?visitId=…` hoặc `/app/yard?...` giữ nguyên query.
   - [ ] Module **Bãi** và tab tương ứng sáng.
4. **Badge:**
   - [ ] Tab "Danh sách công việc" có số việc (nền đỏ), trùng với badge số trên module **Tổng quan**.
   - [ ] Nếu dữ liệu có hold: tab "Container" hiện `n HOLD` (nền cam) và module **Bãi** có số `n`.
   - [ ] Nếu có bàn giao `PARTNER_CONFIRMED`: tab "Bàn giao vận chuyển" hiện `n chờ duyệt`.
5. **Alias admin:**
   - [ ] Gõ `/app/admin` → module **Quản trị** sáng, không tab nào sáng, nội dung là Báo cáo.
6. **Màn hình hẹp:** đặt viewport 768×1024, sau đó 375×812.
   - [ ] Thanh module biến mất, nút ☰ hiện ra. Dải tab con vẫn hiện và cuộn ngang được.
   - [ ] Bấm ☰ → drawer trái hiện danh sách module, có thẻ tên, email và vai trò. Focus nằm ở module đầu tiên.
   - [ ] Bấm Esc → drawer đóng, focus về nút ☰.
   - [ ] Bấm ☰, chọn module khác → điều hướng và drawer đóng.
   - [ ] Bấm ☰ rồi click backdrop → drawer đóng.
   - [ ] Bấm ☰, chọn module hiện tại → drawer đóng, URL không đổi.
7. **Phân quyền**, đăng xuất rồi đăng nhập `gate@icd.local`:
   - [ ] Chỉ thấy những module có ít nhất một tab mà tài khoản được phép xem.
   - [ ] Không có module rỗng.
   - [ ] Click một module → mở tab đầu tiên được phép.
8. **Back/Forward** của trình duyệt:
   - [ ] Module và tab sáng theo URL.
   - [ ] Nếu drawer đang mở thì drawer đóng.
9. **Console trình duyệt:**
   - [ ] Không có error hay warning mới (ví dụ thiếu `key`, sai `aria-*`).

- [ ] **Step 4: Checkpoint cuối (plan 03)**
  - Ghi lại trong báo cáo:
    - Kết quả test (số `pass`/`fail`) và typecheck.
    - Kết quả 9 mục kiểm tay.
  - Danh sách đầy đủ file đã đổi:
    - **Mới (13):**
      - `apps/web/src/navigation-modules.ts`, `navigation-modules.test.ts`
      - `navigation-badges.ts`, `navigation-badges.test.ts`
      - `components/navigation-icons.ts`, `components/useNavBadges.ts`
      - `components/ModuleTabs.tsx`, `ModuleTabs.render.test.tsx`
      - `components/ModuleBar.tsx`, `ModuleBar.render.test.tsx`
      - `components/ModuleDrawer.tsx`, `ModuleDrawer.render.test.tsx`
      - `components/Header.render.test.tsx`
    - **Sửa (15):**
      - `apps/web/src/navigation.ts`, `App.tsx`, `components/Header.tsx`
      - 12 view trong `components/`: `BillingView`, `ContainersView`, `DashboardView`, `EirView`, `GateInView`, `GatePassView`, `HandoversView`, `MovementOrdersView`, `ReportsView`, `TruckVisitsView`, `WorkQueueView`, `YardView`
    - **Xoá (1):** `apps/web/src/components/Sidebar.tsx`
  - Không `git add`/`commit` (X-1).

---

## Self-review

**Độ phủ spec §13.1:**

| Yêu cầu | Task |
|---|---|
| `navigation-modules.ts` có `MODULES`, `moduleOf(tab)`; `NavTabId` chuyển sang đây | 1, 2 |
| Mỗi tab trong 27 tab thuộc đúng một module (có test) | 1 (test "each of the 27 tabs…") |
| `ModuleBar` ngang dưới Header | 5, 8 |
| `ModuleTabs` là dải tab con | 4, 8 |
| `App.tsx` bỏ `Sidebar` | 8 |
| Dưới `lg`, ModuleBar vào drawer, mở bằng nút menu Header | 6, 7, 8 |
| URL `/app/<tab>` giữ nguyên | `navigation.ts` chỉ đổi nguồn danh sách tab; `navigation.test.ts` vẫn xanh (2, 10) |
| Ẩn module khi không truy cập được tab nào (`canAccessWebTab`) | 1 (`visibleModules`), 5 |
| Click module mở tab đầu tiên truy cập được | 1 (`moduleTarget`), 5 |
| Giữ nhãn, icon, badge | 1 (`TAB_LABELS`), 4 (`TAB_ICONS`), 3 (`computeNavBadges`) |
| Xoá `Sidebar.tsx` khi không còn dùng | 9 |
| Bảng module đúng thứ tự spec | 1 (test "the 8 modules…") |

**Quét placeholder:** không có TBD/TODO. Mọi bước code có code đầy đủ; mọi lệnh có kết quả mong đợi.

**Nhất quán kiểu và tên** (giữa các task và với test):
- Kiểu: `NavTabId`, `ModuleId`, `NavModule`, `NavUser`.
- Hằng: `MODULES`, `HIDDEN_TABS`, `TAB_LABELS`, `ALL_TABS`.
- Hàm điều hướng: `moduleOf`, `visibleTabs`, `visibleModules`, `moduleTarget`.
- Badge: `NavBadge`, `NavBadges`, `NavBadgeInput`, `computeNavBadges`, `moduleBadgeCount`.
- Icon: `TAB_ICONS`, `MODULE_ICONS`.
- Component và hook: `useNavBadges`, `ModuleTabs`, `ModuleBar` (`variant`, `onAfterSelect`), `ModuleDrawer` (`MODULE_DRAWER_ID = 'module-drawer'`), `Header` (`isMenuOpen`).
- Định danh DOM mà test dựa vào, đều có trong code: `data-tab`, `data-module`, `aria-current="page"` cho tab, `aria-current="true"` cho module, `aria-label="Module nghiệp vụ"`, `aria-label="Đóng menu điều hướng"`.

**Quyết định cần người review biết:**
1. Tab `admin` vẫn route được nhưng ẩn trong module Quản trị (`HIDDEN_TABS`).
2. Click lại module đang mở thì không điều hướng, để không mất ngữ cảnh query. Click tab đang mở thì vẫn điều hướng lại như Sidebar cũ.
3. Badge của module là tổng số đếm của các tab nhìn thấy, luôn có màu `bg-rose-700`.
4. Ngưỡng drawer đổi từ `md` sang `lg` theo spec. Ở 768–1023px, menu nay nằm trong drawer thay vì sidebar cố định.

**Rủi ro:**
- Plan 04 cũng sửa `App.tsx`, `Header.tsx` và một số view. Nên làm plan 03 trước để plan 04 dựa trên `navigation-modules.ts`.
- Test render chỉ dùng markup tĩnh. Focus, phím Esc và click chỉ được kiểm qua hàm thuần và kiểm tay ở Task 10.
