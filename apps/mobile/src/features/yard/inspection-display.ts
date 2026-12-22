import type { StatusVariant } from '../../components/StatusBadge';

type InspectionDisplay = {
  statusLabel: string;
  variant: StatusVariant;
  resultLabel?: string;
};

export function getInspectionDisplay(inspection: {
  status: string;
  result?: string | null;
  holdResolution?: { resolvedAt: string; resolvedById: string; resolvedByName?: string | null; reason: string } | null;
}): InspectionDisplay {
  switch (inspection.status) {
    case 'PENDING':
      return { statusLabel: 'Chờ giám định', variant: 'neutral' };
    case 'IN_PROGRESS':
      return { statusLabel: 'Đang giám định', variant: 'warning' };
    case 'CANCELLED':
      return { statusLabel: 'Đã hủy', variant: 'neutral' };
    case 'COMPLETED':
      switch (inspection.result) {
        case 'HOLD':
          if (inspection.holdResolution) return {
            statusLabel: 'Hoàn tất',
            variant: 'neutral',
            resultLabel: 'HOLD · Đã giải tỏa; giữ nguyên lịch sử kiểm định.',
          };
          return {
            statusLabel: 'Hoàn tất',
            variant: 'danger',
            resultLabel: 'HOLD · Giữ container để kiểm định, chặn xuất cổng.',
          };
        case 'FAIL':
          return {
            statusLabel: 'Hoàn tất',
            variant: 'danger',
            resultLabel: 'FAIL · Không đạt giám định.',
          };
        case 'PASS':
          return {
            statusLabel: 'Hoàn tất',
            variant: 'success',
            resultLabel: 'PASS · Đạt giám định.',
          };
        default:
          return {
            statusLabel: 'Hoàn tất',
            variant: 'neutral',
            resultLabel: inspection.result || undefined,
          };
      }
    default:
      return { statusLabel: inspection.status, variant: 'neutral' };
  }
}
