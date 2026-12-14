/**
 * eir.api.ts
 *
 * Mobile API calls for EIR (Equipment Interchange Receipt).
 * Owned by Stream A.
 *
 * Pattern: apiClient from api-client.ts, plain async functions.
 */
import { apiClient } from './api-client';
import type {
  EirSummary,
  ContainerConditionCode,
  EirType,
  SealStatus,
} from '../../types/api.types';

export interface CreateEirMobilePayload {
  containerVisitId: string;
  eirType: EirType;
  conditionCode?: ContainerConditionCode;
  sealStatus?: SealStatus;
  sealNumber?: string;
  overallNotes?: string;
  pdfUrl?: string;
}

export interface EirDetailMobile extends EirSummary {
  sealStatus: SealStatus;
  sealNumber: string | null;
  overallNotes: string | null;
  pdfUrl: string | null;
  /** findById returns a damages array; damageCount only appears in list (findAll) responses */
  damages: Array<{
    id: string;
    face: import('../../types/api.types').DamageFace | null;
    cedexComponent: string | null;
    cedexDamageCode: string | null;
    severity: number | null;
  }>;
}

export async function createEir(payload: CreateEirMobilePayload): Promise<EirDetailMobile> {
  return apiClient.post<EirDetailMobile>('/eir', payload);
}

export async function getEir(id: string): Promise<EirDetailMobile> {
  return apiClient.get<EirDetailMobile>(`/eir/${id}`);
}

export async function listEirForVisit(visitId: string): Promise<EirSummary[]> {
  const result = await apiClient.get<{ data: EirSummary[] }>(
    `/eir?containerVisitId=${encodeURIComponent(visitId)}&pageSize=50`,
  );
  if (result && typeof result === 'object' && Array.isArray((result as { data?: unknown }).data)) {
    return (result as { data: EirSummary[] }).data;
  }
  return Array.isArray(result) ? (result as EirSummary[]) : [];
}
