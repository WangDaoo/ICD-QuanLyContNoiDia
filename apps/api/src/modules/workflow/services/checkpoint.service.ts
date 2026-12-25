// src/modules/workflow/services/checkpoint.service.ts
import { ConflictException, Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import {
  CheckpointStage,
  ContainerCategory,
  ContainerRepairStatus,
  ContainerVisitStatus,
  GatePassStatus,
  Prisma,
  ReleaseOrderStatus,
  TroubleCaseStatus,
} from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import {
  CHECKPOINT_CODES,
  NON_OVERRIDABLE_CODES,
  STAGE_CHECKPOINT_CODES,
  WORKFLOW_ERROR_CODES,
  type CheckpointCode,
} from '../constants/checkpoint-codes.constants';
import type {
  AppointmentMatch,
  CheckpointContext,
  CheckpointEvaluation,
  CheckpointFailure,
  CheckpointResult,
  WorkflowDb,
  WorkflowSettings,
} from '../types/checkpoint.types';
import { matchInbound, matchOutbound, releaseItemFilter } from './appointment-matcher';
import { TroubleCaseService } from './trouble-case.service';
import { WorkflowSettingsService } from './workflow-settings.service';

export const STAGE_ELIGIBLE_STATES: Record<CheckpointStage, readonly ContainerVisitStatus[]> = {
  GATE_IN: [ContainerVisitStatus.AUTHORIZED],
  GATE_PASS: [ContainerVisitStatus.IN_YARD, ContainerVisitStatus.GATE_PASS_ISSUED],
  GATE_OUT: [ContainerVisitStatus.GATE_PASS_ISSUED],
};

export const STAGE_LABELS: Record<CheckpointStage, string> = {
  GATE_IN: 'Gate-in',
  GATE_PASS: 'Gate Pass',
  GATE_OUT: 'Gate-out',
};

const EXEMPT_MESSAGE = 'Container Visit tạo trước thời điểm áp dụng luồng mới; bỏ qua chốt này.';

type VisitSnapshot = {
  id: string;
  createdAt: Date;
  category: ContainerCategory;
  repairStatus: ContainerRepairStatus | null;
  container: { containerNumber: string };
};

type CaseSnapshot = { id: string; checkpointCode: string; status: TroubleCaseStatus };

type CheckScope = {
  db: WorkflowDb;
  stage: CheckpointStage;
  ctx: CheckpointContext;
  visit: VisitSnapshot;
  settings: WorkflowSettings;
  cases: CaseSnapshot[];
  exempt: boolean;
};

type ResultMessages = { pass: string; fail: string; skipped: string };

@Injectable()
export class CheckpointService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settingsService: WorkflowSettingsService,
    @Inject(forwardRef(() => TroubleCaseService))
    private readonly troubleCaseService: TroubleCaseService,
  ) {}

  /** Read-only evaluation; used for readiness, recheck and workflow screens. */
  async evaluate(db: WorkflowDb, stage: CheckpointStage, ctx: CheckpointContext): Promise<CheckpointEvaluation> {
    return this.runChecks(db, stage, ctx);
  }

  /**
   * Phase 1: run before business transaction. Each FAIL check opens (or reuses) a TroubleCase.
   * This transaction commits before throwing 409, so the TroubleCase persists after failure.
   */
  async assertPassable(stage: CheckpointStage, ctx: CheckpointContext, actor: AuthenticatedUser): Promise<void> {
    const failures = await this.prisma.$transaction(async (tx): Promise<CheckpointFailure[]> => {
      const eligible = await this.lockAndCheckEligibility(tx, stage, ctx);
      if (!eligible) return [];

      const evaluation = await this.runChecks(tx, stage, ctx);
      const collected: CheckpointFailure[] = [];
      for (const result of evaluation.results) {
        if (result.status !== 'FAIL') continue;
        const opened = await this.troubleCaseService.openInTx(
          tx,
          {
            siteId: ctx.icdId,
            containerVisitId: ctx.containerVisitId,
            truckVisitId: ctx.truckVisitId ?? null,
            stage,
            checkpointCode: result.code,
            overridable: result.overridable,
            detailJson: { message: result.message },
          },
          actor.id,
        );
        collected.push({
          code: result.code,
          message: result.message,
          overridable: result.overridable,
          troubleCaseId: opened.id,
        });
      }

      await this.resolveStale(tx, stage, ctx.containerVisitId, evaluation);
      await this.troubleCaseService.syncTroubleGate(tx, ctx.containerVisitId, actor.id);
      return collected;
    });

    if (failures.length > 0) throw this.checkpointFailed(stage, failures);
  }

  /**
   * Phase 2: called inside the business transaction. Does not open cases; still-FAIL throws 409 to rollback.
   * No FAIL: closes all cases of the stage (consuming overrides) on behalf of the actor.
   */
  async verifyInTx(
    tx: WorkflowDb,
    stage: CheckpointStage,
    ctx: CheckpointContext,
    actor: AuthenticatedUser,
  ): Promise<CheckpointEvaluation> {
    await this.lockVisit(tx, ctx);
    const evaluation = await this.runChecks(tx, stage, ctx);

    const failures: CheckpointFailure[] = evaluation.results
      .filter((result) => result.status === 'FAIL')
      .map((result) => ({
        code: result.code,
        message: result.message,
        overridable: result.overridable,
        troubleCaseId: result.troubleCaseId ?? null,
      }));
    if (failures.length > 0) throw this.checkpointFailed(stage, failures);

    await this.troubleCaseService.resolveInTx(
      tx,
      { containerVisitId: ctx.containerVisitId, stage, codes: [...STAGE_CHECKPOINT_CODES[stage]] },
      actor.id,
    );
    await this.troubleCaseService.syncTroubleGate(tx, ctx.containerVisitId, actor.id);
    return evaluation;
  }

  private async runChecks(db: WorkflowDb, stage: CheckpointStage, ctx: CheckpointContext): Promise<CheckpointEvaluation> {
    const visit = await db.containerVisit.findFirst({
      where: { id: ctx.containerVisitId, icdId: ctx.icdId },
      select: {
        id: true,
        createdAt: true,
        category: true,
        repairStatus: true,
        container: { select: { containerNumber: true } },
      },
    });
    if (!visit) {
      throw new NotFoundException({ code: 'CONTAINER_VISIT_NOT_FOUND', message: 'Không tìm thấy Container Visit.' });
    }

    const settings = await this.settingsService.get(db, ctx.icdId);
    const cases = await db.troubleCase.findMany({
      where: {
        containerVisitId: visit.id,
        stage,
        status: { in: [TroubleCaseStatus.OPEN, TroubleCaseStatus.OVERRIDDEN] },
      },
      select: { id: true, checkpointCode: true, status: true },
      orderBy: { openedAt: 'desc' },
    });
    const exempt = settings.enforcedSince !== null && visit.createdAt < settings.enforcedSince;
    const scope: CheckScope = { db, stage, ctx, visit, settings, cases, exempt };

    if (stage === CheckpointStage.GATE_IN) return this.checkGateIn(scope);
    if (stage === CheckpointStage.GATE_PASS) return this.checkGatePass(scope);
    return this.checkGateOut(scope);
  }

  private async checkGateIn(scope: CheckScope): Promise<CheckpointEvaluation> {
    const match = await matchInbound(scope.db, {
      icdId: scope.ctx.icdId,
      truckVisitId: scope.ctx.truckVisitId,
      containerNumber: scope.visit.container.containerNumber,
      now: scope.ctx.now,
      graceMinutes: scope.settings.appointmentGraceMinutes,
    });
    return this.appointmentEvaluation(scope, scope.settings.requireAppointmentIn, match, 'vào');
  }

  private async checkGatePass(scope: CheckScope): Promise<CheckpointEvaluation> {
    const { db, ctx, visit, settings } = scope;
    const containerNumber = visit.container.containerNumber;

    const repairPending =
      visit.repairStatus === ContainerRepairStatus.PENDING || visit.repairStatus === ContainerRepairStatus.IN_PROGRESS;
    const repair = this.result(scope, CHECKPOINT_CODES.REPAIR_PENDING, settings.requireRepair, repairPending, {
      pass: 'Container không còn lệnh sửa chữa dang dở.',
      fail: 'Container đang chờ hoặc đang sửa chữa; phải sửa xong mới được xuất.',
      skipped: 'Không bắt buộc sửa xong trước khi xuất.',
    });

    const isExport = visit.category === ContainerCategory.EXPORT;
    let releaseOrderMissing = false;
    if (settings.requireReleaseOrder && !scope.exempt && !isExport) {
      const item = await db.releaseOrderItem.findFirst({
        where: {
          ...releaseItemFilter(visit.id, containerNumber),
          releaseOrder: {
            siteId: ctx.icdId,
            status: ReleaseOrderStatus.AUTHORIZED,
            OR: [{ validUntil: null }, { validUntil: { gte: ctx.now } }],
          },
        },
        select: { id: true },
      });
      releaseOrderMissing = item === null;
    }
    const releaseOrder = this.result(
      scope,
      CHECKPOINT_CODES.RELEASE_ORDER_MISSING,
      settings.requireReleaseOrder,
      releaseOrderMissing,
      {
        pass: isExport ? 'Container xuất khẩu không cần lệnh xuất hàng.' : 'Có lệnh xuất hàng đã duyệt và còn hiệu lực.',
        fail: 'Chưa có lệnh xuất hàng đã duyệt, còn hiệu lực cho container này.',
        skipped: 'Không bắt buộc lệnh xuất hàng.',
      },
    );

    let outbound: AppointmentMatch = { status: 'MISSING', appointmentId: null };
    if (settings.requireAppointmentOut && !scope.exempt) {
      outbound = await matchOutbound(db, {
        icdId: ctx.icdId,
        containerVisitId: visit.id,
        containerNumber,
        now: ctx.now,
        graceMinutes: settings.appointmentGraceMinutes,
        checkWindow: false,
      });
    }
    const outboundAppointment = this.result(
      scope,
      CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING,
      settings.requireAppointmentOut,
      outbound.status !== 'MATCHED',
      {
        pass: 'Đã có lịch hẹn xe ra cho container.',
        fail: 'Chưa có lịch hẹn xe ra còn hiệu lực cho container hoặc cho lệnh xuất hàng của container.',
        skipped: 'Không bắt buộc lịch hẹn xe ra.',
      },
    );

    return {
      stage: scope.stage,
      results: [repair, releaseOrder, outboundAppointment],
      matchedAppointmentId: outbound.status === 'MATCHED' ? outbound.appointmentId : null,
    };
  }

  private async checkGateOut(scope: CheckScope): Promise<CheckpointEvaluation> {
    const { db, ctx, visit, settings } = scope;
    const gatePass = ctx.gatePassId
      ? await db.gatePass.findFirst({
          where: { id: ctx.gatePassId, containerVisitId: visit.id },
          select: { vehiclePlate: true },
        })
      : null;
    const match = await matchOutbound(db, {
      icdId: ctx.icdId,
      containerVisitId: visit.id,
      containerNumber: visit.container.containerNumber,
      now: ctx.now,
      graceMinutes: settings.appointmentGraceMinutes,
      checkWindow: true,
      gatePassPlate: gatePass?.vehiclePlate ?? null,
    });
    return this.appointmentEvaluation(scope, settings.requireAppointmentOut, match, 'ra');
  }

  private appointmentEvaluation(
    scope: CheckScope,
    enabled: boolean,
    match: AppointmentMatch,
    direction: 'vào' | 'ra',
  ): CheckpointEvaluation {
    const outOfWindow = enabled && !scope.exempt && match.status === 'OUT_OF_WINDOW';
    const code = outOfWindow ? CHECKPOINT_CODES.APPOINTMENT_OUT_OF_WINDOW : CHECKPOINT_CODES.APPOINTMENT_MISSING;
    const result = this.result(scope, code, enabled, match.status !== 'MATCHED', {
      pass: `Có lịch hẹn xe ${direction} hợp lệ.`,
      fail: outOfWindow
        ? `Xe đến ngoài khung giờ của lịch hẹn ${direction} (cho phép lệch ${scope.settings.appointmentGraceMinutes} phút).`
        : `Không có lịch hẹn xe ${direction} khớp biển số và container.`,
      skipped: `Không bắt buộc lịch hẹn xe ${direction}.`,
    });
    const usable =
      match.status === 'MATCHED' ||
      (match.status === 'OUT_OF_WINDOW' && (result.status === 'OVERRIDDEN' || result.status === 'SKIPPED'));
    return { stage: scope.stage, results: [result], matchedAppointmentId: usable ? match.appointmentId : null };
  }

  private result(
    scope: CheckScope,
    code: CheckpointCode,
    enabled: boolean,
    failed: boolean,
    messages: ResultMessages,
  ): CheckpointResult {
    const base = { stage: scope.stage, code, overridable: !NON_OVERRIDABLE_CODES.has(code) };
    if (scope.exempt) return { ...base, status: 'SKIPPED', message: EXEMPT_MESSAGE };
    if (!enabled) return { ...base, status: 'SKIPPED', message: messages.skipped };
    if (!failed) return { ...base, status: 'PASS', message: messages.pass };

    const overridden = scope.cases.find(
      (item) => item.checkpointCode === code && item.status === TroubleCaseStatus.OVERRIDDEN,
    );
    if (overridden) return { ...base, status: 'OVERRIDDEN', message: messages.fail, troubleCaseId: overridden.id };

    const open = scope.cases.find((item) => item.checkpointCode === code && item.status === TroubleCaseStatus.OPEN);
    return open
      ? { ...base, status: 'FAIL', message: messages.fail, troubleCaseId: open.id }
      : { ...base, status: 'FAIL', message: messages.fail };
  }

  private async lockVisit(tx: WorkflowDb, ctx: CheckpointContext): Promise<void> {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM container_visit WHERE id = ${ctx.containerVisitId} AND icd_id = ${ctx.icdId} FOR UPDATE`,
    );
  }

  private async lockAndCheckEligibility(
    tx: WorkflowDb,
    stage: CheckpointStage,
    ctx: CheckpointContext,
  ): Promise<boolean> {
    await this.lockVisit(tx, ctx);
    const visit = await tx.containerVisit.findFirst({
      where: { id: ctx.containerVisitId, icdId: ctx.icdId },
      select: { state: true },
    });
    if (!visit || !STAGE_ELIGIBLE_STATES[stage].includes(visit.state)) return false;

    if (stage === CheckpointStage.GATE_PASS) {
      const validPasses = await tx.gatePass.count({
        where: { containerVisitId: ctx.containerVisitId, status: GatePassStatus.ACTIVE, expiresAt: { gt: ctx.now } },
      });
      return validPasses === 0;
    }

    if (stage === CheckpointStage.GATE_OUT) {
      if (!ctx.gatePassId) return false;
      const activePass = await tx.gatePass.count({
        where: {
          id: ctx.gatePassId,
          containerVisitId: ctx.containerVisitId,
          status: GatePassStatus.ACTIVE,
          expiresAt: { gt: ctx.now },
        },
      });
      return activePass > 0;
    }

    return true;
  }

  /** Close (SYSTEM) OPEN cases for codes at this stage that no longer FAIL. OVERRIDDEN cases kept for verifyInTx. */
  private async resolveStale(
    tx: WorkflowDb,
    stage: CheckpointStage,
    containerVisitId: string,
    evaluation: CheckpointEvaluation,
  ): Promise<void> {
    const failing = new Set(
      evaluation.results.filter((result) => result.status === 'FAIL').map((result) => result.code),
    );
    const codes = STAGE_CHECKPOINT_CODES[stage].filter((code) => !failing.has(code));
    if (codes.length === 0) return;
    await this.troubleCaseService.resolveInTx(
      tx,
      { containerVisitId, stage, codes, statuses: [TroubleCaseStatus.OPEN] },
      null,
    );
  }

  private checkpointFailed(stage: CheckpointStage, failures: CheckpointFailure[]): ConflictException {
    return new ConflictException({
      code: WORKFLOW_ERROR_CODES.CHECKPOINT_FAILED,
      message: `Container chưa qua được chốt kiểm soát ${STAGE_LABELS[stage]}.`,
      details: { stage, failures },
    });
  }
}
