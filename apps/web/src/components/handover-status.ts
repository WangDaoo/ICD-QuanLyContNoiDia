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

const CONFIRMATION_LABELS: Record<string, string> = {
  PARTNER_ACCEPTED: 'Đối tác đã nhận lệnh',
  IN_TRANSIT: 'Đang vận chuyển',
  WAREHOUSE_RECEIVED: 'Kho đã nhận hàng',
  DELIVERY_FAILED: 'Giao thất bại',
  ICD_CONFIRMED: 'ICD đã nghiệm thu',
  DISPUTE: 'Ghi nhận tranh chấp',
};

/** Tên mốc xác nhận trong lịch sử bàn giao. */
export function handoverConfirmationLabel(type: string): string {
  return CONFIRMATION_LABELS[type] ?? type;
}

const RELOAD_TO_FOLLOW = 'Bấm "Tải lại dữ liệu" để cập nhật tiến trình.';
const CONFIRMED = 'ICD đã xác nhận hoàn tất bàn giao. Xem lịch sử xác nhận bên dưới.';

const NEXT_STEPS: Record<HandoverStatus, string> = {
  DRAFT: 'Bấm "Sẵn sàng Bàn giao" để khóa dữ liệu và chuyển lệnh cho đối tác.',
  READY_FOR_HANDOVER: `Chờ đối tác nhận lệnh trên hệ thống của họ. ${RELOAD_TO_FOLLOW}`,
  PARTNER_ACCEPTED: `Đối tác đã nhận lệnh, chờ xe khởi hành. ${RELOAD_TO_FOLLOW}`,
  IN_TRANSIT: `Xe đang trên đường, chờ đối tác báo giao hàng và nộp biên bản giao nhận (POD). ${RELOAD_TO_FOLLOW}`,
  PARTNER_CONFIRMED: 'Đối tác báo đã giao kho. ICD kiểm tra biên nhận và xác nhận nghiệm thu.',
  ICD_CONFIRMED: CONFIRMED,
  COMPLETED: CONFIRMED,
  PARTNER_REJECTED: 'Đối tác từ chối lệnh. Gửi lại bằng "Sẵn sàng Bàn giao" hoặc hủy bàn giao.',
  DELIVERY_FAILED: 'Giao hàng không thành công. Cho phép giao lại, ghi nhận tranh chấp hoặc hủy bàn giao.',
  DISPUTED: 'Đang tranh chấp. Đối chiếu biên nhận với đối tác rồi nghiệm thu hoặc hủy bàn giao.',
  CANCELLED: 'Lệnh đã hủy. Có thể tạo lệnh bàn giao mới cho container này.',
};

/** Việc tiếp theo của lệnh bàn giao, viết cho người vận hành. */
export function handoverNextStep(status: string): string {
  return NEXT_STEPS[status as HandoverStatus] ?? '';
}

/**
 * Lệnh bàn giao cần mở khi đi từ một container: lệnh đang chạy trước, rồi mới đến lệnh đã hoàn tất.
 * Lệnh đã hủy không tính, vì container đó được phép lập lệnh mới.
 * `created` là lệnh vừa lập ở đây, có thể danh sách chưa kịp tải lại để có nó.
 */
export function handoverForVisit<T extends { id: string; containerVisitId: string; status: string }>(
  handovers: readonly T[],
  visitId: string,
  created?: T | null,
): T | undefined {
  const known = created && !handovers.some((h) => h.id === created.id) ? [created, ...handovers] : handovers;
  const usable = known.filter((h) => h.containerVisitId === visitId && h.status !== 'CANCELLED');
  return usable.find((h) => h.status !== 'COMPLETED') ?? usable[0];
}

/** Container cần mở sau khi lập lệnh, khi màn hình đang đứng ở một lệnh hoặc container khác. */
export function visitToOpenAfterCreate(
  target: { handoverId?: string; visitId?: string },
  createdVisitId: string,
): string | undefined {
  if (!target.handoverId && !target.visitId) return undefined;
  return !target.handoverId && target.visitId === createdVisitId ? undefined : createdVisitId;
}
