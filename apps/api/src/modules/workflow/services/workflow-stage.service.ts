import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../../database/prisma.service';
import {
  AppointmentDirection,
  AppointmentStatus,
  CheckpointStage,
  ContainerCategory,
  ContainerVisitStatus,
  GatePassStatus,
  Prisma,
  ReleaseOrderItemStatus,
  ReleaseOrderStatus,
  TroubleCaseStatus,
  WorkInstructionStatus,
} from '../../../generated/prisma/client';
import { CONTAINER_ERROR_CODES } from '../../containers/constants/container-error-codes.constants';
import { CHECKPOINT_CODES, type CheckpointCode } from '../constants/checkpoint-codes.constants';
import type { CheckpointResult, WorkflowSettings } from '../types/checkpoint.types';
import type {
  AppointmentSummaryDto,
  StageSummaryDto,
  TroubleCaseDto,
  UserRefDto,
  VisitCheckpointsDto,
  VisitWorkflowDto,
  WorkflowAnnotation,
  WorkflowVisitLike,
} from '../types/workflow-dto.types';
import { createEmptyStageCounts, deriveWorkflowStage } from '../utils/workflow-stage.util';
import { CheckpointService } from './checkpoint.service';
import { WorkflowSettingsService } from './workflow-settings.service';

const SUMMARY_BATCH_SIZE = 500;

const OPEN_WI_STATUSES = [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS];

const ACTIVE_OUT_APPOINTMENT_STATUSES = [
  AppointmentStatus.BOOKED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
];

/** Categories that must have an AUTHORIZED release order before a gate pass. */
const RELEASE_ORDER_CATEGORIES: ReadonlySet<ContainerCategory> = new Set([
  ContainerCategory.IMPORT,
  ContainerCategory.STORAGE,
]);

const STAGE_CODES: Record<CheckpointStage, CheckpointCode[]> = {
  [CheckpointStage.GATE_IN]: [CHECKPOINT_CODES.APPOINTMENT_MISSING],
  [CheckpointStage.GATE_PASS]: [
    CHECKPOINT_CODES.REPAIR_PENDING,
    CHECKPOINT_CODES.RELEASE_ORDER_MISSING,
    CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING,
  ],
  [CheckpointStage.GATE_OUT]: [CHECKPOINT_CODES.APPOINTMENT_MISSING],
};

/** Which checkpoint stages are already behind a visit and which one is in front of it. */
const STAGE_PLAN: Partial<Record<ContainerVisitStatus, { past: CheckpointStage[]; current: CheckpointStage | null }>> = {
  [ContainerVisitStatus.PENDING]: { past: [], current: CheckpointStage.GATE_IN },
  [ContainerVisitStatus.AUTHORIZED]: { past: [], current: CheckpointStage.GATE_IN },
  [ContainerVisitStatus.IN_YARD]: { past: [CheckpointStage.GATE_IN], current: CheckpointStage.GATE_PASS },
  [ContainerVisitStatus.GATE_PASS_ISSUED]: {
    past: [CheckpointStage.GATE_IN, CheckpointStage.GATE_PASS],
    current: CheckpointStage.GATE_OUT,
  },
  [ContainerVisitStatus.EXITED]: {
    past: [CheckpointStage.GATE_IN, CheckpointStage.GATE_PASS, CheckpointStage.GATE_OUT],
    current: null,
  },
};

const VISIT_LIKE_SELECT = {
  id: true,
  state: true,
  repairStatus: true,
  category: true,
  createdAt: true,
  container: { select: { containerNumber: true } },
} satisfies Prisma.ContainerVisitSelect;

type TroubleCaseRow = {
  id: string;
  containerVisitId: string;
  truckVisitId: string | null;
  stage: CheckpointStage;
  checkpointCode: string;
  overridable: boolean;
  detailJson: unknown;
  status: TroubleCaseStatus;
  openedAt: Date;
  openedById: string;
  overriddenAt: Date | null;
  overriddenById: string | null;
  overrideReason: string | null;
  resolvedAt: Date | null;
};

type AppointmentRow = {
  id: string;
  direction: AppointmentDirection;
  status: AppointmentStatus;
  slotStart: Date;
  slotEnd: Date;
  plateNumber: string | null;
  containerNumber: string | null;
  releaseOrderId: string | null;
};

type ReleaseOrderMatch = { releaseOrderId: string; containerVisitId: string | null; containerNumber: string | null };

