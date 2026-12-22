import type { Invoice, ServiceOrder, TariffStatus } from '../types';

// Nhãn tiếng Việt cho mã trạng thái và đơn vị tính của màn Tài chính; mã lạ hiển thị nguyên văn.

const INVOICE_STATUS: Record<Invoice['status'], string> = {
  UNPAID: 'Chưa thanh toán',
  PARTIALLY_PAID: 'Thanh toán một phần',
  PAID: 'Đã thanh toán',
  VOID: 'Đã hủy',
};

const SERVICE_ORDER_STATUS: Record<ServiceOrder['status'], string> = {
  DRAFT: 'Nháp',
  CONFIRMED: 'Đã xác nhận',
  INVOICED: 'Đã xuất hóa đơn',
  PAID: 'Đã thanh toán',
  CANCELLED: 'Đã hủy',
};

const TARIFF_STATUS: Record<TariffStatus, string> = {
  DRAFT: 'Nháp',
  ACTIVE: 'Đang áp dụng',
  RETIRED: 'Ngừng áp dụng',
};

const BILLING_UNIT: Record<string, string> = {
  CONTAINER: 'Container',
  DAY: 'Ngày',
  MOVE: 'Lượt',
};

const label = (labels: Record<string, string>, code: string) => labels[code] ?? code;

export const invoiceStatusLabel = (status: string) => label(INVOICE_STATUS, status);
export const serviceOrderStatusLabel = (status: string) => label(SERVICE_ORDER_STATUS, status);
export const tariffStatusLabel = (status: string) => label(TARIFF_STATUS, status);
export const billingUnitLabel = (unit: string) => label(BILLING_UNIT, unit);
