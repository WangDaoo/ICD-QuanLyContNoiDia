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