function isExempt(settings: WorkflowSettings, createdAt: Date): boolean {
  return settings.enforcedSince !== null && createdAt < settings.enforcedSince;
}

function isRuleEnabled(settings: WorkflowSettings, stage: CheckpointStage, code: CheckpointCode): boolean {
  switch (code) {
    case CHECKPOINT_CODES.REPAIR_PENDING:
      return settings.requireRepair;
    case CHECKPOINT_CODES.RELEASE_ORDER_MISSING:
      return settings.requireReleaseOrder;
    case CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING:
      return settings.requireAppointmentOut;
    default:
      return stage === CheckpointStage.GATE_IN ? settings.requireAppointmentIn : settings.requireAppointmentOut;
  }
}

function matchesVisit(item: ReleaseOrderMatch, visit: WorkflowVisitLike): boolean {
  if (item.containerVisitId) {
    return item.containerVisitId === visit.id;
  }
  return item.containerNumber === visit.container.containerNumber;
}

function buildPastResults(
  stage: CheckpointStage,
  troubleRows: TroubleCaseRow[],
  settings: WorkflowSettings,
  visitCreatedAt: Date,
): CheckpointResult[] {
  return STAGE_CODES[stage].map((code): CheckpointResult => {
    const overriddenCase = troubleRows.find(
      (row) =>
        row.stage === stage &&
        row.overriddenAt !== null &&
        (row.checkpointCode === code ||
          (code === CHECKPOINT_CODES.APPOINTMENT_MISSING &&
            row.checkpointCode === CHECKPOINT_CODES.APPOINTMENT_OUT_OF_WINDOW)),
    );

    if (overriddenCase) {
      return {
        stage,
        code: overriddenCase.checkpointCode as CheckpointCode,
        status: 'OVERRIDDEN',
        message: 'Quản lý đã duyệt vượt chốt.',
        overridable: true,
        troubleCaseId: overriddenCase.id,
      };
    }

    if (isExempt(settings, visitCreatedAt) || !isRuleEnabled(settings, stage, code)) {
      return { stage, code, status: 'SKIPPED', message: 'Chốt không áp dụng cho lượt container này.', overridable: true };
    }

    return { stage, code, status: 'PASS', message: 'Đã qua chốt.', overridable: true };
  });
}

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toUserRef(userId: string | null, names: Map<string, string>): UserRefDto | null {
  if (!userId) {
    return null;
  }
  return { id: userId, fullName: names.get(userId) ?? '' };
}

function toTroubleCaseDto(row: TroubleCaseRow, names: Map<string, string>): TroubleCaseDto {
  return {
    id: row.id,
    containerVisitId: row.containerVisitId,
    truckVisitId: row.truckVisitId,
    stage: row.stage,
    checkpointCode: row.checkpointCode,
    overridable: row.overridable,
    status: row.status,
    detailJson: row.detailJson ?? null,
    openedAt: row.openedAt.toISOString(),
    openedBy: toUserRef(row.openedById, names),
    overriddenAt: toIso(row.overriddenAt),
    overriddenBy: toUserRef(row.overriddenById, names),
    overrideReason: row.overrideReason,
    resolvedAt: toIso(row.resolvedAt),
  };
}

function toAppointmentSummary(appointment: AppointmentRow | null): AppointmentSummaryDto | null {
  if (!appointment) {
    return null;
  }
  return {
    id: appointment.id,
    direction: appointment.direction,
    status: appointment.status,
    slotStart: appointment.slotStart.toISOString(),
    slotEnd: appointment.slotEnd.toISOString(),
    plateNumber: appointment.plateNumber,
    containerNumber: appointment.containerNumber,
    releaseOrderId: appointment.releaseOrderId,
  };
}

