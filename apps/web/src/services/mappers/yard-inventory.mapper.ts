import type {
  YardInventoryHold,
  YardInventoryLocation,
  YardInventoryResponse,
  YardInventoryRow,
  YardInventoryRowStatus,
  YardInventoryWorkStatus,
} from '../../types';
import { toWorkflowStage } from '../workflow';
import {
  asBool,
  asEnum,
  asNumber,
  asOptionalString,
  asRecord,
  asRecords,
  asString,
  isRecord,
} from './api-response.mapper';

const SIZES: readonly YardInventoryRow['size'][] = ['SIZE_20', 'SIZE_40', 'SIZE_45'];
const TYPES: readonly YardInventoryRow['type'][] = ['DRY', 'REEFER', 'FLATRACK', 'OPENTOP', 'TANK'];
const FULL_EMPTY: readonly YardInventoryRow['fullEmptyStatus'][] = ['FULL', 'EMPTY', 'UNKNOWN', 'BOTH'];
const CATEGORIES: readonly YardInventoryRow['category'][] = ['IMPORT', 'EXPORT', 'STORAGE'];
const ROW_STATUSES: readonly YardInventoryRowStatus[] = ['HOLD', 'ATTENTION', 'READY', 'AWAITING_SLOT'];
const WORK_STATUSES: readonly YardInventoryWorkStatus[] = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const HOLD_SOURCES: readonly YardInventoryHold['source'][] = ['OPERATIONAL', 'INSPECTION'];
const HOLD_TYPES: readonly YardInventoryHold['holdType'][] = [
  'CUSTOMS',
  'SHIPPING_LINE',
  'DAMAGE',
  'SECURITY',
  'DOCUMENT',
  'OTHER',
  'INSPECTION',
];

function nullableString(value: unknown): string | null {
  return asOptionalString(value) ?? null;
}

function optionalWorkStatus(value: unknown): YardInventoryWorkStatus | null {
  return WORK_STATUSES.find((status) => status === value) ?? null;
}

function mapLocation(value: unknown): YardInventoryLocation | null {
  if (!isRecord(value)) return null;
  const slotId = asString(value.slotId);
  if (!slotId) return null;
  return {
    slotId,
    blockCode: asString(value.blockCode),
    zoneId: nullableString(value.zoneId),
    bayNo: asString(value.bayNo),
    rowNo: asString(value.rowNo),
    tierNo: asString(value.tierNo),
    slotCode: nullableString(value.slotCode),
    since: asString(value.since),
  };
}

function mapHold(value: Record<string, unknown>): YardInventoryHold {
  return {
    id: asString(value.id),
    source: asEnum(value.source, HOLD_SOURCES, 'OPERATIONAL'),
    holdType: asEnum(value.holdType, HOLD_TYPES, 'OTHER'),
    reason: nullableString(value.reason),
  };
}

export function mapYardInventoryRow(value: unknown): YardInventoryRow {
  const raw = asRecord(value);
  const shippingLine = asRecord(raw.shippingLine);
  const consignee = asRecord(raw.consignee);
  const inspection = asRecord(raw.openInspection);
  const movement = asRecord(raw.pendingMovement);
  return {
    visitId: asString(raw.visitId),
    containerNumber: asString(raw.containerNumber),
    isoCode: asString(raw.isoCode),
    size: asEnum(raw.size, SIZES, 'SIZE_20'),
    type: asEnum(raw.type, TYPES, 'DRY'),
    fullEmptyStatus: asEnum(raw.fullEmptyStatus, FULL_EMPTY, 'UNKNOWN'),
    category: asEnum(raw.category, CATEGORIES, 'STORAGE'),
    shippingLine: asString(shippingLine.id)
      ? {
          id: asString(shippingLine.id),
          scacCode: asString(shippingLine.scacCode),
          name: asString(shippingLine.name),
        }
      : null,
    consignee: asString(consignee.id)
      ? { id: asString(consignee.id), name: asString(consignee.name) }
      : null,
    location: mapLocation(raw.location),
    gateInAt: nullableString(raw.gateInAt),
    dwellDays: asNumber(raw.dwellDays),
    freeDaysLimit: asNumber(raw.freeDaysLimit),
    isOverstay: asBool(raw.isOverstay),
    holds: asRecords(raw.holds).map(mapHold),
    openInspection: asString(inspection.id)
      ? { id: asString(inspection.id), status: asEnum(inspection.status, WORK_STATUSES, 'PENDING') }
      : null,
    repairStatus: optionalWorkStatus(raw.repairStatus),
    pendingMovement: asString(movement.id)
      ? {
          id: asString(movement.id),
          status: asEnum(movement.status, WORK_STATUSES, 'PENDING'),
          toSlotCode: nullableString(movement.toSlotCode),
        }
      : null,
    pendingWorkCount: asNumber(raw.pendingWorkCount),
    hasOpenTroubleCase: asBool(raw.hasOpenTroubleCase),
    workflowStage: toWorkflowStage(raw.workflowStage),
    priorityFlag: asBool(raw.priorityFlag),
    rowStatus: asEnum(raw.rowStatus, ROW_STATUSES, 'ATTENTION'),
  };
}

export function mapYardInventoryResponse(value: unknown): YardInventoryResponse {
  const raw = asRecord(value);
  const items = asRecords(raw.items)
    .map(mapYardInventoryRow)
    .filter((row) => row.visitId !== '');
  const meta = asRecord(raw.meta);
  const summary = asRecord(raw.summary);
  return {
    items,
    meta: {
      page: asNumber(meta.page, 1),
      pageSize: asNumber(meta.pageSize, 50),
      total: asNumber(meta.total, items.length),
      totalPages: asNumber(meta.totalPages, 0),
    },
    summary: {
      inYard: asNumber(summary.inYard),
      capacity: asNumber(summary.capacity),
      occupied: asNumber(summary.occupied),
      utilizationPct: asNumber(summary.utilizationPct),
      onHold: asNumber(summary.onHold),
      overstay: asNumber(summary.overstay),
      awaitingSlot: asNumber(summary.awaitingSlot),
      pendingTasks: asNumber(summary.pendingTasks),
    },
  };
}

export interface YardZoneOption {
  id: string;
  name: string;
  code: string;
  colorHex?: string | null;
}

export function mapZoneOptions(value: unknown): YardZoneOption[] {
  const list = Array.isArray(value) ? value : asRecord(value).data;
  return asRecords(list)
    .map((zone) => ({
      id: asString(zone.id),
      name: asString(zone.name),
      code: asString(zone.code),
      colorHex: asOptionalString(zone.colorHex) ?? null,
    }))
    .filter((zone) => zone.id !== '');
}
