// src/modules/yard/services/yard-inventory-query.service.ts
import { Injectable } from '@nestjs/common';

import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import {
  ContainerInspectionResult,
  ContainerInspectionStatus,
  ContainerVisitStatus,
  InYardBookingStatus,
  OperationalHoldStatus,
  Prisma,
  TroubleCaseStatus,
  WorkInstructionStatus,
  YardMovementStatus,
} from '../../../generated/prisma/client';
import { settingNumber } from '../../settings/operational-settings';
import { WorkflowStageService } from '../../workflow/services/workflow-stage.service';
import type { WorkflowAnnotation } from '../../workflow/types/workflow-dto.types';
import type { QueryYardInventoryDto } from '../dto/query-yard-inventory.dto';
import { classifyInventoryRow, compareInventoryRows, computeDwellDays } from '../inventory/yard-inventory-status';
import type {
  YardInventoryHold,
  YardInventoryLocation,
  YardInventoryResponse,
  YardInventoryRow,
  YardInventoryRowStatus,
  YardInventorySummary,
} from '../inventory/yard-inventory.types';
import { findInspectionHoldResolutions } from '../utils/inspection-hold-resolution.util';
import { buildOccupancyMap, countOccupiedSlots } from '../utils/yard-footprint.util';
import { YardFootprintService } from './yard-footprint.service';

const OPEN_INSPECTION_STATUSES = [ContainerInspectionStatus.PENDING, ContainerInspectionStatus.IN_PROGRESS];
const OPEN_MOVEMENT_STATUSES = [YardMovementStatus.PENDING, YardMovementStatus.IN_PROGRESS];
const OPEN_BOOKING_STATUSES = [InYardBookingStatus.PENDING, InYardBookingStatus.IN_PROGRESS];
const OPEN_WORK_INSTRUCTION_STATUSES = [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS];

/** Pha 1: ch\u1ec9 nh\u1eefng g\u00ec c\u1ea7n \u0111\u1ec3 ph\u00e2n lo\u1ea1i, l\u1ecdc, s\u1eafp x\u1ebfp v\u00e0 t\u00ednh summary. */
const INVENTORY_LIGHT_SELECT = {
  id: true,
  gateInAt: true,
  repairStatus: true,
  container: { select: { containerNumber: true } },
  locationLogs: {
    where: { endedAt: null },
    orderBy: { startedAt: 'desc' },
    take: 1,
    select: {
      startedAt: true,
      yardSlot: {
        select: {
          id: true,
          bayNo: true,
          rowNo: true,
          tierNo: true,
          slotCode: true,
          yardBlock: { select: { blockCode: true, zoneId: true } },
        },
      },
    },
  },
  _count: {
    select: {
      operationalHolds: { where: { status: OperationalHoldStatus.ACTIVE } },
      inspections: { where: { status: { in: OPEN_INSPECTION_STATUSES } } },
      yardMovements: { where: { status: { in: OPEN_MOVEMENT_STATUSES } } },
      inYardBookings: { where: { status: { in: OPEN_BOOKING_STATUSES } } },
      workInstructions: { where: { status: { in: OPEN_WORK_INSTRUCTION_STATUSES } } },
      troubleCases: { where: { status: TroubleCaseStatus.OPEN } },
    },
  },
} satisfies Prisma.ContainerVisitSelect;

