import { apiClient } from '../../../services/api/api-client';

export type RepairEstimateItem = {
  id: string;
  estimateId: string;
  face: string;
  damageType: string | null;
  repairMethod: string | null;
  cedexComponent: string | null;
  cedexDamageCode: string | null;
  cedexRepairCode: string | null;
  quantity: number;
  unitCost: string | number;
  totalCost: string | number;
  notes: string | null;
};

export type RepairWorkOrder = {
  id: string;
  estimateId: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  assignedToId: string | null;
  assignedTo: { id: string; name: string; email: string } | null;
  startedAt: string | null;
  completedAt: string | null;
  technicianNotes: string | null;
  createdAt: string;
};

export type RepairEstimate = {
  id: string;
  siteId: string;
  containerVisitId: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  repairStandard: 'IICL' | 'CARRIER' | 'DEPOT';
  totalCost: string | number;
  currency: string;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedById: string | null;
  approvedBy: { id: string; name: string; email: string } | null;
  rejectionReason: string | null;
  createdAt: string;
  createdById: string;
  createdBy: { id: string; name: string; email: string };
  items: RepairEstimateItem[];
  workOrder: RepairWorkOrder | null;
  containerVisit: {
    id: string;
    container: { containerNumber: string; isoCode: string } | null;
  };
};

type PaginationMeta = { page: number; pageSize: number; total: number; totalPages: number };
type EstimatesPage = { data: RepairEstimate[]; meta: PaginationMeta };

export const repairApi = {
  findEstimates: (params?: { page?: number; pageSize?: number; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.status) qs.set('status', params.status);
    const query = qs.toString();
    return apiClient.get<EstimatesPage>(`/repair-estimates${query ? '?' + query : ''}`);
  },

  findEstimateById: (id: string) =>
    apiClient.get<RepairEstimate>(`/repair-estimates/${id}`),

  submitEstimate: (id: string) =>
    apiClient.put<RepairEstimate>(`/repair-estimates/${id}/submit`),

  approveEstimate: (id: string) =>
    apiClient.put<RepairEstimate>(`/repair-estimates/${id}/approve`),

  rejectEstimate: (id: string, reason: string) =>
    apiClient.put<RepairEstimate>(`/repair-estimates/${id}/reject`, { reason }),

  reviseEstimate: (id: string) =>
    apiClient.put<RepairEstimate>(`/repair-estimates/${id}/revise`),

  findWorkOrders: (params?: { page?: number; pageSize?: number; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.status) qs.set('status', params.status);
    const query = qs.toString();
    return apiClient.get<{ data: RepairWorkOrder[]; meta: PaginationMeta }>(`/repair-work-orders${query ? '?' + query : ''}`);
  },

  startWorkOrder: (id: string, assignedToId?: string) =>
    apiClient.put<RepairWorkOrder>(`/repair-work-orders/${id}/start`, { assignedToId }),

  completeWorkOrder: (id: string, technicianNotes?: string) =>
    apiClient.put<RepairWorkOrder>(`/repair-work-orders/${id}/complete`, { technicianNotes }),
};
