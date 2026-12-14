// apps/web/src/components/data-table/DenseTable.tsx
import React, { useEffect, useRef, useState } from 'react';
import { ROW_TONE_CLASS, type RowTone } from './row-tone';
import { FILTER_MAX_LENGTH, type SortOrder, type TableError } from './table-query';

export type ColumnFilter =
  | { kind: 'text'; placeholder?: string }
  | { kind: 'select'; options: readonly { value: string; label: string }[] };

export interface Column<Row> {
  /** Unique per table; also the filter key sent to the API when `filter` is set. */
  key: string;
  header: string;
  render: (row: Row) => React.ReactNode;
  /** Plain-text value for CSV export; columns without it are not exported. */
  csv?: (row: Row) => string;
  sortKey?: string;
  filter?: ColumnFilter;
  className?: string;
}

export interface RowActionItem {
  key: string;
  label: string;
  onSelect: () => void;
  tone?: 'default' | 'danger';
  disabled?: boolean;
}

export interface DenseTableProps<Row> {
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  rowTone?: (row: Row) => RowTone;
  rowActions?: (row: Row) => RowActionItem[];
  sortBy: string;
  sortOrder: SortOrder;
  onSort: (sortKey: string) => void;
  filters: Record<string, string>;
  onFilterChange: (key: string, value: string) => void;
  onClearFilters?: () => void;
  loading: boolean;
  error: TableError | null;
  onRetry: () => void;
  emptyText: string;
}

export const FILTER_DEBOUNCE_MS = 300;
const SKELETON_ROWS = 8;
const INLINE_ACTIONS = 3;
const CELL = 'whitespace-nowrap px-2 py-1.5';

function FilterInput({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  // Adopt outside changes (clear filters, back/forward) without clobbering a trailing space being typed.
  if (value !== synced) {
    setSynced(value);
    if (value !== draft.trim()) setDraft(value);
  }
  const commitRef = useRef(onCommit);
  useEffect(() => {
    commitRef.current = onCommit;
  });
  useEffect(() => {
    if (draft === synced) return;
    const timer = window.setTimeout(() => commitRef.current(draft), FILTER_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, synced]);
  return (
    <input
      type="search"
      aria-label={`Lọc ${label}`}
      value={draft}
      maxLength={FILTER_MAX_LENGTH}
      placeholder={placeholder}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        commitRef.current(draft);
      }}
      className="w-full min-w-20 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-normal normal-case"
    />
  );
}

