import type { OperationalHold } from '../../types';
import { HOLD_LABEL } from '../trouble-gate/trouble-gate-table';

/** Tên loại lệnh giữ trên tab "Lệnh giữ" của chi tiết container. */
export function holdTypeLabel(type: OperationalHold['holdType']): string {
  return HOLD_LABEL[type] ?? type;
}

/** Lệnh giữ còn hiệu lực hay đã gỡ, cùng cách gọi với bảng điều khiển. */
export function holdStatusLabel(status: OperationalHold['status']): string {
  return status === 'ACTIVE' ? 'Đang giữ' : 'Đã gỡ';
}