/** Pha 2: chi ti\u1ebft cho c\u00e1c d\u00f2ng c\u1ee7a trang. C\u00f3 \u0111\u1ee7 tr\u01b0\u1eddng m\u00e0 WorkflowVisitLike y\u00eau c\u1ea7u. */
const INVENTORY_DETAIL_SELECT = {
  id: true,
  state: true,
  category: true,
  createdAt: true,
  repairStatus: true,
  priorityFlag: true,
  fullEmptyStatus: true,
  container: { select: { containerNumber: true, isoCode: true, size: true, type: true } },
  shippingLine: { select: { id: true, scacCode: true, name: true } },
  consignee: { select: { id: true, name: true } },
  operationalHolds: {
    where: { status: OperationalHoldStatus.ACTIVE },
    orderBy: { placedAt: 'asc' },
    select: { id: true, holdType: true, reason: true },
  },
  inspections: {
    where: { status: { in: OPEN_INSPECTION_STATUSES } },
    orderBy: { createdAt: 'asc' },
    take: 1,
    select: { id: true, status: true },
  },
  yardMovements: {
    where: { status: { in: OPEN_MOVEMENT_STATUSES } },
    orderBy: { createdAt: 'asc' },
    take: 1,
    select: { id: true, status: true, toSlot: { select: { slotCode: true } } },
  },
} satisfies Prisma.ContainerVisitSelect;

type InventoryLightVisit = Prisma.ContainerVisitGetPayload<{ select: typeof INVENTORY_LIGHT_SELECT }>;
type InventoryDetailVisit = Prisma.ContainerVisitGetPayload<{ select: typeof INVENTORY_DETAIL_SELECT }>;

interface InventoryBaseRow {
  visitId: string;
  containerNumber: string;
  location: YardInventoryLocation | null;
  gateInAt: Date | null;
  dwellDays: number;
  isOverstay: boolean;
  pendingWorkCount: number;
  hasOpenTroubleCase: boolean;
  inspectionHolds: YardInventoryHold[];
  rowStatus: YardInventoryRowStatus;
}

/**
 * Truy v\u1ea5n l\u01b0\u1edbi T\u1ed3n b\u00e3i (ch\u1ec9 \u0111\u1ecdc, kh\u00f4ng audit).
 *
 * Pha 1 t\u1ea3i b\u1ea3n ghi g\u1ecdn c\u1ee7a to\u00e0n b\u1ed9 container IN_YARD trong ICD. T\u1eeb \u0111\u00f3 t\u00ednh tr\u1ea1ng th\u00e1i,
 * summary (kh\u00f4ng ph\u1ee5 thu\u1ed9c b\u1ed9 l\u1ecdc), r\u1ed3i l\u1ecdc, s\u1eafp x\u1ebfp v\u00e0 c\u1eaft trang trong b\u1ed9 nh\u1edb. Pha 2 ch\u1ec9
 * t\u1ea3i chi ti\u1ebft v\u00e0 workflow stage cho c\u00e1c d\u00f2ng c\u1ee7a trang.
 *
 * Gi\u1edbi h\u1ea1n \u0111\u00e3 bi\u1ebft: pha 1 t\u1ea3i to\u00e0n b\u1ed9 IN_YARD. N\u1ebfu m\u1ed9t ICD v\u01b0\u1ee3t kho\u1ea3ng 5.000 container
 * trong b\u00e3i, n\u00ean chuy\u1ec3n l\u1ecdc v\u00e0 s\u1eafp x\u1ebfp xu\u1ed1ng SQL.
 */