function HeaderCell<Row>({
  column,
  sortBy,
  sortOrder,
  onSort,
}: {
  column: Column<Row>;
  sortBy: string;
  sortOrder: SortOrder;
  onSort: (sortKey: string) => void;
}) {
  const sortKey = column.sortKey;
  const sorted = sortKey !== undefined && sortKey === sortBy;
  const ariaSort = sorted ? (sortOrder === 'asc' ? 'ascending' : 'descending') : sortKey ? 'none' : undefined;
  return (
    <th scope="col" aria-sort={ariaSort} className={`${CELL} py-2 ${column.className ?? ''}`}>
      {sortKey ? (
        <button type="button" onClick={() => onSort(sortKey)} className="inline-flex items-center gap-1 hover:text-slate-900">
          {column.header}
          <span aria-hidden="true">{sorted ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
        </button>
      ) : (
        column.header
      )}
    </th>
  );
}

function FilterCell<Row>({
  column,
  value,
  onFilterChange,
}: {
  column: Column<Row>;
  value: string;
  onFilterChange: (key: string, value: string) => void;
}) {
  const filter = column.filter;
  if (!filter) return <td className="px-2 pb-1.5" />;
  if (filter.kind === 'select') {
    return (
      <td className="px-2 pb-1.5">
        <select
          aria-label={`Lọc ${column.header}`}
          value={value}
          onChange={(event) => onFilterChange(column.key, event.target.value)}
          className="w-full rounded border border-slate-300 bg-white px-1 py-0.5 text-xs font-normal normal-case"
        >
          <option value="">Tất cả</option>
          {filter.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </td>
    );
  }
  return (
    <td className="px-2 pb-1.5">
      <FilterInput
        label={column.header}
        value={value}
        placeholder={filter.placeholder}
        onCommit={(next) => onFilterChange(column.key, next)}
      />
    </td>
  );
}

function actionClass(action: RowActionItem): string {
  const tone = action.tone === 'danger' ? 'text-rose-700 hover:bg-rose-50' : 'text-blue-700 hover:bg-blue-50';
  return `rounded px-1.5 py-0.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${tone}`;
}

function RowActions({ actions }: { actions: RowActionItem[] }) {
  const inline = actions.slice(0, INLINE_ACTIONS);
  const overflow = actions.slice(INLINE_ACTIONS);
  return (
    <div className="flex items-center justify-end gap-1">
      {inline.map((action) => (
        <button key={action.key} type="button" disabled={action.disabled} onClick={action.onSelect} className={actionClass(action)}>
          {action.label}
        </button>
      ))}
      {overflow.length > 0 && (
        <details
          className="relative"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              event.currentTarget.removeAttribute('open');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && event.currentTarget.hasAttribute('open')) {
              event.currentTarget.removeAttribute('open');
              event.currentTarget.querySelector('summary')?.focus();
            }
          }}
        >
          <summary aria-label="Thao tác khác" className="cursor-pointer list-none rounded px-1.5 text-slate-600 hover:bg-slate-100">
            ⋯
          </summary>
          <div className="absolute right-0 z-20 mt-1 flex min-w-36 flex-col rounded border border-slate-200 bg-white py-1 shadow-lg">
            {overflow.map((action) => (
              <button
                key={action.key}
                type="button"
                disabled={action.disabled}
                onClick={(event) => {
                  event.currentTarget.closest('details')?.removeAttribute('open');
                  action.onSelect();
                }}
                className={`${actionClass(action)} text-left`}
              >
                {action.label}
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export function DenseTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  rowTone,
  rowActions,
  sortBy,
  sortOrder,
  onSort,
  filters,
  onFilterChange,
  onClearFilters,
  loading,
  error,
  onRetry,
  emptyText,
}: DenseTableProps<Row>) {
  const colSpan = columns.length + (rowActions ? 1 : 0);
  const hasFilterRow = columns.some((column) => column.filter);
  const filtered = Object.values(filters).some((value) => value.trim() !== '');

  let body: React.ReactNode;
  if (error) {
    body = (
      <tr>
        <td colSpan={colSpan} role="alert" className="px-3 py-6 text-center text-sm text-rose-700">
          {error.message}
          {error.kind === 'failed' && (
            <button type="button" onClick={onRetry} className="ml-3 font-semibold text-blue-700 underline">
              Thử lại
            </button>
          )}
        </td>
      </tr>
    );
  } else if (loading && rows.length === 0) {
    body = Array.from({ length: SKELETON_ROWS }, (_, index) => (
      <tr aria-hidden="true" data-skeleton-row="true" key={index}>
        <td colSpan={colSpan} className="px-2 py-2">
          <div className="h-4 animate-pulse rounded bg-slate-200" />
        </td>
      </tr>
    ));
  } else if (rows.length === 0) {
    body = (
      <tr>
        <td colSpan={colSpan} className="px-3 py-6 text-center text-sm text-slate-500">
          {emptyText}
          {filtered && onClearFilters && (
            <button type="button" onClick={onClearFilters} className="ml-3 font-semibold text-blue-700 underline">
              Xoá bộ lọc
            </button>
          )}
        </td>
      </tr>
    );
  } else {
    body = rows.map((row) => {
      const actions = rowActions?.(row) ?? [];
      return (
        <tr key={rowKey(row)} className={`${ROW_TONE_CLASS[rowTone ? rowTone(row) : 'neutral']} border-b border-slate-100`}>
          {columns.map((column) => (
            <td key={column.key} className={`${CELL} ${column.className ?? ''}`}>
              {column.render(row)}
            </td>
          ))}
          {rowActions && (
            <td className="sticky right-0 bg-inherit px-2 py-1">{actions.length > 0 && <RowActions actions={actions} />}</td>
          )}
        </tr>
      );
    });
  }

  return (
    <div className="max-h-[70vh] overflow-auto rounded-lg border border-slate-200 bg-white">
      <table className="min-w-full border-collapse text-sm text-slate-800">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-slate-100 text-left text-xs font-semibold uppercase text-slate-600">
          <tr>
            {columns.map((column) => (
              <HeaderCell key={column.key} column={column} sortBy={sortBy} sortOrder={sortOrder} onSort={onSort} />
            ))}
            {rowActions && (
              <th scope="col" className="sticky right-0 bg-slate-100 px-2 py-2 text-right">
                Thao tác
              </th>
            )}
          </tr>
          {hasFilterRow && (
            <tr>
              {columns.map((column) => (
                <FilterCell key={column.key} column={column} value={filters[column.key] ?? ''} onFilterChange={onFilterChange} />
              ))}
              {rowActions && <td className="sticky right-0 bg-slate-100" />}
            </tr>
          )}
        </thead>
        <tbody aria-busy={loading} className={loading && rows.length > 0 ? 'opacity-50' : undefined}>
          {body}
        </tbody>
      </table>
    </div>
  );
}
