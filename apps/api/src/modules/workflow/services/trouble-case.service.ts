// src/modules/workflow/services/trouble-case.service.ts
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  forwardRef,
} from '@nestjs/common';
import {
  CheckpointStage,
  GatePassStatus,
  OperationalHoldStatus,
  Prisma,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../../audit/audit.constants';
import { AuditService } from '../../audit/audit.service';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { CHECKPOINT_CODES, WORKFLOW_ERROR_CODES } from '../constants/checkpoint-codes.constants';
import type { CheckpointContext, TroubleCaseDto, WorkflowDb } from '../types/checkpoint.types';
import { CheckpointService } from './checkpoint.service';

export const TROUBLE_CASE_DTO_SELECT = {
  id: true,
  containerVisitId: true,
  truckVisitId: true,
  stage: true,
  checkpointCode: true,
  overridable: true,
  status: true,
  detailJson: true,
  openedAt: true,
  overriddenAt: true,
  overrideReason: true,
  resolvedAt: true,
  openedBy: { select: { id: true, name: true } },
  overriddenBy: { select: { id: true, name: true } },
} satisfies Prisma.TroubleCaseSelect;

export type TroubleCaseRow = Prisma.TroubleCaseGetPayload<{ select: typeof TROUBLE_CASE_DTO_SELECT }>;

export type OpenTroubleCaseInput = {
  siteId: string;
  containerVisitId: string;
  truckVisitId?: string | null;
  stage: CheckpointStage;
  checkpointCode: string;
  overridable: boolean;
  detailJson?: Prisma.InputJsonObject;
};

export type ResolveTroubleCaseFilter = {
  containerVisitId: string;
  stage?: CheckpointStage;
  codes?: readonly string[];
  statuses?: TroubleCaseStatus[];
};

const UNRESOLVED_STATUSES: TroubleCaseStatus[] = [TroubleCaseStatus.OPEN, TroubleCaseStatus.OVERRIDDEN];

@Injectable()
export class TroubleCaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventService: ContainerEventService,
    private readonly auditService: AuditService,
    @Inject(forwardRef(() => CheckpointService))
    private readonly checkpointService: CheckpointService,
  ) {}

  toDto(row: TroubleCaseRow): TroubleCaseDto {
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
      openedBy: { id: row.openedBy.id, fullName: row.openedBy.name },
      overriddenAt: row.overriddenAt ? row.overriddenAt.toISOString() : null,
      overriddenBy: row.overriddenBy ? { id: row.overriddenBy.id, fullName: row.overriddenBy.name } : null,
      overrideReason: row.overrideReason,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    };
  }

  async openInTx(tx: WorkflowDb, input: OpenTroubleCaseInput, actorId: string): Promise<TroubleCaseDto> {
    const existing = await tx.troubleCase.findFirst({
      where: {
        containerVisitId: input.containerVisitId,
        stage: input.stage,
        checkpointCode: input.checkpointCode,
        status: TroubleCaseStatus.OPEN,
      },
      select: TROUBLE_CASE_DTO_SELECT,
    });
    if (existing) return this.toDto(existing);

    const created = await tx.troubleCase.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        truckVisitId: input.truckVisitId ?? null,
        stage: input.stage,
        checkpointCode: input.checkpointCode,
        overridable: input.overridable,
        detailJson: input.detailJson ?? Prisma.JsonNull,
        openedById: actorId,
      },
      select: TROUBLE_CASE_DTO_SELECT,
    });

    await this.eventService.record(tx, {
      containerVisitId: input.containerVisitId,
      eventType: CONTAINER_EVENT_TYPES.TROUBLE_CASE_OPENED,
      actorUserId: actorId,
      referenceType: 'trouble_case',
      referenceId: created.id,
      metadataJson: { stage: input.stage, checkpointCode: input.checkpointCode, overridable: input.overridable },
    });

    return this.toDto(created);
  }

  async resolveInTx(
    tx: WorkflowDb,
    target: string | ResolveTroubleCaseFilter,
    actorId: string | null,
  ): Promise<number> {
    const where: Prisma.TroubleCaseWhereInput =
      typeof target === 'string'
        ? { id: target, status: { in: UNRESOLVED_STATUSES } }
        : {
            containerVisitId: target.containerVisitId,
            status: { in: target.statuses ?? UNRESOLVED_STATUSES },
            ...(target.stage ? { stage: target.stage } : {}),
            ...(target.codes ? { checkpointCode: { in: [...target.codes] } } : {}),
          };

    const cases = await tx.troubleCase.findMany({
      where,
      select: { id: true, containerVisitId: true, stage: true, checkpointCode: true, status: true },
    });
    if (cases.length === 0) return 0;

    await tx.troubleCase.updateMany({
      where: { id: { in: cases.map((item) => item.id) } },
      data: { status: TroubleCaseStatus.RESOLVED, resolvedAt: new Date(), resolvedById: actorId },
    });

    for (const item of cases) {
      await this.eventService.record(tx, {
        containerVisitId: item.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_CASE_RESOLVED,
        ...(actorId ? { actorUserId: actorId } : {}),
        referenceType: 'trouble_case',
        referenceId: item.id,
        metadataJson: {
          stage: item.stage,
          checkpointCode: item.checkpointCode,
          previousStatus: item.status,
          resolvedBy: actorId ? 'USER' : 'SYSTEM',
        },
      });
    }
    return cases.length;
  }

  /** Sync troubleGateAt with count of OPEN cases. Returns true if the visit is at Trouble Gate. */
  async syncTroubleGate(tx: WorkflowDb, containerVisitId: string, actorId: string | null): Promise<boolean> {
    const openCount = await tx.troubleCase.count({
      where: { containerVisitId, status: TroubleCaseStatus.OPEN },
    });
    if (openCount > 0) {
      await tx.containerVisit.updateMany({
        where: { id: containerVisitId, troubleGateAt: null },
        data: { troubleGateAt: new Date() },
      });
      return true;
    }

    const activeHolds = await tx.operationalHold.count({
      where: { containerVisitId, status: OperationalHoldStatus.ACTIVE },
    });
    if (activeHolds > 0) return false;

    const cleared = await tx.containerVisit.updateMany({
      where: { id: containerVisitId, troubleGateAt: { not: null } },
      data: { troubleGateAt: null },
    });
    if (cleared.count > 0) {
      await this.eventService.record(tx, {
        containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_CLEARED,
        ...(actorId ? { actorUserId: actorId } : {}),
        note: 'Tự động rời Trouble Gate: không còn Trouble Case mở.',
      });
    }
    return false;
  }

  async findOpenByVisitIds(db: WorkflowDb, containerVisitIds: string[]): Promise<Map<string, TroubleCaseDto[]>> {
    const grouped = new Map<string, TroubleCaseDto[]>();
    if (containerVisitIds.length === 0) return grouped;

    const rows = await db.troubleCase.findMany({
      where: { containerVisitId: { in: containerVisitIds }, status: TroubleCaseStatus.OPEN },
      select: TROUBLE_CASE_DTO_SELECT,
      orderBy: { openedAt: 'asc' },
    });
    for (const row of rows) {
      const list = grouped.get(row.containerVisitId) ?? [];
      list.push(this.toDto(row));
      grouped.set(row.containerVisitId, list);
    }
    return grouped;
  }

  async override(id: string, reason: string, actor: AuthenticatedUser): Promise<TroubleCaseDto> {
    return this.prisma.$transaction(async (tx) => {
      const target = await this.lockCase(tx, id, actor.icdId);
      if (target.status !== TroubleCaseStatus.OPEN) throw this.closedError();
      if (!target.overridable) {
        throw new UnprocessableEntityException({
          code: WORKFLOW_ERROR_CODES.CHECKPOINT_NOT_OVERRIDABLE,
          message: 'Chốt kiểm soát này không thể duyệt vượt.',
        });
      }

      const updated = await tx.troubleCase.update({
        where: { id },
        data: {
          status: TroubleCaseStatus.OVERRIDDEN,
          overriddenAt: new Date(),
          overriddenById: actor.id,
          overrideReason: reason,
        },
        select: TROUBLE_CASE_DTO_SELECT,
      });

      await this.auditService.record(
        {
          icdId: actor.icdId,
          actorUserId: actor.id,
          action: AUDIT_ACTIONS.TROUBLE_CASE_OVERRIDE,
          entityType: AUDIT_ENTITY_TYPES.TROUBLE_CASE,
          entityId: id,
          oldData: { status: target.status },
          newData: { status: updated.status, stage: updated.stage, checkpointCode: updated.checkpointCode },
          reason,
        },
        tx,
      );
      await this.eventService.record(tx, {
        containerVisitId: updated.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.TROUBLE_CASE_OVERRIDDEN,
        actorUserId: actor.id,
        referenceType: 'trouble_case',
        referenceId: id,
        metadataJson: { stage: updated.stage, checkpointCode: updated.checkpointCode },
        note: reason,
      });
      await this.syncTroubleGate(tx, updated.containerVisitId, actor.id);
      return this.toDto(updated);
    });
  }

  async recheck(id: string, actor: AuthenticatedUser): Promise<TroubleCaseDto> {
    return this.prisma.$transaction(async (tx) => {
      const target = await this.lockCase(tx, id, actor.icdId);
      if (target.status !== TroubleCaseStatus.OPEN) throw this.closedError();

      const stillFailing = await this.isStillFailing(tx, target, actor.icdId);
      if (stillFailing) return this.toDto(target);

      await this.resolveInTx(tx, id, actor.id);
      await this.syncTroubleGate(tx, target.containerVisitId, actor.id);
      const refreshed = await tx.troubleCase.findFirst({ where: { id }, select: TROUBLE_CASE_DTO_SELECT });
      return this.toDto(refreshed ?? target);
    });
  }

  /** Lock visit first (visit -> case order), then read case locked. */
  private async lockCase(tx: WorkflowDb, id: string, icdId: string): Promise<TroubleCaseRow> {
    const located = await tx.troubleCase.findFirst({
      where: { id, siteId: icdId },
      select: { containerVisitId: true },
    });
    if (!located) throw this.notFoundError();

    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM container_visit WHERE id = ${located.containerVisitId} AND icd_id = ${icdId} FOR UPDATE`,
    );
    const locked = await tx.troubleCase.findFirst({
      where: { id, siteId: icdId },
      select: TROUBLE_CASE_DTO_SELECT,
    });
    if (!locked) throw this.notFoundError();
    return locked;
  }

  private async isStillFailing(tx: WorkflowDb, target: TroubleCaseRow, icdId: string): Promise<boolean> {
    if (target.checkpointCode === CHECKPOINT_CODES.OPERATIONAL_HOLD) {
      const activeHolds = await tx.operationalHold.count({
        where: { containerVisitId: target.containerVisitId, status: OperationalHoldStatus.ACTIVE },
      });
      return activeHolds > 0;
    }

    const gatePass =
      target.stage === CheckpointStage.GATE_OUT
        ? await tx.gatePass.findFirst({
            where: { containerVisitId: target.containerVisitId, status: GatePassStatus.ACTIVE },
            select: { id: true },
            orderBy: { expiresAt: 'desc' },
          })
        : null;
    const ctx: CheckpointContext = {
      icdId,
      containerVisitId: target.containerVisitId,
      ...(target.truckVisitId ? { truckVisitId: target.truckVisitId } : {}),
      ...(gatePass ? { gatePassId: gatePass.id } : {}),
      now: new Date(),
    };
    const evaluation = await this.checkpointService.evaluate(tx, target.stage, ctx);
    return evaluation.results.some((result) => result.code === target.checkpointCode && result.status === 'FAIL');
  }

  private notFoundError(): NotFoundException {
    return new NotFoundException({
      code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_NOT_FOUND,
      message: 'Không tìm thấy Trouble Case.',
    });
  }

  private closedError(): ConflictException {
    return new ConflictException({
      code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_CLOSED,
      message: 'Trouble Case đã được xử lý.',
    });
  }
}