@Injectable()
export class YardInventoryQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowStageService: WorkflowStageService,
    private readonly footprintService: YardFootprintService,
  ) {}

  async listInventory(
    query: QueryYardInventoryDto,
    actor: AuthenticatedUser,
    now: Date = new Date(),
  ): Promise<YardInventoryResponse> {
    const icdId = actor.icdId;
    const visits = await this.prisma.containerVisit.findMany({
      where: { icdId, state: ContainerVisitStatus.IN_YARD },
      select: INVENTORY_LIGHT_SELECT,
    });
    const visitIds = visits.map((visit) => visit.id);

    const [holdInspections, resolutions, capacity, freeDaysSetting, footprintSnapshot] = await Promise.all([
      this.prisma.containerInspection.findMany({
        where: {
          containerVisitId: { in: visitIds },
          status: ContainerInspectionStatus.COMPLETED,
          result: ContainerInspectionResult.HOLD,
        },
        select: { id: true, containerVisitId: true, notes: true },
      }),
      findInspectionHoldResolutions(this.prisma, visitIds),
      this.prisma.yardSlot.count({
        where: { operational: true, yardBlock: { icdId, operational: true } },
      }),
      this.prisma.icdSetting.findUnique({
        where: { icdId_key: { icdId, key: 'BILLING_FREE_STORAGE_DAYS' } },
        select: { value: true },
      }),
      this.footprintService.loadSnapshot(this.prisma, icdId),
    ]);

    const freeDaysLimit = settingNumber('BILLING_FREE_STORAGE_DAYS', freeDaysSetting?.value);
    const inspectionHoldsByVisit = groupUnresolvedInspectionHolds(holdInspections, resolutions);
    const rows = visits.map((visit) =>
      toBaseRow(visit, inspectionHoldsByVisit.get(visit.id) ?? [], freeDaysLimit, now),
    );
    // occupied = số Ô đang bị chiếm (ô neo + ô bị 40/45ft phủ), không phải số container.
    const occupiedSlotCount = countOccupiedSlots(buildOccupancyMap(footprintSnapshot.slots, footprintSnapshot.placements));
    const summary = summarize(rows, capacity, occupiedSlotCount);

    const sortBy = query.sortBy ?? 'dwellDays';
    const sortOrder = query.sortOrder ?? 'desc';
    const filtered = filterRows(rows, query).sort((a, b) => compareInventoryRows(a, b, sortBy, sortOrder));
    const start = (query.page - 1) * query.pageSize;
    const pageRows = filtered.slice(start, start + query.pageSize);

    return {
      items: await this.loadPageItems(icdId, pageRows, freeDaysLimit),
      meta: getPaginationMeta(query.page, query.pageSize, filtered.length),
      summary,
    };
  }

  private async loadPageItems(
    icdId: string,
    pageRows: InventoryBaseRow[],
    freeDaysLimit: number,
  ): Promise<YardInventoryRow[]> {
    if (pageRows.length === 0) return [];

    const details = await this.prisma.containerVisit.findMany({
      where: { id: { in: pageRows.map((row) => row.visitId) }, icdId },
      select: INVENTORY_DETAIL_SELECT,
    });
    const annotated = await this.workflowStageService.annotateVisits(icdId, details);
    const detailsById = new Map(annotated.map((detail) => [detail.id, detail]));

    return pageRows.flatMap((row) => {
      const detail = detailsById.get(row.visitId);
      return detail ? [toInventoryRow(row, detail, freeDaysLimit)] : [];
    });
  }
}

function groupUnresolvedInspectionHolds(
  inspections: Array<{ id: string; containerVisitId: string; notes: string | null }>,
  resolutions: ReadonlyMap<string, unknown>,
): Map<string, YardInventoryHold[]> {
  const byVisit = new Map<string, YardInventoryHold[]>();
  for (const inspection of inspections) {
    if (resolutions.has(inspection.id)) continue;
    const holds = byVisit.get(inspection.containerVisitId) ?? [];
    holds.push({ id: inspection.id, source: 'INSPECTION', holdType: 'INSPECTION', reason: inspection.notes });
    byVisit.set(inspection.containerVisitId, holds);
  }
  return byVisit;
}

function toLocation(visit: InventoryLightVisit): YardInventoryLocation | null {
  const log = visit.locationLogs[0];
  if (!log) return null;
  return {
    slotId: log.yardSlot.id,
    blockCode: log.yardSlot.yardBlock.blockCode,
    zoneId: log.yardSlot.yardBlock.zoneId,
    bayNo: log.yardSlot.bayNo,
    rowNo: log.yardSlot.rowNo,
    tierNo: log.yardSlot.tierNo,
    slotCode: log.yardSlot.slotCode,
    since: log.startedAt,
  };
}

