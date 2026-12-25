// apps/web/src/components/data-table/table-query.ts
export const PAGE_SIZES = [20, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export type SortOrder = 'asc' | 'desc';
export const DEFAULT_PAGE_SIZE: PageSize = 50;
export const FILTER_MAX_LENGTH = 50;
export const MAX_PAGE = 100000;
export const ALL_STATUS = 'ALL';
export const TABLE_LOAD_ERROR = 'Không tải được dữ liệu.';
export const TABLE_FORBIDDEN = 'Bạn không có quyền xem mục này.';

/** Static description of one table. Must be a module-level constant (hooks compare it by reference). */
export interface TableConfig {
  view: string;
  statuses: readonly string[];
  /** '' means the "Tất cả" tab. */
  defaultStatus: string;
  filterKeys: readonly string[];
  sortKeys: readonly string[];
  defaultSort: { sortBy: string; sortOrder: SortOrder };
  /** API query name for the status tab; defaults to `status`. */
  statusParam?: string;
}

export interface TableQueryState {
  /** '' = Tất cả */
  status: string;
  filters: Record<string, string>;
  sortBy: string;
  sortOrder: SortOrder;
  page: number;
  pageSize: PageSize;
}

export interface TableMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  statusCounts: Record<string, number>;
}

export interface TablePage<Row> {
  data: Row[];
  meta: TableMeta;
}

export interface TableError {
  kind: 'forbidden' | 'failed';
  message: string;
}

export type TableApiParams = Record<string, string | number>;

/** Use the function form after an await: the user may have changed the table in the meantime. */
export type TableQueryPatch = Partial<TableQueryState> | ((state: TableQueryState) => Partial<TableQueryState>);

export interface TableQueryApi<Row> {
  state: TableQueryState;
  rows: Row[];
  meta: TableMeta | null;
  loading: boolean;
  error: TableError | null;
  setStatus: (status: string) => void;
  setFilter: (key: string, value: string) => void;
  patchState: (patch: TableQueryPatch) => void;
  setSort: (sortBy: string) => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: PageSize) => void;
  reload: () => void;
}

export function defaultTableState(config: TableConfig): TableQueryState {
  return {
    status: config.defaultStatus,
    filters: {},
    sortBy: config.defaultSort.sortBy,
    sortOrder: config.defaultSort.sortOrder,
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  };
}

export function tableParamKeys(config: TableConfig): string[] {
  return ['status', 'page', 'pageSize', 'sortBy', 'sortOrder', ...config.filterKeys];
}

export function hasTableParams(config: TableConfig, search: string): boolean {
  const params = new URLSearchParams(search);
  return tableParamKeys(config).some((key) => params.has(key));
}

/** Trimmed filter value, or undefined when blank, too long or containing control characters. */
export function cleanFilterValue(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > FILTER_MAX_LENGTH) return undefined;
  for (let index = 0; index < trimmed.length; index += 1) {
    const code = trimmed.charCodeAt(index);
    if (code < 32 || code === 127) return undefined;
  }
  return trimmed;
}

function toInt(value: string | null): number | undefined {
  return value !== null && /^\d{1,6}$/.test(value) ? Number(value) : undefined;
}

export function parseTableQuery(config: TableConfig, search: string): TableQueryState {
  const params = new URLSearchParams(search);
  const fallback = defaultTableState(config);

  const rawStatus = params.get('status');
  const status =
    rawStatus === ALL_STATUS
      ? ''
      : rawStatus !== null && config.statuses.includes(rawStatus)
        ? rawStatus
        : fallback.status;

  const filters: Record<string, string> = {};
  for (const key of config.filterKeys) {
    const value = cleanFilterValue(params.get(key));
    if (value !== undefined) filters[key] = value;
  }

  const rawSortBy = params.get('sortBy');
  const sortBy = rawSortBy !== null && config.sortKeys.includes(rawSortBy) ? rawSortBy : fallback.sortBy;
  const rawOrder = params.get('sortOrder');
  const sortOrder: SortOrder = rawOrder === 'asc' || rawOrder === 'desc' ? rawOrder : fallback.sortOrder;

  const rawPage = toInt(params.get('page'));
  const page = rawPage !== undefined && rawPage >= 1 && rawPage <= MAX_PAGE ? rawPage : 1;
  const rawSize = params.get('pageSize');
  const pageSize = PAGE_SIZES.find((size) => String(size) === rawSize) ?? fallback.pageSize;

  return { status, filters, sortBy, sortOrder, page, pageSize };
}

