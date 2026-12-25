const VIETNAM_TIME = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hourCycle: 'h23',
});

/** Time shown in task texts: "HH:mm dd/MM/yyyy" in Vietnam time. */
export function formatTaskTime(date: Date): string {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    VIETNAM_TIME.formatToParts(date).find((item) => item.type === type)?.value ?? '';
  return `${part('hour')}:${part('minute')} ${part('day')}/${part('month')}/${part('year')}`;
}

const WORK_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ thực hiện',
  IN_PROGRESS: 'Đang thực hiện',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};

export function workStatusLabel(status: string): string {
  return WORK_STATUS_LABELS[status] ?? status;
}

const CHECKPOINT_STAGE_LABELS: Record<string, string> = {
  GATE_IN: 'Vào cổng',
  GATE_PASS: 'Cấp phiếu ra',
  GATE_OUT: 'Ra cổng',
};

export function checkpointStageLabel(stage: string): string {
  return CHECKPOINT_STAGE_LABELS[stage] ?? stage;
}

const CHECKPOINT_CODE_LABELS: Record<string, string> = {
  APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe',
  APPOINTMENT_OUT_OF_WINDOW: 'Xe đến ngoài khung giờ hẹn',
  OPERATIONAL_HOLD: 'Container đang bị giữ',
  REPAIR_PENDING: 'Container hỏng chưa sửa xong',
  RELEASE_ORDER_MISSING: 'Chưa có lệnh xuất hàng hợp lệ',
  OUTBOUND_APPOINTMENT_MISSING: 'Chưa có lịch hẹn xe ra còn hiệu lực',
};

export function checkpointCodeLabel(code: string): string {
  return CHECKPOINT_CODE_LABELS[code] ?? code;
}