function toBaseRow(
  visit: InventoryLightVisit,
  inspectionHolds: YardInventoryHold[],
  freeDaysLimit: number,
  now: Date,
): InventoryBaseRow {
  const counts = visit._count;
  const location = toLocation(visit);
  const dwellDays = computeDwellDays(visit.gateInAt, now);
  return {
    visitId: visit.id,
    containerNumber: visit.container.containerNumber,
    location,
    gateInAt: visit.gateInAt,
    dwellDays,
    isOverstay: dwellDays > freeDaysLimit,
    pendingWorkCount: counts.yardMovements + counts.inspections + counts.inYardBookings + counts.workInstructions,
    hasOpenTroubleCase: counts.troubleCases > 0,
    inspectionHolds,
    rowStatus: classifyInventoryRow({
      activeHoldCount: counts.operationalHolds + inspectionHolds.length,
      openTroubleCaseCount: counts.troubleCases,
      hasLocation: location !== null,
      openInspectionCount: counts.inspections,
      repairStatus: visit.repairStatus,
      pendingMovementCount: counts.yardMovements,
    }),
  };
}

function summarize(rows: InventoryBaseRow[], capacity: number, occupiedSlotCount: number): YardInventorySummary {
  return {
    inYard: rows.length,
    capacity,
    occupied: occupiedSlotCount,
    utilizationPct: capacity > 0 ? Math.round((occupiedSlotCount / capacity) * 100) : 0,
    onHold: rows.filter((row) => row.rowStatus === 'HOLD').length,
    overstay: rows.filter((row) => row.isOverstay).length,
    awaitingSlot: rows.filter((row) => row.rowStatus === 'AWAITING_SLOT').length,
    pendingTasks: rows.reduce((total, row) => total + row.pendingWorkCount, 0),
  };
}

function filterRows(rows: InventoryBaseRow[], query: QueryYardInventoryDto): InventoryBaseRow[] {
  const search = query.search?.replace(/\s+/g, '').toUpperCase();
  return rows.filter((row) => {
    if (search && !row.containerNumber.toUpperCase().includes(search)) return false;
    if (query.blockCode && row.location?.blockCode !== query.blockCode) return false;
    if (query.zoneId && row.location?.zoneId !== query.zoneId) return false;
    if (query.status && row.rowStatus !== query.status) return false;
    if (query.overstay !== undefined && row.isOverstay !== query.overstay) return false;
    return true;
  });
}

function toInventoryRow(
  row: InventoryBaseRow,
  detail: InventoryDetailVisit & WorkflowAnnotation,
  freeDaysLimit: number,
): YardInventoryRow {
  const inspection = detail.inspections[0];
  const movement = detail.yardMovements[0];
  const operationalHolds: YardInventoryHold[] = detail.operationalHolds.map((hold) => ({
    id: hold.id,
    source: 'OPERATIONAL',
    holdType: hold.holdType,
    reason: hold.reason,
  }));

  return {
    visitId: row.visitId,
    containerNumber: row.containerNumber,
    isoCode: detail.container.isoCode,
    size: detail.container.size,
    type: detail.container.type,
    fullEmptyStatus: detail.fullEmptyStatus,
    category: detail.category,
    shippingLine: detail.shippingLine,
    consignee: detail.consignee,
    location: row.location,
    gateInAt: row.gateInAt,
    dwellDays: row.dwellDays,
    freeDaysLimit,
    isOverstay: row.isOverstay,
    holds: [...operationalHolds, ...row.inspectionHolds],
    openInspection: inspection ? { id: inspection.id, status: inspection.status } : null,
    repairStatus: detail.repairStatus,
    pendingMovement: movement
      ? { id: movement.id, status: movement.status, toSlotCode: movement.toSlot.slotCode }
      : null,
    pendingWorkCount: row.pendingWorkCount,
    hasOpenTroubleCase: row.hasOpenTroubleCase,
    workflowStage: detail.workflowStage,
    priorityFlag: detail.priorityFlag,
    rowStatus: row.rowStatus,
  };
}
