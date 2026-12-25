import { gatePassStatusMessage } from '../lib/gate-pass';
import type { GatePass } from '../types';

const labels: Record<string, string> = {
  CONTAINER_NOT_IN_YARD: 'Container không ở trạng thái trong bãi.',
  NO_YARD_POSITION: 'Container chưa có vị trí trong bãi.',
  NO_BILLING: 'Chưa có hồ sơ tính phí.',
  BILLING_INCOMPLETE: 'Thanh toán chưa hoàn tất.',
  BILLING_CONFIGURATION_MISSING: 'Chưa đủ cấu hình biểu phí.',
  UNBILLED_SERVICES: 'Còn dịch vụ chưa được tính phí.',
  ACTIVE_YARD_OPERATION: 'Còn tác nghiệp bãi đang thực hiện.',
  INSPECTION_HOLD: 'Container đang bị giữ để kiểm định.',
  OPERATIONAL_HOLD: 'Container đang bị giữ theo nghiệp vụ.',
  REPAIR_PENDING: 'Container hỏng chưa sửa xong.',
  RELEASE_ORDER_MISSING: 'Chưa có lệnh xuất hàng hợp lệ.',
  OUTBOUND_APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe ra còn hiệu lực.',
};
export const readinessLabel = (code: string) => labels[code] ?? code;

/** Why a scanned pass may not leave: the pass itself first, then what the container still lacks. */
export function gateOutBlockedMessage(blockers: string[], status: GatePass['status']): string {
  const reason =
    status !== 'ACTIVE'
      ? gatePassStatusMessage(status)
      : blockers.map(readinessLabel).join(' ') || 'Container không ở trạng thái chờ ra cổng.';
  return `Chưa đủ điều kiện xuất cổng: ${reason}`;
}
