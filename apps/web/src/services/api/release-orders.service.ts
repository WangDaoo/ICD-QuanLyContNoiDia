// apps/web/src/services/api/release-orders.service.ts
import { apiClient } from './client';
import type { PaginationParams } from './dto';
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapReleaseOrderRow, type ReleaseOrderRow } from '../mappers/release-order-row.mapper';
import { asRecord } from '../mappers/api-response.mapper';

export type ReleaseOrderStatus = 'PENDING' | 'AUTHORIZED' | 'FULFILLED' | 'CANCELLED';

export interface ReleaseOrderItem {
  id: string;
  releaseOrderId: string;
  containerNumber?: string;
  containerVisitId?: string;
  status: 'PENDING' | 'MATCHED' | 'CANCELLED';
}

export interface ReleaseOrder {
  id: string;
  siteId: string;
  consigneeId: string;
  consigneeName?: string;
  referenceNumber?: string;
  status: ReleaseOrderStatus;
  validUntil?: string;
  notes?: string;
  items: ReleaseOrderItem[];
  authorizedById?: string;
  authorizedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QueryReleaseOrdersParams extends PaginationParams {
  status?: ReleaseOrderStatus;
  consigneeId?: string;
  referenceNumber?: string;
  containerNumber?: string;
  sortBy?: 'createdAt' | 'validUntil' | 'authorizedAt' | 'referenceNumber';
  sortOrder?: 'asc' | 'desc';
}

export interface CreateReleaseOrderPayload {
  consigneeId: string;
  referenceNumber?: string;
  validUntil?: string;
  notes?: string;
  items?: Array<{ containerNumber?: string; containerVisitId?: string }>;
}

export interface PagedReleaseOrders {
  data: ReleaseOrder[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    statusCounts?: Record<string, number>;
  };
}

export const releaseOrdersService = {
  async findMany(params?: QueryReleaseOrdersParams): Promise<PagedReleaseOrders> {
    return apiClient.get<PagedReleaseOrders>('/release-orders', { params });
  },

  async findById(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.get<{ data: ReleaseOrder }>(`/release-orders/${id}`);
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async create(payload: CreateReleaseOrderPayload): Promise<ReleaseOrder> {
    const res = await apiClient.post<{ data: ReleaseOrder }>('/release-orders', payload);
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async authorize(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.request<{ data: ReleaseOrder }>({
      method: 'PUT',
      url: `/release-orders/${id}/authorize`,
    });
    return (res as unknown as { data: ReleaseOrder }).data;
  },

  async cancel(id: string): Promise<ReleaseOrder> {
    const res = await apiClient.request<{ data: ReleaseOrder }>({
      method: 'PUT',
      url: `/release-orders/${id}/cancel`,
    });
    return (res as unknown as { data: ReleaseOrder }).data;
  },
};

/** Read path only. Maps the list envelope through the row mapper. */
export function fetchReleaseOrderPage(params: TableApiParams): Promise<TablePage<ReleaseOrderRow>> {
  return apiClient
    .get<unknown>('/release-orders', { params })
    .then((body) => mapTablePage(body, mapReleaseOrderRow));
}

/** Fetches a single order by id and maps it to a ReleaseOrderRow. */
export async function fetchReleaseOrderRow(id: string): Promise<ReleaseOrderRow> {
  const order = await releaseOrdersService.findById(id);
  return mapReleaseOrderRow(asRecord(order));
}
