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
  const { yardBlocks, yardSlots, currentUser } = useApp();
  const inventory = useYardInventory(reloadKey, yardSlots);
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
