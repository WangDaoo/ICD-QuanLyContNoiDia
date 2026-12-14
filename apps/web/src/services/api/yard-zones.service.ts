import { apiClient } from './client';
import { responseRecord } from './dto';

export type YardZoneType = 'IMPORT' | 'EXPORT' | 'EMPTY' | 'DANGEROUS_GOODS' | 'REEFER' | 'STRIPPING_STUFFING';

export interface CreateYardZonePayload {
  name: string;
  code: string;
  zoneType: YardZoneType;
  colorHex?: string;
  notes?: string;
}

export interface UpdateYardZonePayload {
  name?: string;
  colorHex?: string;
  notes?: string;
}

export const yardZonesService = {
  async list() {
    const res = await apiClient.get<{ data: unknown[] }>('/yard-zones');
    return res.data;
  },

  async getById(id: string) {
    return responseRecord(await apiClient.get<unknown>(`/yard-zones/${id}`));
  },

  async create(payload: CreateYardZonePayload) {
    return responseRecord(await apiClient.post<unknown>('/yard-zones', payload));
  },

  async update(id: string, payload: UpdateYardZonePayload) {
    return responseRecord(await apiClient.request<unknown>({ method: 'PUT', url: `/yard-zones/${id}`, data: payload }));
  },
};
