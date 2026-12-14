// src/modules/yard/inventory/yard-inventory-status.ts
import type { PaginationSortOrder } from '../../../common/dto/pagination-query.dto';
import { ContainerRepairStatus } from '../../../generated/prisma/client';
import type { YardInventoryRowStatus, YardInventorySortField } from './yard-inventory.types';

export const DAY_MS = 86_400_000;

const UNFINISHED_REPAIR_STATUSES: ReadonlySet<ContainerRepairStatus> = new Set([
  ContainerRepairStatus.PENDING,
  ContainerRepairStatus.IN_PROGRESS,
]);

export interface InventoryClassificationInput {
  /** Hold vận hành ACTIVE + Hold kiểm định chưa giải phóng. */
  activeHoldCount: number;
  openTroubleCaseCount: number;
  hasLocation: boolean;
  openInspectionCount: number;
  repairStatus: ContainerRepairStatus | null;
  pendingMovementCount: number;
}

/** Xét theo thứ tự HOLD → AWAITING_SLOT → ATTENTION → READY; dừng ở luật đầu tiên đúng. */
export function classifyInventoryRow(input: InventoryClassificationInput): YardInventoryRowStatus {
  if (input.activeHoldCount > 0 || input.openTroubleCaseCount > 0) return 'HOLD';
  if (!input.hasLocation) return 'AWAITING_SLOT';
  const repairUnfinished = input.repairStatus !== null && UNFINISHED_REPAIR_STATUSES.has(input.repairStatus);
  if (input.openInspectionCount > 0 || input.pendingMovementCount > 0 || repairUnfinished) return 'ATTENTION';
  return 'READY';
}

/** Cùng công thức với ReportSummaryService: số ngày tròn kể từ gate-in. */
export function computeDwellDays(gateInAt: Date | null, now: Date): number {
  if (!gateInAt) return 0;
  return Math.floor((now.getTime() - gateInAt.getTime()) / DAY_MS);
}

export interface InventorySortable {
  containerNumber: string;
  dwellDays: number;
  location: { blockCode: string; bayNo: string; rowNo: string; tierNo: string } | null;
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function compareLocations(
  a: NonNullable<InventorySortable['location']>,
  b: NonNullable<InventorySortable['location']>,
): number {
  return (
    collator.compare(a.blockCode, b.blockCode) ||
    collator.compare(a.bayNo, b.bayNo) ||
    collator.compare(a.rowNo, b.rowNo) ||
    collator.compare(a.tierNo, b.tierNo)
  );
}

/**
 * - `location`: dòng chờ xếp vị trí luôn ở cuối, bất kể chiều sắp xếp.
 * - Hoà thì so số container tăng dần (trừ khi đang sắp theo số container).
 */
export function compareInventoryRows(
  a: InventorySortable,
  b: InventorySortable,
  sortBy: YardInventorySortField,
  sortOrder: PaginationSortOrder,
): number {
  const direction = sortOrder === 'asc' ? 1 : -1;
  const byContainer = collator.compare(a.containerNumber, b.containerNumber);

  if (sortBy === 'containerNumber') return direction * byContainer;

  if (sortBy === 'location') {
    if (a.location && b.location) return direction * compareLocations(a.location, b.location) || byContainer;
    if (a.location) return -1;
    if (b.location) return 1;
    return byContainer;
  }

  return direction * (a.dwellDays - b.dwellDays) || byContainer;
}
