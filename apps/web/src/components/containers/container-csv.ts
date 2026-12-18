import { formatVietnamDateTime } from '../../lib/time';
import { workflowStageLabel } from '../../services/workflow';
import type { ContainerState, ContainerVisit } from '../../types';
import { toCsv, type CsvColumn } from '../data-table/csv';

export const CONTAINER_STATE_LABELS: Record<ContainerState, string> = {
  PENDING: 'Chờ tiếp nhận',
  AUTHORIZED: 'Đã duyệt',
  IN_YARD: 'Đang ở bãi',
  IN_STRIPPING: 'Đang rút hàng',
  STRIPPED: 'Đã rút hàng',
  UNDER_INSPECTION: 'Đang kiểm định',
  GATE_PASS_ISSUED: 'Đã cấp phiếu',
  EXITED: 'Đã ra cổng',
  CANCELLED: 'Đã hủy',
};

const CONTAINER_CSV_COLUMNS: readonly CsvColumn<ContainerVisit>[] = [
  { header: 'Số container', csv: (visit) => visit.containerNumber },
  { header: 'Loại', csv: (visit) => visit.containerType },
  { header: 'Chủ hàng', csv: (visit) => visit.consigneeName },
  { header: 'Hãng tàu', csv: (visit) => visit.shippingLine },
  { header: 'Manifest', csv: (visit) => visit.manifestNo },
  { header: 'MBL', csv: (visit) => visit.mblNumber },
  { header: 'HBL', csv: (visit) => visit.hblNumber },
  { header: 'Vị trí bãi', csv: (visit) => visit.currentLocation ?? '' },
  { header: 'Trạng thái', csv: (visit) => CONTAINER_STATE_LABELS[visit.state] ?? visit.state },
  { header: 'Giai đoạn luồng', csv: (visit) => workflowStageLabel(visit.workflowStage) ?? '' },
  { header: 'Vào cổng', csv: (visit) => formatVietnamDateTime(visit.gateInAt) },
  { header: 'Ra cổng', csv: (visit) => formatVietnamDateTime(visit.gateOutAt) },
];

/** Container visits are fully loaded in AppContext, so they are exported client-side (no server export route exists). */
export function containerVisitsCsv(visits: readonly ContainerVisit[]): string {
  return toCsv(CONTAINER_CSV_COLUMNS, visits);
}
