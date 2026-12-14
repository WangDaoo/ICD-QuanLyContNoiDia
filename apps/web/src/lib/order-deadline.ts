// apps/web/src/lib/order-deadline.ts
import { vietnamDateTimeToIso } from './time';

/**
 * Trả true khi deadline hợp lệ, đã qua `now`, và `status` nằm trong `activeStatuses`.
 * @param deadline  Chuỗi ISO từ API (ví dụ expiresAt, validUntil); null/undefined → false.
 * @param activeStatuses  Danh sách trạng thái được coi là "còn hiệu lực".
 * @param now  Mốc so sánh, mặc định Date.now().
 */
export function isOverdue(
  status: string,
  deadline: string | null | undefined,
  activeStatuses: readonly string[],
  now: number = Date.now(),
): boolean {
  if (!deadline) return false;
  const ts = Date.parse(deadline);
  if (!Number.isFinite(ts)) return false;
  return ts <= now && activeStatuses.includes(status);
}

/**
 * Kiểm tra ô datetime-local (giờ Việt Nam) có phải thời điểm trong tương lai không.
 * @param value  Giá trị từ input[type=datetime-local], định dạng `YYYY-MM-DDTHH:mm`.
 * @param now    Mốc so sánh, mặc định Date.now().
 * @returns  null nếu hợp lệ; chuỗi lỗi nếu không.
 */
export function futureDateTimeError(value: string, now: number = Date.now()): string | null {
  const iso = vietnamDateTimeToIso(value);
  if (iso === null) return 'Thời điểm không hợp lệ.';
  if (Date.parse(iso) <= now) return 'Thời điểm phải sau hiện tại.';
  return null;
}
