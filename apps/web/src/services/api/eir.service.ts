/**
 * eir.service.ts
 *
 * Web API service for EIR (Equipment Interchange Receipt) and ContainerDamage endpoints.
 * Owned by Stream A.
 */
import { apiClient } from './client';
import type { PaginationParams } from './dto';
import { unwrapData, unwrapPage, asRecord, asRecords } from '../mappers/api-response.mapper';
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { eirApiParams, mapEirRow, type EirRow } from '../mappers/eir-row.mapper';
import { mapTablePage } from '../mappers/table-page.mapper';

// ─── Local types (spec §10 — these are not in types.ts) ─────────────────────

export type DamageType = 'DENT' | 'HOLE' | 'CUT' | 'BEND' | 'CORROSION' | 'OTHER';
export type RepairMethod = 'WELD' | 'PATCH' | 'SEAL' | 'REPLACE';
export type DamageFace = 'ROOF' | 'FLOOR' | 'LEFT_SIDE' | 'RIGHT_SIDE' | 'FRONT_DOOR' | 'REAR';
export type EirType = 'GATE_IN' | 'GATE_OUT' | 'SURVEY';
export type SealStatus = 'INTACT' | 'BROKEN' | 'MISSING' | 'NOT_APPLICABLE';
export type ContainerConditionCode =
  | 'SOUND'
  | 'MINOR_DAMAGE'
  | 'MAJOR_DAMAGE'
  | 'NOT_SUITABLE_FOR_USE';

export interface ContainerDamageSummary {
  id: string;
  containerVisitId: string;
  eirRecordId: string | null;
  face: DamageFace;
  damageType: DamageType | null;
  repairMethod: RepairMethod | null;
  cedexComponent: string | null;
  cedexDamageCode: string | null;
  cedexRepairCode: string | null;
  position: string | null;
  severity: number | null;
  photoUrl: string | null;
  notes: string | null;
  recordedAt: string;
  recordedByName: string | null;
  eirType: EirType | null;
}

export interface EirListItem {
  id: string;
  eirType: EirType;
  conditionCode: ContainerConditionCode;
  sealStatus: SealStatus;
  sealNumber: string | null;
  overallNotes: string | null;
  pdfUrl: string | null;
  createdAt: string;
  createdByName: string | null;
  damageCount: number;
  containerVisitId: string;
  containerNumber: string | null;
}

export interface EirDetail extends EirListItem {
  damages: ContainerDamageSummary[];
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface QueryDamagesParams extends PaginationParams {
  containerVisitId?: string;
  eirRecordId?: string;
  face?: DamageFace;
}

export interface CreateEirPayload {
  containerVisitId: string;
  eirType: EirType;
  conditionCode?: ContainerConditionCode;
  sealStatus?: SealStatus;
  sealNumber?: string;
  overallNotes?: string;
  pdfUrl?: string;
  damages?: Array<{
    face: DamageFace;
    damageType?: DamageType;
    repairMethod?: RepairMethod;
    cedexComponent?: string;
    cedexDamageCode?: string;
    cedexRepairCode?: string;
    position?: string;
    severity?: number;
    photoUrl?: string;
    notes?: string;
  }>;
}

export interface CreateDamagePayload {
  containerVisitId: string;
  eirRecordId?: string;
  face: DamageFace;
  damageType?: DamageType;
  repairMethod?: RepairMethod;
  cedexComponent?: string;
  cedexDamageCode?: string;
  cedexRepairCode?: string;
  position?: string;
  severity?: number;
  photoUrl?: string;
  notes?: string;
}

/** Table read path (spec §7.1): `meta.statusCounts` is keyed by `eirType`. */
export function fetchEirPage(params: TableApiParams): Promise<TablePage<EirRow>> {
  return apiClient.get<unknown>('/eir', { params: eirApiParams(params) }).then((body) => mapTablePage(body, mapEirRow));
}

export const eirService = {
  async getEir(id: string): Promise<EirDetail> {
    return asRecord(unwrapData(await apiClient.get<unknown>(`/eir/${id}`))) as unknown as EirDetail;
  },

  async createEir(payload: CreateEirPayload): Promise<EirDetail> {
    return asRecord(unwrapData(await apiClient.post<unknown>('/eir', payload))) as unknown as EirDetail;
  },

  async listDamages(params?: QueryDamagesParams): Promise<PaginatedResponse<ContainerDamageSummary>> {
    const resp = await apiClient.get<unknown>('/container-damages', { params });
    const page = unwrapPage(resp);
    return {
      data: asRecords(page.data) as unknown as ContainerDamageSummary[],
      meta: {
        page: Number(page.meta?.page ?? 1),
        pageSize: Number(page.meta?.pageSize ?? 20),
        total: page.total ?? 0,
        totalPages: Number(page.meta?.totalPages ?? 1),
      },
    };
  },

  async createDamage(payload: CreateDamagePayload): Promise<ContainerDamageSummary> {
    return asRecord(
      unwrapData(await apiClient.post<unknown>('/container-damages', payload)),
    ) as unknown as ContainerDamageSummary;
  },
};
