import { apiClient } from './client';
import { unwrapData } from '../mappers/api-response.mapper';
import { mapTroubleCaseDto } from '../mappers/workflow.mapper';
import type { TroubleCaseDto } from '../workflow';
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapTroubleGateRow, type TroubleGateRow } from '../mappers/trouble-gate-row.mapper';

/** Table read path (spec §7.2): `GET /trouble-gate` (container.read), `meta.statusCounts` STUCK/READY/PRIORITY/ALL. */
export function fetchTroubleGatePage(params: TableApiParams): Promise<TablePage<TroubleGateRow>> {
  return apiClient.get<unknown>('/trouble-gate', { params }).then((body) => mapTablePage(body, mapTroubleGateRow));
}

export const troubleGateService = {
  async clearTroubleGate(visitId: string) {
    const res = await apiClient.request<unknown>({ method: 'PUT', url: `/containers/${visitId}/clear-trouble-gate`, data: {} });
    return res;
  },

  async overrideCase(id: string, reason: string): Promise<TroubleCaseDto> {
    const res = await apiClient.post<unknown>(`/trouble-cases/${encodeURIComponent(id)}/override`, { reason: reason.trim() });
    return mapTroubleCaseDto(unwrapData(res));
  },

  async recheckCase(id: string): Promise<TroubleCaseDto> {
    const res = await apiClient.post<unknown>(`/trouble-cases/${encodeURIComponent(id)}/recheck`, {});
    return mapTroubleCaseDto(unwrapData(res));
  },

  async setPriorityFlag(visitId: string, priorityFlag: boolean) {
    const res = await apiClient.patch<unknown>(`/containers/${visitId}/priority-flag`, { priorityFlag });
    return res;
  },
};
