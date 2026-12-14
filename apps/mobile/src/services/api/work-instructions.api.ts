import { apiClient } from './api-client';

export type WorkInstructionStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type WorkInstructionType =
  | 'MOVE'
  | 'INSPECT'
  | 'STRIP_STUFF'
  | 'REPAIR'
  | 'WASH'
  | 'SURVEY';

export interface ApiWorkInstruction {
  id: string;
  containerVisitId: string;
  wiType: WorkInstructionType;
  status: WorkInstructionStatus;
  priority: number;
  assignedToId: string | null;
  targetSlotId: string | null;
  notes: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  containerVisit?: {
    id: string;
    container?: { containerNumber: string };
  };
}

export const workInstructionsApi = {
  async list(params?: {
    assignedToId?: string;
    status?: WorkInstructionStatus;
    page?: number;
    pageSize?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.assignedToId) qs.set('assignedToId', params.assignedToId);
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const query = qs.toString();
    return apiClient.get<{ data: ApiWorkInstruction[]; meta: { total: number; totalPages: number } }>(
      `/work-instructions${query ? `?${query}` : ''}`,
    );
  },

  async getById(id: string) {
    return apiClient.get<ApiWorkInstruction>(`/work-instructions/${id}`);
  },

  async start(id: string) {
    return apiClient.put<ApiWorkInstruction>(`/work-instructions/${id}/start`, {});
  },

  async complete(id: string, payload?: { notes?: string }) {
    return apiClient.put<ApiWorkInstruction>(`/work-instructions/${id}/complete`, payload ?? {});
  },
};
