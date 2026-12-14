/**
 * damage.api.ts
 *
 * Mobile API calls for ContainerDamage.
 * Owned by Stream A.
 */
import { apiClient } from './api-client';
import type {
  ContainerDamageSummary,
  DamageFace,
} from '../../types/api.types';

export interface CreateDamageMobilePayload {
  containerVisitId: string;
  eirRecordId?: string;
  face: DamageFace;
  cedexComponent?: string;
  cedexDamageCode?: string;
  cedexRepairCode?: string;
  position?: string;
  severity?: number;
  photoUrl?: string;
  notes?: string;
}

export async function createDamage(
  payload: CreateDamageMobilePayload,
): Promise<ContainerDamageSummary> {
  return apiClient.post<ContainerDamageSummary>('/container-damages', payload);
}

export async function listDamagesForEir(eirRecordId: string): Promise<ContainerDamageSummary[]> {
  const result = await apiClient.get<{ data: ContainerDamageSummary[] }>(
    `/container-damages?eirRecordId=${encodeURIComponent(eirRecordId)}&pageSize=100`,
  );
  if (result && typeof result === 'object' && Array.isArray((result as { data?: unknown }).data)) {
    return (result as { data: ContainerDamageSummary[] }).data;
  }
  return Array.isArray(result) ? (result as ContainerDamageSummary[]) : [];
}
