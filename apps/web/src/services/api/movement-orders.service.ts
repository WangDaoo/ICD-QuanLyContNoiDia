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
