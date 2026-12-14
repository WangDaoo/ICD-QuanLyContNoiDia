import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, WorkInstructionType, YardLocationSource } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { YARD_ERROR_CODES } from '../constants/yard-error-codes.constants';
import type { AssignYardSlotDto } from '../dto/assign-yard-slot.dto';
import { YardAssignmentPolicy } from '../policies/yard-assignment.policy';
import { YardLocationService } from './yard-location.service';
import { YardRecommendationService } from '../recommendation/yard-recommendation.service';
import { YardFootprintService } from './yard-footprint.service';
import { buildOccupancyMap, checkFootprint, footprintLockSlotIds, type FootprintContainerSize, type FootprintSlot } from '../utils/yard-footprint.util';

type YardDatabaseClient = Pick<
  Prisma.TransactionClient,
  'containerVisit' | 'yardSlot' | 'containerLocationLog'
>;

@Injectable()
export class YardAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignmentPolicy: YardAssignmentPolicy,
    private readonly locationService: YardLocationService,
    private readonly containerEventService: ContainerEventService,
    private readonly recommendationService: YardRecommendationService,
    private readonly workInstructionService: WorkInstructionService,
    private readonly footprintService: YardFootprintService,
  ) {}

  /**
   * Yard slot recommendation.
   * Batch 22: Hard Safety Rules + RULE_BASED_V1 baseline + ML reranking fallback.
   */
  async getRecommendations(visitId: string, actor: AuthenticatedUser) {
    return this.recommendationService.getRecommendations(visitId, actor);
  }

  /**
   * Manual "Kiểm tra" trước khi xác nhận.
   * Không throw khi business rule fail.
   * Trả blockers cho UI.
   */
  async checkSlot(visitId: string, yardSlotId: string, actor: AuthenticatedUser) {
    const [context, slot] = await Promise.all([
      this.getVisitContextOrThrow(this.prisma, visitId, actor.icdId),
      this.getSlotOrThrow(this.prisma, yardSlotId, actor.icdId),
    ]);

    const activeLocation = await this.prisma.containerLocationLog.findFirst({
      where: { containerVisitId: visitId, endedAt: null },
      select: { id: true },
    });

    const { slots, placements } = await this.footprintService.loadSnapshot(this.prisma, actor.icdId, [slot.yardBlockId]);
    const occupancy = buildOccupancyMap(slots, placements);
    const footprintResult = checkFootprint({
      target: slot,
      containerSize: context.container.size as FootprintContainerSize,
      containerType: String(context.container.type),
      slots,
      occupancy,
      ignoreVisitId: visitId,
    });

    const result = this.assignmentPolicy.checkAssignment({
      visitState: context.state,
      containerType: String(context.container.type),
      grossWeight: this.getEffectiveWeight(context),
      hasActiveLocation: activeLocation !== null,
      blockOperational: slot.yardBlock.operational,
      slotOperational: slot.operational,
      slotOccupied: false, // footprint sẽ đảm nhiệm kiểm tra occupied
      supportedContainerType: slot.supportedContainerType,
      reeferPower: slot.reeferPower,
      maxWeight: slot.maxWeight ? Number(slot.maxWeight) : null,
      footprint: footprintResult,
    });

    return {
      yardSlot: {
        id: slot.id,
        slotCode: slot.slotCode,
        blockCode: slot.yardBlock.blockCode,
        rowNo: slot.rowNo,
        bayNo: slot.bayNo,
        tierNo: slot.tierNo,
      },
      ...result,
    };
  }

  async assign(visitId: string, dto: AssignYardSlotDto, actor: AuthenticatedUser) {
    const locationId = await this.prisma.$transaction(async (tx) => {
      /**
       * Lock Container Visit trước.
       * Chống hai request gán hai slot khác nhau cho cùng container.
       */
      await tx.$queryRaw(
        Prisma.sql`
          SELECT id
          FROM container_visit
          WHERE id = ${visitId}
            AND icd_id = ${actor.icdId}
          FOR UPDATE
        `,
      );

      const context = await this.getVisitContextOrThrow(tx, visitId, actor.icdId);

      // Đọc hình học ô đích (chưa khoá) để tính tập ô cần khoá.
      // Hình học ô (block/row/bay/tier) không đổi trong giao dịch.
      const slotRef: FootprintSlot | null = await tx.yardSlot.findFirst({
        where: { id: dto.yardSlotId, yardBlock: { icdId: actor.icdId } },
        select: {
          id: true,
          yardBlockId: true,
          rowNo: true,
          bayNo: true,
          tierNo: true,
          slotCode: true,
          operational: true,
          supportedContainerType: true,
        },
      });
      if (!slotRef) {
        throw new NotFoundException({
          code: YARD_ERROR_CODES.SLOT_NOT_FOUND,
          message: 'Không tìm thấy Yard Slot.',
        });
      }
      const containerSize = context.container.size as FootprintContainerSize;
      const geometry = await this.footprintService.loadSnapshot(tx, actor.icdId, [slotRef.yardBlockId]);
      const geometryTarget = geometry.slots.find((s) => s.id === dto.yardSlotId) ?? slotRef;
      const lockIds = footprintLockSlotIds(geometryTarget, containerSize, geometry.slots);
      await this.footprintService.lockSlots(tx, actor.icdId, lockIds);

      // Đọc lại slot sau khi khoá để đảm bảo dữ liệu chính sách là nhất quán.
      const slot = await this.getSlotOrThrow(tx, dto.yardSlotId, actor.icdId);

      const activeLocation = await this.locationService.findCurrentForVisit(tx, visitId);

      const { slots: blockSlots, placements } = await this.footprintService.loadSnapshot(tx, actor.icdId, [slot.yardBlockId]);
      const occupancy = buildOccupancyMap(blockSlots, placements);
      const footprintResult = checkFootprint({
        target: slot,
        containerSize: context.container.size as FootprintContainerSize,
        containerType: String(context.container.type),
        slots: blockSlots,
        occupancy,
        ignoreVisitId: visitId,
      });

      const checkResult = this.assignmentPolicy.checkAssignment({
        visitState: context.state,
        containerType: String(context.container.type),
        grossWeight: this.getEffectiveWeight(context),
        hasActiveLocation: activeLocation !== null,
        blockOperational: slot.yardBlock.operational,
        slotOperational: slot.operational,
        slotOccupied: false,
        supportedContainerType: slot.supportedContainerType,
        reeferPower: slot.reeferPower,
        maxWeight: slot.maxWeight ? Number(slot.maxWeight) : null,
        footprint: footprintResult,
      });

      /**
       * Final business revalidation.
       */
      this.assignmentPolicy.assertAssignmentAllowed(checkResult);

      const now = new Date();

      const locationSource =
        dto.source === 'RULE'
          ? YardLocationSource.RULE
          : dto.source === 'ML'
            ? YardLocationSource.ML
            : YardLocationSource.MANUAL;

      const location = await tx.containerLocationLog.create({
        data: {
          containerVisitId: visitId,
          yardSlotId: slot.id,
          startedAt: now,
          assignedById: actor.id,
          source: locationSource,
          recommendationId: dto.recommendationId ?? null,
        },
      });

      if (dto.recommendationId) {
        await this.recommendationService.recordFeedback(tx, dto.recommendationId, slot.id);
      }

      await this.containerEventService.record(tx, {
        containerVisitId: visitId,
        eventType: CONTAINER_EVENT_TYPES.YARD_ASSIGNED,
        actorUserId: actor.id,
        referenceType: 'container_location_log',
        referenceId: location.id,
        metadataJson: {
          yardSlotId: slot.id,
          slotCode: slot.slotCode,
          blockCode: slot.yardBlock.blockCode,
          rowNo: slot.rowNo,
          bayNo: slot.bayNo,
          tierNo: slot.tierNo,
          source: dto.source,
          recommendationId: dto.recommendationId ?? null,
        },
      });

      // Spec §8.1: container đã vào slot → WI MOVE (vào bãi) hoàn tất
      await this.workInstructionService.closeOpenInstructions(
        tx,
        visitId,
        WorkInstructionType.MOVE,
        actor.id,
      );

      return location.id;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

    return this.getLocationById(locationId, actor.icdId);
  }

  async getCurrentLocation(visitId: string, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId: actor.icdId,
      },
      select: {
        id: true,
      },
    });

    if (!visit) {
      throw this.visitNotFound();
    }

    const location = await this.prisma.containerLocationLog.findFirst({
      where: {
        containerVisitId: visit.id,
        endedAt: null,
      },
      include: {
        yardSlot: {
          include: {
            yardBlock: true,
          },
        },
        assignedByUser: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return location ? this.mapLocation(location) : null;
  }

  private async getVisitContextOrThrow(db: YardDatabaseClient, visitId: string, icdId: string) {
    const visit = await db.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId,
      },
      select: {
        id: true,
        state: true,
        grossWeight: true,
        container: {
          select: {
            containerNumber: true,
            type: true,
            size: true,
          },
        },
        reception: {
          select: {
            actualWeight: true,
          },
        },
      },
    });

    if (!visit) {
      throw this.visitNotFound();
    }

    return visit;
  }

  private async getSlotOrThrow(db: YardDatabaseClient, yardSlotId: string, icdId: string) {
    const slot = await db.yardSlot.findFirst({
      where: {
        id: yardSlotId,
        yardBlock: {
          icdId,
        },
      },
      include: {
        yardBlock: true,
      },
    });

    if (!slot) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.SLOT_NOT_FOUND,
        message: 'Không tìm thấy Yard Slot.',
      });
    }

    return slot;
  }

  private getEffectiveWeight(context: {
    grossWeight: Prisma.Decimal | null;
    reception: {
      actualWeight: Prisma.Decimal | null;
    } | null;
  }): number | null {
    const value = context.reception?.actualWeight ?? context.grossWeight;
    return value ? Number(value) : null;
  }

  private isReefer(containerType: string): boolean {
    const upper = containerType.toUpperCase();
    return upper.endsWith('RF') || upper === 'REEFER';
  }

  private async getLocationById(locationId: string, icdId: string) {
    const location = await this.prisma.containerLocationLog.findFirst({
      where: {
        id: locationId,
        containerVisit: {
          icdId,
        },
      },
      include: {
        yardSlot: {
          include: {
            yardBlock: true,
          },
        },
        assignedByUser: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!location) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.SLOT_NOT_FOUND,
        message: 'Không tìm thấy vị trí bãi vừa tạo.',
      });
    }

    return this.mapLocation(location);
  }

  private mapLocation<
    T extends {
      id: string;
      containerVisitId: string;
      startedAt: Date;
      endedAt: Date | null;
      source: YardLocationSource;
      recommendationId: string | null;
      yardSlot: {
        id: string;
        slotCode: string | null;
        rowNo: string;
        bayNo: string;
        tierNo: string;
        yardBlock: {
          id: string;
          blockCode: string;
          name: string | null;
        };
      };
      assignedByUser: {
        id: string;
        name: string;
        email: string;
      } | null;
    },
  >(location: T) {
    return {
      id: location.id,
      containerVisitId: location.containerVisitId,
      startedAt: location.startedAt,
      endedAt: location.endedAt,
      source: location.source,
      recommendationId: location.recommendationId,
      yardSlot: location.yardSlot,
      assignedBy: location.assignedByUser,
    };
  }

  private visitNotFound(): NotFoundException {
    return new NotFoundException({
      code: YARD_ERROR_CODES.VISIT_NOT_FOUND,
      message: 'Không tìm thấy Container Visit.',
    });
  }
}
