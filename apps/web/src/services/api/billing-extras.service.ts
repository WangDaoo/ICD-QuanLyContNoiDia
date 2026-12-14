import { apiClient } from './client';
import type { BillingLineItem, ProformaResult } from '@icd/shared-types';

export type { BillingLineItem, ProformaResult };

export interface VoidInvoicePayload {
  reason: string;
}

export const billingExtrasService = {
  /**
   * Tính phí dự kiến cho một container visit (không lưu).
   */
  async getProforma(containerVisitId: string): Promise<ProformaResult> {
    const res = await apiClient.get<{ data: ProformaResult }>('/billing/proforma', {
      params: { containerVisitId },
    });
    return (res as unknown as { data: ProformaResult }).data;
  },

  /**
   * Hủy một hóa đơn chưa thanh toán đầy đủ.
   */
  async voidInvoice(invoiceId: string, payload: VoidInvoicePayload) {
    const res = await apiClient.request<{ data: unknown }>({ method: 'PUT', url: `/invoices/${invoiceId}/void`, data: payload });
    return (res as unknown as { data: unknown }).data;
  },
};
