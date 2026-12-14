import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { settingNumber } from '../../settings/operational-settings';
import { randomUUID } from 'node:crypto';
import * as crypto from 'crypto';
import { CheckpointStage, ContainerVisitStatus, GatePassStatus, Prisma, WorkInstructionType } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { ContainerVisitTransitionService } from '../../containers/services/container-visit-transition.service';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { GATE_PASS_ERROR_CODES } from '../constants/gate-pass-error-codes.constants';
import { CancelGatePassDto } from '../dto/cancel-gate-pass.dto';
import { IssueGatePassDto } from '../dto/issue-gate-pass.dto';
import { GatePassReadinessService } from './gate-pass-readiness.service';
import { GatePassTokenService } from './gate-pass-token.service';
import { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointContext } from '../../workflow/types/checkpoint.types';

@Injectable()
export class GatePassService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly readinessService: GatePassReadinessService,
    private readonly transitionService: ContainerVisitTransitionService,
    private readonly eventService: ContainerEventService,
    private readonly gatePassTokenService: GatePassTokenService,
    private readonly checkpointService: CheckpointService,
    private readonly workInstructionService: WorkInstructionService,
  ) {}

  async issue(visitId: string, dto: IssueGatePassDto, actor: AuthenticatedUser) {
    const checkpointCtx: CheckpointContext = { icdId: actor.icdId, containerVisitId: visitId, now: new Date() };
    await this.checkpointService.assertPassable(CheckpointStage.GATE_PASS, checkpointCtx, actor);

    const { gatePassId, rawQrToken } = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.$queryRaw(
          Prisma.sql`
            SELECT id
            FROM container_visit
            WHERE id = ${visitId}
              AND icd_id = ${actor.icdId}
            FOR UPDATE
          `,
        );

        const visit = await tx.containerVisit.findFirst({
          where: {
            id: visitId,
            icdId: actor.icdId,
          },
          select: {
            id: true,
            state: true,
            container: {
              select: {
                containerNumber: true,
              },
            },
          },
        });

        if (!visit) {
          throw new NotFoundException({
            code: GATE_PASS_ERROR_CODES.CONTAINER_VISIT_NOT_FOUND,
            message: 'Không tìm thấy Container Visit.',
          });
        }

        const now = new Date();

        // 1. Reconcile any existing active gate passes that have expired
        const activePasses = await tx.gatePass.findMany({
          where: {
            containerVisitId: visit.id,
            status: GatePassStatus.ACTIVE,
          },
        });

        for (const pass of activePasses) {
          if (pass.expiresAt <= now) {
            await tx.gatePass.update({
              where: { id: pass.id },
              data: { status: GatePassStatus.EXPIRED },
            });

            await this.eventService.record(tx, {
              containerVisitId: visit.id,
              eventType: CONTAINER_EVENT_TYPES.GATE_PASS_EXPIRED,
              actorUserId: actor.id,
              referenceType: 'gate_pass',
              referenceId: pass.id,
              note: `Gate pass ${pass.code} expired`,
            });

            if (visit.state === ContainerVisitStatus.GATE_PASS_ISSUED) {
              await this.transitionService.restoreInYardAfterGatePassClosed(tx, {
                visitId: visit.id,
                icdId: actor.icdId,
              });
              visit.state = ContainerVisitStatus.IN_YARD;
            }
          } else {
            throw new ConflictException({
              code: GATE_PASS_ERROR_CODES.GATE_PASS_ALREADY_EXISTS,
              message: `Container đã có Gate Pass còn hiệu lực (${pass.code}).`,
            });
          }
        }

        // 2. Chốt GATE_PASS pha 2 (chỉ khi visit đủ điều kiện) + validate Gate Pass readiness
        const checkpointEvaluation =
          visit.state === ContainerVisitStatus.IN_YARD
            ? await this.checkpointService.verifyInTx(tx, CheckpointStage.GATE_PASS, checkpointCtx, actor)
            : undefined;
        const readiness = await this.readinessService.evaluateReadiness(
          visit.id,
          actor,
          'ISSUE',
          tx,
          checkpointEvaluation ? { checkpointEvaluation } : {},
        );

        if (!readiness.isReady) {
          throw new BadRequestException({
            code: GATE_PASS_ERROR_CODES.GATE_PASS_NOT_READY,
            message: 'Container chưa đủ điều kiện phát hành Gate Pass.',
            blockers: readiness.blockers,
            details: readiness.details,
          });
        }

        // 3. Generate secure deterministic tokens
        const timestamp = Date.now().toString(36).toUpperCase();
        const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
        const code = `GP-${timestamp}-${randomPart}`;

        const gatePassId = randomUUID();
        const ttlHours = dto.ttlHours ?? settingNumber('GATE_PASS_TTL_HOURS',
          (await tx.icdSetting.findUnique({ where: {icdId_key: {icdId: actor.icdId, key: 'GATE_PASS_TTL_HOURS'}}, select: {value: true} }))?.value);
        const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);

        const qrToken = this.gatePassTokenService.create({
          gatePassId,
          expiresAt: expiresAt.getTime(),
        });
        const qrTokenHash = this.gatePassTokenService.hash(qrToken);

        // 4. Create Gate Pass
        const gatePass = await tx.gatePass.create({
          data: {
            id: gatePassId,
            containerVisitId: visit.id,
            code,
            qrTokenHash,
            status: GatePassStatus.ACTIVE,
            issuedAt: now,
            expiresAt,
            issuedById: actor.id,
            vehiclePlate: dto.vehiclePlate,
            receiverName: dto.receiverName,
            receiverIdNumber: dto.receiverIdNumber,
          },
        });

        // 5. Transition container visit to GATE_PASS_ISSUED
        await this.transitionService.issueGatePass(tx, {
          visitId: visit.id,
          icdId: actor.icdId,
        });

        // 6. Record event
        await this.eventService.record(tx, {
          containerVisitId: visit.id,
          eventType: CONTAINER_EVENT_TYPES.GATE_PASS_ISSUED,
          fromState: ContainerVisitStatus.IN_YARD,
          toState: ContainerVisitStatus.GATE_PASS_ISSUED,
          actorUserId: actor.id,
          referenceType: 'gate_pass',
          referenceId: gatePass.id,
          metadataJson: {
            code: gatePass.code,
            issuedAt: gatePass.issuedAt.toISOString(),
            expiresAt: gatePass.expiresAt.toISOString(),
          },
        });

        // 7. Spec §8.1: WI MOVE đưa container ra cổng (idempotent nếu đã có MOVE đang mở)
        await this.workInstructionService.openSystemInstruction(tx, {
          siteId: actor.icdId,
          containerVisitId: visit.id,
          wiType: WorkInstructionType.MOVE,
          notes: `Di chuyển ra cổng theo Gate Pass ${gatePass.code}`,
          actorId: actor.id,
        });

        return {
          gatePassId: gatePass.id,
          rawQrToken: qrToken,
        };
      },
    );

    const gatePass = await this.findById(gatePassId, actor.icdId);
    return {
      ...gatePass,
      qrToken: rawQrToken,
    };
  }

  async getQrToken(gatePassId: string, icdId: string) {
    const gatePass = await this.prisma.gatePass.findFirst({
      where: { id: gatePassId, containerVisit: { icdId } },
    });
    if (!gatePass) throw new NotFoundException('Không tìm thấy Phiếu ra cổng.');
    if (gatePass.status !== GatePassStatus.ACTIVE || gatePass.expiresAt <= new Date()) {
      throw new ConflictException('Phiếu ra cổng không còn hiệu lực.');
    }
    return { qrToken: this.regenerateQrToken(gatePass) };
  }

  regenerateQrToken(gatePass: { id: string; expiresAt: Date; qrTokenHash: string }): string {
    const qrToken = this.gatePassTokenService.create({
      gatePassId: gatePass.id,
      expiresAt: gatePass.expiresAt.getTime(),
    });

    const hash = this.gatePassTokenService.hash(qrToken);
    if (hash !== gatePass.qrTokenHash) {
      throw new InternalServerErrorException({
        code: 'GATE_PASS_TOKEN_INTEGRITY_ERROR',
        message: 'Không thể tái tạo QR Phiếu ra cổng.',
      });
    }

    return qrToken;
  }

  async cancel(gatePassId: string, dto: CancelGatePassDto, actor: AuthenticatedUser) {
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$queryRaw(
        Prisma.sql`
          SELECT id
          FROM gate_pass
          WHERE id = ${gatePassId}
          FOR UPDATE
        `,
      );

      const gatePass = await tx.gatePass.findFirst({
        where: {
          id: gatePassId,
          containerVisit: {
            icdId: actor.icdId,
          },
        },
      });

      if (!gatePass) {
        throw new NotFoundException({
          code: GATE_PASS_ERROR_CODES.GATE_PASS_NOT_FOUND,
          message: 'Không tìm thấy Gate Pass.',
        });
      }

      if (gatePass.status !== GatePassStatus.ACTIVE) {
        throw new ConflictException({
          code: GATE_PASS_ERROR_CODES.GATE_PASS_INVALID_STATE,
          message: 'Chỉ Gate Pass đang ACTIVE mới có thể hủy.',
        });
      }

      const now = new Date();

      await tx.gatePass.update({
        where: { id: gatePass.id },
        data: {
          status: GatePassStatus.CANCELLED,
        },
      });

      await this.transitionService.restoreInYardAfterGatePassClosed(tx, {
        visitId: gatePass.containerVisitId,
        icdId: actor.icdId,
      });

      await this.eventService.record(tx, {
        containerVisitId: gatePass.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.GATE_PASS_CANCELLED,
        fromState: ContainerVisitStatus.GATE_PASS_ISSUED,
        toState: ContainerVisitStatus.IN_YARD,
        actorUserId: actor.id,
        referenceType: 'gate_pass',
        referenceId: gatePass.id,
        metadataJson: {
          cancelReason: dto.cancelReason,
          cancelledAt: now.toISOString(),
        },
      });

      // Spec §8.1: Gate Pass bị huỷ → WI MOVE ra cổng không còn ý nghĩa
      await this.workInstructionService.cancelOpenInstructions(
        tx,
        gatePass.containerVisitId,
        WorkInstructionType.MOVE,
        actor.id,
      );
    });

    return this.findById(gatePassId, actor.icdId);
  }

  async findById(gatePassId: string, icdId: string) {
    const gatePass = await this.prisma.gatePass.findFirst({
      where: {
        id: gatePassId,
        containerVisit: {
          icdId,
        },
      },
      include: {
        issuedByUser: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
          containerVisit: {
          select: {
            id: true,
            state: true,
            container: {
              select: {
                containerNumber: true,
                size: true,
                type: true,
              },
            },
          },
        },
      },
    });

    if (!gatePass) {
      throw new NotFoundException({
        code: GATE_PASS_ERROR_CODES.GATE_PASS_NOT_FOUND,
        message: 'Không tìm thấy Gate Pass.',
      });
    }

    const { qrTokenHash: _qrTokenHash, ...sanitized } = gatePass;
    return sanitized;
  }

  async findManyForVisit(visitId: string, icdId: string) {
    const list = await this.prisma.gatePass.findMany({
      where: {
        containerVisitId: visitId,
        containerVisit: {
          icdId,
        },
      },
      include: {
        issuedByUser: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: {
        issuedAt: 'desc',
      },
    });

    return list.map(({ qrTokenHash: _qrTokenHash, ...item }) => item);
  }

  async findActiveByVisitId(visitId: string, icdId: string) {
    const gatePass = await this.prisma.gatePass.findFirst({
      where: {
        containerVisitId: visitId,
        status: GatePassStatus.ACTIVE,
        containerVisit: {
          icdId,
        },
      },
      include: {
        issuedByUser: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!gatePass) {
      return null;
    }

    const { qrTokenHash: _qrTokenHash, ...sanitized } = gatePass;
    return sanitized;
  }
}
