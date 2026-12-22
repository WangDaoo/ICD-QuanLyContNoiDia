const OUTBOX_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ gửi',
  PROCESSING: 'Đang gửi',
  SENT: 'Đã gửi',
  FAILED: 'Gửi lỗi',
  DEAD: 'Ngừng gửi lại',
};

const ACK_STATUS_LABELS: Record<string, string> = {
  ACCEPTED: 'Hãng tàu đã nhận',
  REJECTED: 'Hãng tàu từ chối',
  ERROR: 'Phản hồi lỗi',
  UNMATCHED: 'Không khớp tin gửi',
};

const ALERT_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Chưa xử lý',
  ACKNOWLEDGED: 'Đã ghi nhận',
  RESOLVED: 'Đã xử lý',
};

export function ediOutboxStatusLabel(status: string): string {
  return OUTBOX_STATUS_LABELS[status] ?? status;
}

export function ediAckStatusLabel(status: string): string {
  return ACK_STATUS_LABELS[status] ?? status;
}

export function ediAlertStatusLabel(status: string): string {
  return ALERT_STATUS_LABELS[status] ?? status;
}

export const EDI_MESSAGE_TYPES = ['CODECO_GATE_IN', 'CODECO_GATE_OUT', 'COREOR'] as const;

const MESSAGE_TYPE_LABELS: Record<string, string> = {
  CODECO_GATE_IN: 'CODECO vào cổng',
  CODECO_GATE_OUT: 'CODECO ra cổng',
  COREOR: 'COREOR lệnh xuất hàng',
};

export function ediMessageTypeLabel(messageType: string): string {
  return MESSAGE_TYPE_LABELS[messageType] ?? messageType;
}
