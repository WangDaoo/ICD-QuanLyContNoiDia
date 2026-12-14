import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { asRecord } from '../mappers/api-response.mapper';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapDepotOrderRow, type DepotOrderRow } from '../mappers/depot-order-row.mapper';
import { apiClient } from './client';
import type { PaginationParams } from './dto';

export type DepotOrderStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export type WorkInstructionType =
  | 'MOVE'
  | 'INSPECT'
  | 'STRIP_STUFF'
  | 'REPAIR'
  | 'WASH'
  | 'SURVEY';

export interface DepotOrder {
  id: string;
  siteId: string;
  shippingLineId: string;
  shippingLineName?: string;
  orderType: WorkInstructionType;
  status: DepotOrderStatus;
  quantity: number;
  referenceNumber?: string;
  dueDate?: string;
  notes?: string;
  _count?: { visits: number };
  createdAt: string;
  updatedAt: string;
}

export interface QueryDepotOrdersParams extends PaginationParams {
  status?: DepotOrderStatus;
  shippingLineId?: string;
  referenceNumber?: string;
}

export interface CreateDepotOrderPayload {
  shippingLineId: string;
  orderType: WorkInstructionType;
  quantity: number;
  referenceNumber?: string;
  dueDate?: string;
  notes?: string;
}

export interface PagedDepotOrders {
  data: DepotOrder[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export const depotOrdersService = {
  async findMany(params?: QueryDepotOrdersParams): Promise<PagedDepotOrders> {
    return apiClient.get<PagedDepotOrders>('/depot-orders', { params });
  },

  async findById(id: string): Promise<DepotOrder> {
    const res = await apiClient.get<{ data: DepotOrder }>(`/depot-orders/${id}`);
    return (res as unknown as { data: DepotOrder }).data;
  },

  async create(payload: CreateDepotOrderPayload): Promise<DepotOrder> {
    const res = await apiClient.post<{ data: DepotOrder }>('/depot-orders', payload);
    return (res as unknown as { data: DepotOrder }).data;
  },

  async activate(id: string): Promise<DepotOrder> {
    const res = await apiClient.request<{ data: DepotOrder }>({ method: 'PUT', url: `/depot-orders/${id}/activate` });
    return (res as unknown as { data: DepotOrder }).data;
  },

  async cancel(id: string): Promise<DepotOrder> {
    const res = await apiClient.request<{ data: DepotOrder }>({ method: 'PUT', url: `/depot-orders/${id}/cancel` });
    return (res as unknown as { data: DepotOrder }).data;
  },
};

export type { DepotOrderRow };

export function fetchDepotOrderPage(params: TableApiParams): Promise<TablePage<DepotOrderRow>> {
  return apiClient
    .get<unknown>('/depot-orders', { params })
    .then((body) => mapTablePage(body, mapDepotOrderRow));
}

export function fetchDepotOrderById(id: string): Promise<Record<string, unknown>> {
  return apiClient
    .get<unknown>(`/depot-orders/${id}`)
    .then((body) => {
      const wrapper = asRecord(body);
      return 'data' in wrapper ? asRecord(wrapper.data) : wrapper;
    });
}
