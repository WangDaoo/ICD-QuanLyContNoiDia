import { useCallback, useEffect, useRef, useState } from 'react';
import { yardService } from '../../services/api/yard.service';
import { workflowErrorMessage } from '../../services/workflow';
import type { YardInventoryResponse, YardInventorySortField } from '../../types';
import {
  DEFAULT_INVENTORY_FILTERS,
  applyInventoryFilter,
  buildInventoryQuery,
  clearInventoryFilters,
  nextInventorySort,
  type InventoryFilterPatch,
  type YardInventoryFilters,
} from './yard-inventory-model';

export type YardInventoryLoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: YardInventoryResponse; refreshing: boolean }
  | { status: 'error'; message: string };

const SEARCH_DEBOUNCE_MS = 300;

// Giữ bộ lọc, gọi GET /yard/inventory và bỏ qua phản hồi cũ khi người dùng đổi bộ lọc nhanh.
// sharedYardData đổi mỗi khi ứng dụng tải lại dữ liệu bãi dùng chung, nên bảng tồn bãi tải lại theo,
// kể cả khi màn hình đang ẩn hoặc tab Tồn bãi vẫn mở.
export function useYardInventory(reloadKey: number, sharedYardData: unknown) {
  const [filters, setFilters] = useState<YardInventoryFilters>(DEFAULT_INVENTORY_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [state, setState] = useState<YardInventoryLoadState>({ status: 'loading' });
  const [refreshTick, setRefreshTick] = useState(0);
  const requestSeq = useRef(0);

  useEffect(() => {
    const search = searchInput.trim();
    if (search === filters.search) return undefined;
    const timer = window.setTimeout(() => {
      setFilters((current) => applyInventoryFilter(current, { search }));
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.search]);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setState((current) =>
      current.status === 'ready' ? { ...current, refreshing: true } : { status: 'loading' },
    );
    yardService
      .getInventory(buildInventoryQuery(filters))
      .then((data) => {
        if (seq === requestSeq.current) setState({ status: 'ready', data, refreshing: false });
      })
      .catch((error: unknown) => {
        if (seq === requestSeq.current) {
          setState({
            status: 'error',
            message: workflowErrorMessage(error, 'Không tải được danh sách tồn bãi.'),
          });
        }
      });
  }, [filters, reloadKey, refreshTick, sharedYardData]);

  const updateFilter = useCallback((patch: InventoryFilterPatch) => {
    setFilters((current) => applyInventoryFilter(current, patch));
  }, []);

  const sort = useCallback((field: YardInventorySortField) => {
    setFilters((current) => nextInventorySort(current, field));
  }, []);

  const clear = useCallback(() => {
    setSearchInput('');
    setFilters((current) => clearInventoryFilters(current));
  }, []);

  const refresh = useCallback(() => setRefreshTick((tick) => tick + 1), []);

  return { filters, searchInput, setSearchInput, state, updateFilter, sort, clear, refresh };
}
