// apps/web/src/components/data-table/useTableQuery.ts
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ViewQueryContext } from '../../context/useViewQueryState';
import {
  MAX_PAGE,
  applyPatch,
  cleanFilterValue,
  mergeSearch,
  nextSort,
  queryToRemember,
  readTableState,
  serializeTableQuery,
  toApiParams,
  toTableError,
  type PageSize,
  type TableApiParams,
  type TableConfig,
  type TableError,
  type TableMeta,
  type TablePage,
  type TableQueryApi,
  type TableQueryPatch,
  type TableQueryState,
} from './table-query';

function storageGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    /* Storage can be unavailable; the URL still carries the state. */
  }
}

const sameQuery = (config: TableConfig, a: TableQueryState, b: TableQueryState) =>
  serializeTableQuery(config, a).toString() === serializeTableQuery(config, b).toString();

/**
 * Server-side table state bound to the URL of the active view (spec §3).
 * `config` must be a module-level constant; `fetchPage` may change between renders.
 */
export function useTableQuery<Row>(
  config: TableConfig,
  fetchPage: (params: TableApiParams) => Promise<TablePage<Row>>,
): TableQueryApi<Row> {
  const { currentUser } = useApp();
  const env = useContext(ViewQueryContext);
  const active = env?.view === config.view;
  const search = env && active ? env.search : '';
  const storageKey = `icd:view:${currentUser.id}:${config.view}:table`;

  const [state, setState] = useState<TableQueryState>(() =>
    readTableState(config, search, storageGet(storageKey)),
  );
  const stateRef = useRef(state);
  const [rows, setRows] = useState<Row[]>([]);
  const [meta, setMeta] = useState<TableMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<TableError | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const sequence = useRef(0);

  const latest = useRef({ env, active, storageKey, fetchPage });
  useEffect(() => {
    latest.current = { env, active, storageKey, fetchPage };
  });

  const commit = useCallback(
    (next: TableQueryState) => {
      stateRef.current = next;
      setState(next);
      const current = latest.current;
      storageSet(current.storageKey, serializeTableQuery(config, next).toString());
      if (!current.active || !current.env) return;
      const merged = mergeSearch(config, current.env.search, next);
      if (merged !== new URLSearchParams(current.env.search).toString()) current.env.replaceSearch(merged);
    },
    [config],
  );

  // Back/forward or a deep link changed this view's URL: adopt it.
  useEffect(() => {
    if (!active) return;
    const stored = storageGet(storageKey);
    const remembered = queryToRemember(config, search, stored);
    if (remembered !== stored) storageSet(storageKey, remembered ?? '');
    const next = readTableState(config, search, stored);
    if (sameQuery(config, next, stateRef.current)) return;
    stateRef.current = next;
    setState(next);
  }, [active, search, config, storageKey]);

  const paramsKey = useMemo(() => JSON.stringify(toApiParams(config, state)), [config, state]);

  useEffect(() => {
    sequence.current += 1;
    const id = sequence.current;
    setLoading(true);
    latest.current.fetchPage(JSON.parse(paramsKey) as TableApiParams).then(
      (page) => {
        if (id !== sequence.current) return;
        const lastPage = Math.max(1, page.meta.totalPages);
        if (page.data.length === 0 && stateRef.current.page > lastPage) {
          commit({ ...stateRef.current, page: lastPage });
          return;
        }
        setRows(page.data);
        setMeta(page.meta);
        setError(null);
        setLoading(false);
      },
      (reason: unknown) => {
        if (id !== sequence.current) return;
        setError(toTableError(reason));
        setLoading(false);
      },
    );
    return () => {
      sequence.current += 1;
    };
  }, [paramsKey, reloadToken, commit]);

  const patchState = useCallback(
    (patch: TableQueryPatch) => commit(applyPatch(stateRef.current, patch)),
    [commit],
  );

  const setStatus = useCallback(
    (status: string) => {
      if (status !== '' && !config.statuses.includes(status)) return;
      if (status === stateRef.current.status) return;
      patchState({ status });
    },
    [config, patchState],
  );

  const setFilter = useCallback(
    (key: string, value: string) => {
      if (!config.filterKeys.includes(key)) return;
      const clean = cleanFilterValue(value) ?? '';
      if (clean === (stateRef.current.filters[key] ?? '')) return;
      const filters = Object.fromEntries(
        Object.entries({ ...stateRef.current.filters, [key]: clean }).filter(([, item]) => item !== ''),
      );
      patchState({ filters });
    },
    [config, patchState],
  );

  const setSort = useCallback(
    (sortBy: string) => {
      if (!config.sortKeys.includes(sortBy)) return;
      patchState(nextSort(stateRef.current, sortBy));
    },
    [config, patchState],
  );

  const setPage = useCallback(
    (page: number) => {
      const next = Math.min(MAX_PAGE, Math.max(1, Math.trunc(page) || 1));
      if (next === stateRef.current.page) return;
      patchState({ page: next });
    },
    [patchState],
  );

  const setPageSize = useCallback(
    (pageSize: PageSize) => {
      if (pageSize === stateRef.current.pageSize) return;
      patchState({ pageSize });
    },
    [patchState],
  );

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  return { state, rows, meta, loading, error, setStatus, setFilter, patchState, setSort, setPage, setPageSize, reload };
}
