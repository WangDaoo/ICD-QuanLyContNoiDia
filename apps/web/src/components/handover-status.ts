import type { HandoverStatus } from '../types';

/** Tên trạng thái bàn giao hiển thị cho người vận hành (bộ lọc, nhãn trạng thái, chi tiết container). */
export const HANDOVER_STATUS_LABELS: Record<HandoverStatus, string> = {
  DRAFT: 'Nháp',
  READY_FOR_HANDOVER: 'Chờ đối tác nhận',
  PARTNER_ACCEPTED: 'Đối tác đã nhận',
  IN_TRANSIT: 'Đang vận chuyển',
  PARTNER_CONFIRMED: 'Chờ duyệt POD',
  ICD_CONFIRMED: 'Đã nghiệm thu',
  COMPLETED: 'Đã hoàn tất',
  PARTNER_REJECTED: 'Đối tác đã từ chối',
  DELIVERY_FAILED: 'Giao thất bại',
  DISPUTED: 'Đang tranh chấp',
  CANCELLED: 'Đã hủy',
};

export function handoverStatusLabel(status: string): string {
  return HANDOVER_STATUS_LABELS[status as HandoverStatus] ?? status;
}
