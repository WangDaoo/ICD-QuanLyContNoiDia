import { formatVietnamDateTime } from '../../lib/time';
import type { TaskType, TaskUrgency, WorkQueueTask } from '../../types';
import { toCsv, type CsvColumn } from '../data-table/csv';

export const WORK_QUEUE_URGENCY_LABELS: Record<TaskUrgency, string> = {
  OVERDUE: 'Quá hạn',
  HIGH: 'Ưu tiên cao',
  MEDIUM: 'Trung bình',
  NORMAL: 'Bình thường',
};

export const WORK_QUEUE_TYPE_LABELS: Record<TaskType, string> = {
  GATE_IN: 'Tiếp nhận vào cổng',
  YARD_ASSIGN: 'Xếp vị trí bãi',
  YARD_OPERATIONS: 'Tác nghiệp tại bãi',
  BILLING: 'Thu phí dịch vụ',
  GATE_OUT: 'Xác nhận ra cổng',
  HANDOVER_REVIEW: 'Duyệt bàn giao đối tác',
  REPAIR: 'Sửa chữa',
  RELEASE_ORDER: 'Lệnh giao hàng',
  TROUBLE_CASE: 'Duyệt sự cố chốt chặn',
};

const WORK_QUEUE_CSV_COLUMNS: readonly CsvColumn<WorkQueueTask>[] = [
  { header: 'Mức độ', csv: (task) => WORK_QUEUE_URGENCY_LABELS[task.urgency] ?? task.urgency },
  { header: 'Loại nghiệp vụ', csv: (task) => WORK_QUEUE_TYPE_LABELS[task.taskType] ?? task.taskType },
  { header: 'Container', csv: (task) => task.containerNumber },
  { header: 'Công việc', csv: (task) => task.title },
  { header: 'Chi tiết', csv: (task) => task.subtitle },
  { header: 'Vai trò phụ trách', csv: (task) => task.assignedRoles.join(' ') },
  { header: 'Hạn xử lý', csv: (task) => formatVietnamDateTime(task.deadline) },
  { header: 'Thời gian còn lại', csv: (task) => task.timeRemainingText },
];

/** The work queue is fully loaded in AppContext, so it is exported client-side (no server export route exists). */
export function workQueueCsv(tasks: readonly WorkQueueTask[]): string {
  return toCsv(WORK_QUEUE_CSV_COLUMNS, tasks);
}
