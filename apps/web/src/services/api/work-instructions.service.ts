import { apiClient } from './client';
import { responseRecord } from './dto';
import { unwrapPage } from '../mappers/api-response.mapper';

export type WorkInstructionStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type WorkInstructionType =
  | 'MOVE'
  | 'INSPECT'
  | 'STRIP_STUFF'
  | 'REPAIR'
  | 'WASH'
  | 'SURVEY';

export interface WorkInstructionQueryParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  status?: WorkInstructionStatus;
  wiType?: WorkInstructionType;
  assignedToId?: string;
  containerVisitId?: string;
}

export interface CreateWorkInstructionPayload {
  containerVisitId: string;
  wiType: WorkInstructionType;
  priority?: number;
  assignedToId?: string;
  targetSlotId?: string;
  notes?: string;
}

export interface CompleteWorkInstructionPayload {
  notes?: string;
}

export const workInstructionsService = {
  async list(params?: WorkInstructionQueryParams) {
    return unwrapPage(await apiClient.get<unknown>('/work-instructions', { params }));
  },

  async getById(id: string) {
    return responseRecord(await apiClient.get<unknown>(`/work-instructions/${id}`));
  },

  async create(payload: CreateWorkInstructionPayload) {
    return responseRecord(await apiClient.post<unknown>('/work-instructions', payload));
  },

  async start(id: string) {
    return responseRecord(await apiClient.request<unknown>({ method: 'PUT', url: `/work-instructions/${id}/start`, data: {} }));
  },

  async complete(id: string, payload: CompleteWorkInstructionPayload) {
    return responseRecord(await apiClient.request<unknown>({ method: 'PUT', url: `/work-instructions/${id}/complete`, data: payload }));
  },

  async cancel(id: string) {
    return responseRecord(await apiClient.delete<unknown>(`/work-instructions/${id}`));
  },
};
