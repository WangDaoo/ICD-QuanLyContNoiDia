import { apiClient } from './client';
import { responseRecord } from './dto';

export type EdiTemplateEventType =
  | 'GATE_IN'
  | 'GATE_OUT'
  | 'SHIFT';

export interface CreateEdiTemplatePayload {
  name: string;
  eventType: EdiTemplateEventType;
  description?: string;
}

export interface CreateEdiTemplateVersionPayload {
  content: {
    segmentOrder: string[];
    customFields: Record<string, string>;
  };
}

export const ediTemplatesService = {
  async list() {
    const res = await apiClient.get<{ data: unknown[] }>('/edi-templates');
    return res.data;
  },

  async getById(id: string) {
    return responseRecord(await apiClient.get<unknown>(`/edi-templates/${id}`));
  },

  async create(payload: CreateEdiTemplatePayload) {
    return responseRecord(await apiClient.post<unknown>('/edi-templates', payload));
  },

  async createVersion(id: string, payload: CreateEdiTemplateVersionPayload) {
    return responseRecord(await apiClient.post<unknown>(`/edi-templates/${id}/versions`, payload));
  },

  async validate(id: string) {
    return responseRecord(await apiClient.post<unknown>(`/edi-templates/${id}/validate`, {}));
  },
};
