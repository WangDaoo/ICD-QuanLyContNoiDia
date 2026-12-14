import { apiClient } from './client';
import { responseRecord } from './dto';
import { unwrapPage } from '../mappers/api-response.mapper';
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapTruckAppointmentRow, type TruckAppointmentRow } from '../mappers/truck-appointment-row.mapper';

export type AppointmentStatus = 'BOOKED' | 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED';
export type AppointmentDirection = 'IN' | 'OUT';

export interface TruckAppointmentQueryParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  dateFrom?: string;
  dateTo?: string;
  transporterId?: string;
  status?: AppointmentStatus;
  direction?: AppointmentDirection;
}

export interface CreateTruckAppointmentPayload {
  slotStart: string;
  slotEnd: string;
  transporterId?: string;
  plateNumber?: string;
  containerNumber?: string;
  notes?: string;
  direction?: AppointmentDirection;
  releaseOrderId?: string;
}

export const truckAppointmentsService = {
  async list(params?: TruckAppointmentQueryParams) {
    return unwrapPage(await apiClient.get<unknown>('/truck-appointments', { params }));
  },

  async getById(id: string) {
    return responseRecord(await apiClient.get<unknown>(`/truck-appointments/${id}`));
  },

  async create(payload: CreateTruckAppointmentPayload) {
    return responseRecord(await apiClient.post<unknown>('/truck-appointments', payload));
  },

  async confirm(id: string) {
    return responseRecord(await apiClient.request<unknown>({ method: 'PUT', url: `/truck-appointments/${id}/confirm`, data: {} }));
  },

  async checkIn(id: string) {
    return responseRecord(await apiClient.request<unknown>({ method: 'PUT', url: `/truck-appointments/${id}/check-in`, data: {} }));
  },

  async cancel(id: string) {
    return responseRecord(await apiClient.delete<unknown>(`/truck-appointments/${id}`));
  },
};

/** One page of the gate-scheduling table: `{ data, meta: { …, statusCounts } }` from `GET /truck-appointments`. */
export function fetchTruckAppointmentPage(params: TableApiParams): Promise<TablePage<TruckAppointmentRow>> {
  return apiClient
    .get<unknown>('/truck-appointments', { params })
    .then((body) => mapTablePage(body, mapTruckAppointmentRow));
}