/** Only non-default values, in a stable order: status, filters, sortBy, sortOrder, page, pageSize. */
export function serializeTableQuery(config: TableConfig, state: TableQueryState): URLSearchParams {
  const params = new URLSearchParams();
  const fallback = defaultTableState(config);
  if (state.status !== fallback.status) params.set('status', state.status === '' ? ALL_STATUS : state.status);
  for (const key of config.filterKeys) {
    const value = cleanFilterValue(state.filters[key]);
    if (value !== undefined) params.set(key, value);
  }
  if (state.sortBy !== fallback.sortBy) params.set('sortBy', state.sortBy);
  if (state.sortOrder !== fallback.sortOrder) params.set('sortOrder', state.sortOrder);
  if (state.page !== 1) params.set('page', String(state.page));
  if (state.pageSize !== fallback.pageSize) params.set('pageSize', String(state.pageSize));
  return params;
}

/** Search string (no leading '?') with this table's params replaced and every other param kept. */
export function mergeSearch(config: TableConfig, search: string, state: TableQueryState): string {
  const params = new URLSearchParams(search);
  for (const key of tableParamKeys(config)) params.delete(key);
  serializeTableQuery(config, state).forEach((value, key) => params.set(key, value));
  return params.toString();
}

/** URL wins when it carries any table param; otherwise the stored query (if any) is restored. */
export function readTableState(config: TableConfig, search: string, stored: string | null): TableQueryState {
  if (stored === null || hasTableParams(config, search)) return parseTableQuery(config, search);
  return parseTableQuery(config, stored);
}

/**
 * Query to remember for the view once `search` is shown: a URL carrying table params
 * (deep link, back/forward) replaces the stored one, so the menu reopens what was last on screen.
 */
export function queryToRemember(config: TableConfig, search: string, stored: string | null): string | null {
  if (!hasTableParams(config, search)) return stored;
  return serializeTableQuery(config, parseTableQuery(config, search)).toString();
}

export function toApiParams(config: TableConfig, state: TableQueryState): TableApiParams {
  const params: TableApiParams = {};
  if (state.status) params[config.statusParam ?? 'status'] = state.status;
  for (const key of config.filterKeys) {
    const value = cleanFilterValue(state.filters[key]);
    if (value !== undefined) params[key] = value;
  }
  params.sortBy = state.sortBy;
  params.sortOrder = state.sortOrder;
  params.page = state.page;
  params.pageSize = state.pageSize;
  return params;
}

export function applyPatch(state: TableQueryState, patch: TableQueryPatch): TableQueryState {
  const change = typeof patch === 'function' ? patch(state) : patch;
  return { ...state, ...change, page: Math.min(MAX_PAGE, Math.max(1, Math.trunc(change.page ?? 1) || 1)) };
}

export function nextSort(state: TableQueryState, sortBy: string): Pick<TableQueryState, 'sortBy' | 'sortOrder'> {
  if (state.sortBy === sortBy) return { sortBy, sortOrder: state.sortOrder === 'asc' ? 'desc' : 'asc' };
  return { sortBy, sortOrder: 'asc' };
}

export function hasActiveFilters(state: TableQueryState): boolean {
  return Object.values(state.filters).some((value) => cleanFilterValue(value) !== undefined);
}

function messageFrom(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value;
  if (Array.isArray(value)) {
    const parts = value.filter((part): part is string => typeof part === 'string' && part.trim() !== '');
    return parts.length > 0 ? parts.join(', ') : undefined;
  }
  return undefined;
}

/** Duck-typed so it works with `ApiError` ({ status, payload }) and anything else thrown. */
export function toTableError(error: unknown): TableError {
  const record = typeof error === 'object' && error !== null ? (error as { status?: unknown; payload?: unknown }) : {};
  if (record.status === 403) return { kind: 'forbidden', message: TABLE_FORBIDDEN };
  const payload =
    typeof record.payload === 'object' && record.payload !== null
      ? (record.payload as { error?: unknown; message?: unknown })
      : undefined;
  const nested =
    payload && typeof payload.error === 'object' && payload.error !== null
      ? (payload.error as { message?: unknown })
      : undefined;
  return { kind: 'failed', message: messageFrom(nested?.message) ?? messageFrom(payload?.message) ?? TABLE_LOAD_ERROR };
}
