import { apiClient } from './client';

export interface RepairEstimateItem {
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
  containerDamage: unknown | null;
}

export interface RepairWorkOrder {
  id: string;
  estimateId: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  assignedToId: string | null;
  assignedTo: { id: string; name: string; email: string } | null;
  startedAt: string | null;
  completedAt: string | null;
  technicianNotes: string | null;
  createdAt: string;
}

export interface RepairEstimate {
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
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RepairEstimatesPage {
  data: RepairEstimate[];
  meta: PaginationMeta;
}

export interface QueryRepairEstimatesParams {
  page?: number;
  pageSize?: number;
  status?: string;
  containerVisitId?: string;
  workOrderStatus?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface CreateRepairEstimatePayload {
  containerVisitId: string;
  repairStandard?: string;
  currency?: string;
  items?: Array<{
    face: string;
    damageType?: string;
    repairMethod?: string;
    cedexComponent?: string;
    cedexDamageCode?: string;
    cedexRepairCode?: string;
    containerDamageId?: string;
    quantity?: number;
    unitCost: number;
    notes?: string;
  }>;
}

function unwrapData<T>(response: unknown): T {
  if (response && typeof response === 'object' && 'data' in response) {
    return (response as { data: T }).data;
  }
  return response as T;
}

function unwrapPage<T>(response: unknown): { data: T[]; meta: PaginationMeta } {
  if (response && typeof response === 'object') {
    const r = response as Record<string, unknown>;
    return {
      data: Array.isArray(r['data']) ? (r['data'] as T[]) : [],
      meta: (r['meta'] as PaginationMeta) ?? { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    };
  }
  return { data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } };
}

export const repairService = {
  async findAll(params?: QueryRepairEstimatesParams): Promise<RepairEstimatesPage> {
    const response = await apiClient.get<unknown>('/repair-estimates', { params });
    return unwrapPage<RepairEstimate>(response);
  },

  async findById(id: string): Promise<RepairEstimate> {
    const response = await apiClient.get<unknown>(`/repair-estimates/${id}`);
    return unwrapData<RepairEstimate>(response);
  },

  async create(payload: CreateRepairEstimatePayload): Promise<RepairEstimate> {
    const response = await apiClient.post<unknown>('/repair-estimates', payload);
    return unwrapData<RepairEstimate>(response);
  },

  async submit(id: string): Promise<RepairEstimate> {
    const response = await apiClient.request<unknown>({ method: 'PUT', url: `/repair-estimates/${id}/submit`, data: {} });
    return unwrapData<RepairEstimate>(response);
  },

  async approve(id: string): Promise<RepairEstimate> {
    const response = await apiClient.request<unknown>({ method: 'PUT', url: `/repair-estimates/${id}/approve`, data: {} });
    return unwrapData<RepairEstimate>(response);
  },

  async reject(id: string, reason: string): Promise<RepairEstimate> {
    const response = await apiClient.request<unknown>({ method: 'PUT', url: `/repair-estimates/${id}/reject`, data: { reason } });
    return unwrapData<RepairEstimate>(response);
  },

  async revise(id: string): Promise<RepairEstimate> {
    const response = await apiClient.request<unknown>({ method: 'PUT', url: `/repair-estimates/${id}/revise`, data: {} });
    return unwrapData<RepairEstimate>(response);
  },

  // Work Orders
  async findWorkOrders(params?: { page?: number; pageSize?: number; status?: string }): Promise<{ data: RepairWorkOrder[]; meta: PaginationMeta }> {
    const response = await apiClient.get<unknown>('/repair-work-orders', { params });
    return unwrapPage<RepairWorkOrder>(response);
  },

  async startWorkOrder(id: string, assignedToId?: string): Promise<RepairWorkOrder> {
    const response = await apiClient.request<unknown>({ method: 'PUT', url: `/repair-work-orders/${id}/start`, data: { assignedToId } });
    return unwrapData<RepairWorkOrder>(response);
  },

  async completeWorkOrder(id: string, technicianNotes?: string): Promise<RepairWorkOrder> {
    const response = await apiClient.request<unknown>({ method: 'PUT', url: `/repair-work-orders/${id}/complete`, data: { technicianNotes } });
    return unwrapData<RepairWorkOrder>(response);
  },
};
