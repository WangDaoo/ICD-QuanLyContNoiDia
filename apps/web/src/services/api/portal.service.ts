import { apiClient } from './client';
import type { PaginationParams } from './dto';
import type { CreateReleaseOrderPayload, ReleaseOrder } from './release-orders.service';

export interface PortalQueryParams extends PaginationParams {
  consigneeId: string;
}

export const portalService = {
  async getContainers(params: PortalQueryParams) {
    return apiClient.get<unknown>('/portal/containers', { params });
  },

  async getInvoices(params: PortalQueryParams) {
    return apiClient.get<unknown>('/portal/invoices', { params });
  },

  async getReleaseOrders(params: PortalQueryParams) {
    return apiClient.get<unknown>('/portal/release-orders', { params });
  },

  async createReleaseOrder(payload: CreateReleaseOrderPayload): Promise<ReleaseOrder> {
    const res = await apiClient.post<{ data: ReleaseOrder }>('/portal/release-orders', payload);
    return (res as unknown as { data: ReleaseOrder }).data;
  },
};
