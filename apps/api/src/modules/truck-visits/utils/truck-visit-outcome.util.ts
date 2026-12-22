import { ContainerVisitStatus } from '../../../generated/prisma/client';

/** Trạng thái chứng tỏ container đã qua Gate-in (kể cả đã cấp phiếu ra / đã ra khỏi ICD). */
const GATED_IN_STATES: ReadonlySet<ContainerVisitStatus> = new Set([
  ContainerVisitStatus.IN_YARD,
  ContainerVisitStatus.GATE_PASS_ISSUED,
  ContainerVisitStatus.EXITED,
]);

export type TruckVisitOutcome = 'COMPLETE' | 'CANCEL';

/**
 * Kết cục của một chuyến xe Gate-in theo trạng thái các container trong chuyến:
 * - `CANCEL`: mọi container đều đã bị hủy — chuyến không còn việc gì để làm.
 * - `COMPLETE`: không còn container nào chờ Gate-in (container bị hủy không giữ chuyến lại).
 * - `null`: còn container chờ Gate-in, hoặc chuyến không có container.
 */
export function resolveTruckVisitOutcome(
  states: readonly ContainerVisitStatus[],
): TruckVisitOutcome | null {
  if (states.length === 0) return null;
  if (states.every((state) => state === ContainerVisitStatus.CANCELLED)) return 'CANCEL';
  if (
    states.every((state) => state === ContainerVisitStatus.CANCELLED || GATED_IN_STATES.has(state))
  ) {
    return 'COMPLETE';
  }
  return null;
}
