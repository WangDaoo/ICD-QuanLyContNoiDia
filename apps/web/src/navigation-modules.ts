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

export type NavUser = { permissionCodes?: string[]; role?: string; roleCodes?: string[]; consigneeId?: string | null };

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

/**
 * Alias tabs: routable but never shown in the tab strip.
 * `/app/admin` renders ReportsView; `/app/gate-in?visitId=` renders TruckVisitsView (spec §2.2).
 */
export const HIDDEN_TABS: ReadonlySet<NavTabId> = new Set<NavTabId>(['admin', 'gate-in']);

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
