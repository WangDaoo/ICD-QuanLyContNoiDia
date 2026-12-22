import type { WorkQueueTask } from '../../../navigation/types';

export type ApiWorkQueueItem = {
  id: string;
  type: string;
  entityId: string;
  entityType: string;
  containerNo?: string;
  title?: string;
  description?: string;
  urgency: string;
  status?: string;
  dueAt?: string;
  minutesRemaining?: number;
  metadata?: { containerVisitId?: string; licensePlate?: string };
};

/** A duration in minutes as operators read it: "45 phút", "2 giờ 5 phút", "8 ngày 11 giờ". */
function formatDurationMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const rest = total % 60;
  if (days > 0) return hours > 0 ? `${days} ngày ${hours} giờ` : `${days} ngày`;
  if (hours > 0) return rest > 0 ? `${hours} giờ ${rest} phút` : `${hours} giờ`;
  return `${rest} phút`;
}

export function mapWorkQueueItem(item: ApiWorkQueueItem): WorkQueueTask | null {
  const types = ['GATE_IN', 'GATE_OUT', 'YARD_ASSIGN', 'YARD_OPERATIONS', 'BILLING', 'HANDOVER_REVIEW'];
  if (!types.includes(item.type)) return null;
  const operationType = item.entityType === 'YARD_MOVEMENT' ? 'MOVEMENT'
    : item.entityType === 'CONTAINER_INSPECTION' ? 'INSPECTION'
    : item.entityType === 'IN_YARD_BOOKING' ? 'BOOKING' : undefined;
  return {
    entityId: item.entityId,
    visitId: item.metadata?.containerVisitId ?? (item.entityType === 'CONTAINER_VISIT' ? item.entityId : undefined),
    type: item.type as WorkQueueTask['type'],
    operationType,
    containerNo: item.containerNo,
    licensePlate: item.metadata?.licensePlate,
    title: item.title,
    subtitle: item.description,
    urgency: (['OVERDUE', 'CRITICAL', 'HIGH', 'MEDIUM', 'NORMAL'].includes(item.urgency) ? item.urgency as WorkQueueTask['urgency'] : 'NORMAL'),
    status: (['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(item.status ?? '') ? item.status as WorkQueueTask['status'] : 'PENDING'),
    timeInfo: typeof item.minutesRemaining === 'number' ? (item.minutesRemaining < 0 ? `Quá hạn ${formatDurationMinutes(Math.abs(item.minutesRemaining))}` : `Còn ${formatDurationMinutes(item.minutesRemaining)}`) : undefined,
  };
}
