// src/modules/yard/inventory/yard-inventory.types.ts
import type { PaginationMeta } from '../../../common/dto/pagination-query.dto';
import type {
  ContainerCategory,
  ContainerInspectionStatus,
  ContainerRepairStatus,
  ContainerSize,
  ContainerType,
  FullEmptyStatus,
  OperationalHoldType,
  YardMovementStatus,
} from '../../../generated/prisma/client';
import type { WorkflowStage } from '../../workflow/utils/workflow-stage.util';

export const YARD_INVENTORY_ROW_STATUSES = ['HOLD', 'ATTENTION', 'READY', 'AWAITING_SLOT'] as const;
export type YardInventoryRowStatus = (typeof YARD_INVENTORY_ROW_STATUSES)[number];

export const YARD_INVENTORY_SORT_FIELDS = ['dwellDays', 'location', 'containerNumber'] as const;
export type YardInventorySortField = (typeof YARD_INVENTORY_SORT_FIELDS)[number];

export interface YardInventoryLocation {
  slotId: string;
  blockCode: string;
  zoneId: string | null;
  bayNo: string;
  rowNo: string;
  tierNo: string;
  slotCode: string | null;
  /** ContainerLocationLog.startedAt; JSON hoá thành chuỗi ISO. */
  since: Date;
}

export interface YardInventoryHold {
  id: string;
  source: 'OPERATIONAL' | 'INSPECTION';
  holdType: OperationalHoldType | 'INSPECTION';
  reason: string | null;
}

export interface YardInventoryRow {
  visitId: string;
  containerNumber: string;
  isoCode: string;
  size: ContainerSize;
  type: ContainerType;
  fullEmptyStatus: FullEmptyStatus;
  category: ContainerCategory;
  shippingLine: { id: string; scacCode: string; name: string } | null;
  consignee: { id: string; name: string } | null;
  /** null = container chưa có vị trí (chờ xếp). */
  location: YardInventoryLocation | null;
  gateInAt: Date | null;
  dwellDays: number;
  freeDaysLimit: number;
  isOverstay: boolean;
  holds: YardInventoryHold[];
  /** Trên thực tế chỉ PENDING hoặc IN_PROGRESS. */
  openInspection: { id: string; status: ContainerInspectionStatus } | null;
  repairStatus: ContainerRepairStatus | null;
  /** Trên thực tế chỉ PENDING hoặc IN_PROGRESS. */
  pendingMovement: { id: string; status: YardMovementStatus; toSlotCode: string | null } | null;
  pendingWorkCount: number;
  hasOpenTroubleCase: boolean;
  workflowStage: WorkflowStage | null;
  priorityFlag: boolean;
  rowStatus: YardInventoryRowStatus;
}

export interface YardInventorySummary {
  inYard: number;
  capacity: number;
  occupied: number;
  utilizationPct: number;
  onHold: number;
  overstay: number;
  awaitingSlot: number;
  pendingTasks: number;
}

export interface YardInventoryResponse {
  items: YardInventoryRow[];
  meta: PaginationMeta;
  summary: YardInventorySummary;
}
