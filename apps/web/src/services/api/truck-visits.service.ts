// apps/web/src/services/api/truck-visits.service.ts
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapTruckVisitRow, type TruckVisitRow } from '../mappers/truck-visit-row.mapper';
import { apiClient } from './client';

/** Read path only (spec §4.2). Writes keep going through AppContext commands. */
export function fetchTruckVisitPage(params: TableApiParams): Promise<TablePage<TruckVisitRow>> {
  return apiClient
    .get<unknown>('/gate/truck-visits', { params })
    .then((body) => mapTablePage(body, mapTruckVisitRow));
}