@Injectable()
export class WorkflowStageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowSettingsService: WorkflowSettingsService,
    private readonly checkpointService: CheckpointService,
  ) {}

  async annotateVisits<T extends WorkflowVisitLike>(icdId: string, visits: T[]): Promise<Array<T & WorkflowAnnotation>> {
    if (visits.length === 0) {
      return [];
    }
    const settings = await this.workflowSettingsService.get(this.prisma, icdId);
    return this.annotate(icdId, visits, settings, new Date());
  }

  async getVisitWorkflow(icdId: string, visitId: string): Promise<VisitWorkflowDto> {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: visitId, icdId },
      select: { ...VISIT_LIKE_SELECT, truckVisitLinks: { select: { truckVisitId: true } } },
    });

    if (!visit) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy lượt container.',
      });
    }

    const settings = await this.workflowSettingsService.get(this.prisma, icdId);
    const [annotated] = await this.annotate(icdId, [visit], settings, new Date());
    const containerNumber = visit.container.containerNumber;

    const troubleRows: TroubleCaseRow[] = await this.prisma.troubleCase.findMany({
      where: { siteId: icdId, containerVisitId: visit.id },
      orderBy: { openedAt: 'desc' },
    });
    const userNames = await this.loadUserNames(troubleRows);
    const checkpoints = await this.buildCheckpoints(icdId, visit, troubleRows, settings);

    const openWorkInstructions = await this.prisma.workInstruction.findMany({
      where: { containerVisitId: visit.id, status: { in: OPEN_WI_STATUSES } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, wiType: true, status: true, createdAt: true },
    });

    const releaseOrder = await this.findReleaseOrder(icdId, visit.id, containerNumber);

    const truckVisitIds = visit.truckVisitLinks.map((link) => link.truckVisitId);
    const inMatchers: Prisma.TruckAppointmentWhereInput[] = [{ containerNumber }];
    if (truckVisitIds.length > 0) {
      inMatchers.unshift({ truckVisitId: { in: truckVisitIds } });
    }
    const inAppointment = await this.prisma.truckAppointment.findFirst({
      where: {
        siteId: icdId,
        direction: AppointmentDirection.IN,
        status: { not: AppointmentStatus.CANCELLED },
        OR: inMatchers,
      },
      orderBy: { slotStart: 'desc' },
    });

    const outMatchers: Prisma.TruckAppointmentWhereInput[] = [{ containerNumber }];
    if (releaseOrder) {
      outMatchers.push({ releaseOrderId: releaseOrder.id });
    }
    const outAppointment = await this.prisma.truckAppointment.findFirst({
      where: {
        siteId: icdId,
        direction: AppointmentDirection.OUT,
        status: { not: AppointmentStatus.CANCELLED },
        OR: outMatchers,
      },
      orderBy: { slotStart: 'desc' },
    });

    return {
      visitId: visit.id,
      stage: annotated?.workflowStage ?? null,
      hasOpenTroubleCase: annotated?.hasOpenTroubleCase ?? false,
      checkpoints,
      troubleCases: troubleRows.map((row) => toTroubleCaseDto(row, userNames)),
      openWorkInstructions: openWorkInstructions.map((instruction) => ({
        id: instruction.id,
        wiType: instruction.wiType,
        status: instruction.status,
        createdAt: instruction.createdAt.toISOString(),
      })),
      appointments: {
        in: toAppointmentSummary(inAppointment),
        out: toAppointmentSummary(outAppointment),
      },
      releaseOrder: releaseOrder
        ? {
            id: releaseOrder.id,
            referenceNumber: releaseOrder.referenceNumber,
            status: releaseOrder.status,
            validUntil: toIso(releaseOrder.validUntil),
          }
        : null,
    };
  }

  async getStageSummary(icdId: string): Promise<StageSummaryDto> {
    const counts = createEmptyStageCounts();

    const grouped = await this.prisma.containerVisit.groupBy({
      by: ['state'],
      where: { icdId, state: { notIn: [ContainerVisitStatus.IN_YARD, ContainerVisitStatus.CANCELLED] } },
      _count: { _all: true },
    });
    for (const row of grouped) {
      const stage = deriveWorkflowStage({ state: row.state, repairStatus: null, gatePassCheckpointsPassed: false });
      if (stage) {
        counts[stage] += row._count._all;
      }
    }

    const settings = await this.workflowSettingsService.get(this.prisma, icdId);
    const now = new Date();
    let cursor: string | undefined;

    for (;;) {
      const batch = await this.prisma.containerVisit.findMany({
        where: { icdId, state: ContainerVisitStatus.IN_YARD },
        select: VISIT_LIKE_SELECT,
        orderBy: { id: 'asc' },
        take: SUMMARY_BATCH_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) {
        break;
      }

      const annotated = await this.annotate(icdId, batch, settings, now);
      for (const visit of annotated) {
        if (visit.workflowStage) {
          counts[visit.workflowStage] += 1;
        }
      }

      if (batch.length < SUMMARY_BATCH_SIZE) {
        break;
      }
      cursor = batch[batch.length - 1]?.id;
    }

    const openTroubleCases = await this.prisma.troubleCase.count({
      where: { siteId: icdId, status: TroubleCaseStatus.OPEN },
    });

    return { counts, openTroubleCases };
  }

  private async annotate<T extends WorkflowVisitLike>(
    icdId: string,
    visits: T[],
    settings: WorkflowSettings,
    now: Date,
  ): Promise<Array<T & WorkflowAnnotation>> {
    const cases = await this.prisma.troubleCase.findMany({
      where: {
        siteId: icdId,
        containerVisitId: { in: visits.map((visit) => visit.id) },
        status: { in: [TroubleCaseStatus.OPEN, TroubleCaseStatus.OVERRIDDEN] },
      },
      select: { containerVisitId: true, status: true, stage: true, checkpointCode: true },
    });

    const openVisitIds = new Set(
      cases.filter((row) => row.status === TroubleCaseStatus.OPEN).map((row) => row.containerVisitId),
    );
    const overriddenKeys = new Set(
      cases
        .filter((row) => row.status === TroubleCaseStatus.OVERRIDDEN && row.stage === CheckpointStage.GATE_PASS)
        .map((row) => `${row.containerVisitId}:${row.checkpointCode}`),
    );

    const readyVisitIds = await this.findGatePassReadyVisitIds(
      icdId,
      visits.filter((visit) => visit.state === ContainerVisitStatus.IN_YARD),
      settings,
      overriddenKeys,
      now,
    );

    return visits.map((visit) => ({
      ...visit,
      workflowStage: deriveWorkflowStage({
        state: visit.state,
        repairStatus: visit.repairStatus,
        gatePassCheckpointsPassed: readyVisitIds.has(visit.id),
      }),
      hasOpenTroubleCase: openVisitIds.has(visit.id),
    }));
  }

  /**
   * Mirrors the RELEASE_ORDER_MISSING and OUTBOUND_APPOINTMENT_MISSING rules of CheckpointService
   * with two batched queries. REPAIR_PENDING is handled by deriveWorkflowStage precedence.
   */
  private async findGatePassReadyVisitIds(
    icdId: string,
    visits: WorkflowVisitLike[],
    settings: WorkflowSettings,
    overriddenKeys: Set<string>,
    now: Date,
  ): Promise<Set<string>> {
    const ready = new Set<string>();
    const candidates: WorkflowVisitLike[] = [];
    for (const visit of visits) {
      if (isExempt(settings, visit.createdAt)) {
        ready.add(visit.id);
      } else {
        candidates.push(visit);
      }
    }
    if (candidates.length === 0) {
      return ready;
    }

    const needsReleaseOrder = (visit: WorkflowVisitLike) =>
      settings.requireReleaseOrder &&
      RELEASE_ORDER_CATEGORIES.has(visit.category) &&
      !overriddenKeys.has(`${visit.id}:${CHECKPOINT_CODES.RELEASE_ORDER_MISSING}`);
    const needsAppointment = (visit: WorkflowVisitLike) =>
      settings.requireAppointmentOut &&
      !overriddenKeys.has(`${visit.id}:${CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING}`);

    if (!candidates.some((visit) => needsReleaseOrder(visit) || needsAppointment(visit))) {
      candidates.forEach((visit) => ready.add(visit.id));
      return ready;
    }

    const visitIds = candidates.map((visit) => visit.id);
    const containerNumbers = [...new Set(candidates.map((visit) => visit.container.containerNumber))];

    const releaseOrderItems: ReleaseOrderMatch[] = await this.prisma.releaseOrderItem.findMany({
      where: {
        status: ReleaseOrderItemStatus.PENDING,
        releaseOrder: {
          siteId: icdId,
          status: ReleaseOrderStatus.AUTHORIZED,
          OR: [{ validUntil: null }, { validUntil: { gte: now } }],
        },
        OR: [{ containerVisitId: { in: visitIds } }, { containerNumber: { in: containerNumbers } }],
      },
      select: { releaseOrderId: true, containerVisitId: true, containerNumber: true },
    });

    const releaseOrderIds = [...new Set(releaseOrderItems.map((item) => item.releaseOrderId))];
    const appointmentMatchers: Prisma.TruckAppointmentWhereInput[] = [{ containerNumber: { in: containerNumbers } }];
    if (releaseOrderIds.length > 0) {
      appointmentMatchers.push({ releaseOrderId: { in: releaseOrderIds } });
    }
    const graceStart = new Date(now.getTime() - settings.appointmentGraceMinutes * 60_000);
    const appointments = settings.requireAppointmentOut
      ? await this.prisma.truckAppointment.findMany({
          where: {
            siteId: icdId,
            direction: AppointmentDirection.OUT,
            status: { in: ACTIVE_OUT_APPOINTMENT_STATUSES },
            slotEnd: { gte: graceStart },
            OR: appointmentMatchers,
          },
          select: { containerNumber: true, releaseOrderId: true },
        })
      : [];

    for (const visit of candidates) {
      const visitReleaseOrderIds = releaseOrderItems
        .filter((item) => matchesVisit(item, visit))
        .map((item) => item.releaseOrderId);
      const releaseOrderOk = !needsReleaseOrder(visit) || visitReleaseOrderIds.length > 0;
      const appointmentOk =
        !needsAppointment(visit) ||
        appointments.some(
          (appointment) =>
            appointment.containerNumber === visit.container.containerNumber ||
            (appointment.releaseOrderId !== null && visitReleaseOrderIds.includes(appointment.releaseOrderId)),
        );
      if (releaseOrderOk && appointmentOk) {
        ready.add(visit.id);
      }
    }

    return ready;
  }

  private async buildCheckpoints(
    icdId: string,
    visit: { id: string; state: ContainerVisitStatus; createdAt: Date; truckVisitLinks: { truckVisitId: string }[] },
    troubleRows: TroubleCaseRow[],
    settings: WorkflowSettings,
  ): Promise<VisitCheckpointsDto> {
    const checkpoints: VisitCheckpointsDto = {
      [CheckpointStage.GATE_IN]: [],
      [CheckpointStage.GATE_PASS]: [],
      [CheckpointStage.GATE_OUT]: [],
    };
    const plan = STAGE_PLAN[visit.state];
    if (!plan) {
      return checkpoints;
    }

    for (const stage of plan.past) {
      checkpoints[stage] = buildPastResults(stage, troubleRows, settings, visit.createdAt);
    }

    if (plan.current) {
      const truckVisitId = visit.truckVisitLinks[visit.truckVisitLinks.length - 1]?.truckVisitId;
      const gatePass =
        plan.current === CheckpointStage.GATE_OUT
          ? await this.prisma.gatePass.findFirst({
              where: { containerVisit: { id: visit.id }, status: GatePassStatus.ACTIVE },
              orderBy: { issuedAt: 'desc' },
              select: { id: true },
            })
          : null;
      const evaluation = await this.checkpointService.evaluate(this.prisma, plan.current, {
        icdId,
        containerVisitId: visit.id,
        now: new Date(),
        ...(truckVisitId ? { truckVisitId } : {}),
        ...(gatePass ? { gatePassId: gatePass.id } : {}),
      });
      checkpoints[plan.current] = evaluation.results;
    }

    return checkpoints;
  }

  private async loadUserNames(rows: TroubleCaseRow[]): Promise<Map<string, string>> {
    const ids = [
      ...new Set(
        rows.flatMap((row) => [row.openedById, row.overriddenById]).filter((id): id is string => Boolean(id)),
      ),
    ];
    if (ids.length === 0) {
      return new Map();
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(users.map((user) => [user.id, user.name]));
  }

  private async findReleaseOrder(icdId: string, visitId: string, containerNumber: string) {
    const items = await this.prisma.releaseOrderItem.findMany({
      where: {
        status: { not: ReleaseOrderItemStatus.CANCELLED },
        releaseOrder: { siteId: icdId, status: { not: ReleaseOrderStatus.CANCELLED } },
        OR: [{ containerVisitId: visitId }, { containerVisitId: null, containerNumber }],
      },
      select: {
        status: true,
        releaseOrder: { select: { id: true, referenceNumber: true, status: true, validUntil: true } },
      },
      orderBy: { releaseOrder: { createdAt: 'desc' } },
    });

    const preferred =
      items.find(
        (item) =>
          item.status === ReleaseOrderItemStatus.PENDING && item.releaseOrder.status === ReleaseOrderStatus.AUTHORIZED,
      ) ?? items[0];
    return preferred?.releaseOrder ?? null;
  }
}
