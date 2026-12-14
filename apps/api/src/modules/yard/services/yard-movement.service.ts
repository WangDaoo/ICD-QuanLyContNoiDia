import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, YardLocationSource, YardMovementStatus } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { YARD_ERROR_CODES } from '../constants/yard-error-codes.constants';
import type { CancelYardMovementDto } from '../dto/cancel-yard-movement.dto';
import type { QueryYardMovementsDto } from '../dto/query-yard-movements.dto';
import type { RequestYardMovementDto } from '../dto/request-yard-movement.dto';
import { YardMovementPolicy } from '../policies/yard-movement.policy';
import { YardLocationService } from './yard-location.service';
import { buildOccupancyMap, checkFootprint, footprintLockSlotIds, type FootprintContainerSize } from '../utils/yard-footprint.util';
import { YardFootprintService } from './yard-footprint.service';

@Injectable()
export class YardMovementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly movementPolicy: YardMovementPolicy,
    private readonly locationService: YardLocationService,
    private readonly containerEventService: ContainerEventService,
    private readonly footprintService: YardFootprintService,
  ) {}

  async requestMovement(visitId: string, dto: RequestYardMovementDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM container_visit WHERE id = ${visitId} AND icd_id = ${actor.icdId} FOR UPDATE`);
    const visit = await tx.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId: actor.icdId,
      },
      include: {
        container: true,
        reception: true,
        locationLogs: {
          where: { endedAt: null },
          include: { yardSlot: { include: { yardBlock: true } } },
        },
        yardMovements: {
          where: {
            status: { in: [YardMovementStatus.PENDING, YardMovementStatus.IN_PROGRESS] },
          },
        },
      },
    });

    if (!visit) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    const currentActiveLocation = visit.locationLogs[0] ?? null;

    // Hình học ô (block/row/bay/tier) không đổi trong giao dịch → đọc chưa khoá để tính tập ô cần khoá,
    // rồi khoá ô đích + bay trước (có thể đang neo cont 40ft che sang) + bay kế (nếu cont 40/45ft), id tăng dần.
    const containerSize = visit.container.size as FootprintContainerSize;
    const toSlotRef = await tx.yardSlot.findFirst({
      where: { id: dto.toSlotId, yardBlock: { icdId: actor.icdId } },
      select: { yardBlockId: true, rowNo: true, bayNo: true, tierNo: true, slotCode: true, operational: true, supportedContainerType: true },
    });
    if (!toSlotRef) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.SLOT_NOT_FOUND,
        message: 'Không tìm thấy Yard Slot đích.',
      });
    }
    const geometry = await this.footprintService.loadSnapshot(tx, actor.icdId, [toSlotRef.yardBlockId]);
    const geometryTarget = geometry.slots.find((s) => s.id === dto.toSlotId);
    await this.footprintService.lockSlots(
      tx,
      actor.icdId,
      footprintLockSlotIds(geometryTarget ?? { id: dto.toSlotId, ...toSlotRef }, containerSize, geometry.slots),
    );
    const toSlot = await tx.yardSlot.findFirst({
      where: {
        id: dto.toSlotId,
        yardBlock: { icdId: actor.icdId },
      },
      include: {
        yardBlock: true,
        locationLogs: {
          where: { endedAt: null },
        },
      },
    });

    if (!toSlot) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.SLOT_NOT_FOUND,
        message: 'Không tìm thấy Yard Slot đích.',
      });
    }

    // Đọc chỗ đứng SAU khi khoá.
    const snapshot = await this.footprintService.loadSnapshot(tx, actor.icdId, [toSlot.yardBlockId]);
    const footprint = checkFootprint({
      target: toSlot,
      containerSize,
      containerType: String(visit.container.type),
      slots: snapshot.slots,
      occupancy: buildOccupancyMap(snapshot.slots, snapshot.placements),
      ignoreVisitId: visit.id,
    });
    const validation = this.movementPolicy.validateCanRequestMovement({
      visit: {
        state: visit.state,
        containerType: visit.container.type,
        effectiveGrossWeight:
          visit.reception?.actualWeight !== null && visit.reception?.actualWeight !== undefined
            ? Number(visit.reception.actualWeight)
            : visit.grossWeight !== null && visit.grossWeight !== undefined
              ? Number(visit.grossWeight)
              : null,
      },
      currentSlotId: currentActiveLocation?.yardSlotId ?? null,
      toSlot: {
        id: toSlot.id,
        slotCode: toSlot.slotCode,
        operational: toSlot.operational,
        blockOperational: toSlot.yardBlock.operational,
        supportedContainerType: toSlot.supportedContainerType,
        reeferPower: toSlot.reeferPower,
        maxWeight:
          toSlot.maxWeight !== null && toSlot.maxWeight !== undefined
            ? Number(toSlot.maxWeight)
            : null,
        isOccupied: toSlot.locationLogs.length > 0,
        footprint,
      },
      activeMovementExists: visit.yardMovements.length > 0,
    });

    if (!validation.valid) {
      throw new ConflictException({
        code: validation.errorCode,
        message: validation.message,
      });
    }

    const movement = await tx.yardMovement.create({
      data: {
        containerVisitId: visit.id,
        fromSlotId: currentActiveLocation!.yardSlotId,
        toSlotId: toSlot.id,
        status: YardMovementStatus.PENDING,
        reason: dto.reason,
        createdById: actor.id,
      },
      include: {
        fromSlot: { include: { yardBlock: true } },
        toSlot: { include: { yardBlock: true } },
        createdByUser: { select: { id: true, name: true, email: true } },
      },
    });

    await this.containerEventService.record(tx, {
      containerVisitId: visit.id,
      eventType: CONTAINER_EVENT_TYPES.YARD_MOVEMENT_REQUESTED,
      actorUserId: actor.id,
      referenceType: 'yard_movement',
      referenceId: movement.id,
      metadataJson: {
        movementId: movement.id,
        fromSlotId: movement.fromSlotId,
        toSlotId: movement.toSlotId,
        reason: movement.reason,
      },
      note: `Yêu cầu đảo chuyển từ vị trí ${this.locationService.formatSlotCode(movement.fromSlot)} sang ${this.locationService.formatSlotCode(movement.toSlot)}`,
    });

    return movement;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async startMovement(movementId: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const identity = await tx.yardMovement.findFirst({ where: { id: movementId, containerVisit: { icdId: actor.icdId } }, select: { containerVisitId: true } });
      if (!identity) throw new NotFoundException({ code: YARD_ERROR_CODES.MOVEMENT_NOT_FOUND, message: 'Không tìm thấy yêu cầu đảo chuyển bãi.' });
      await tx.$queryRaw(Prisma.sql`SELECT id FROM container_visit WHERE id = ${identity.containerVisitId} AND icd_id = ${actor.icdId} FOR UPDATE`);
    const movement = await tx.yardMovement.findFirst({
      where: {
        id: movementId,
        containerVisit: { icdId: actor.icdId },
      },
      include: {
        containerVisit: true,
        fromSlot: { include: { yardBlock: true } },
        toSlot: { include: { yardBlock: true } },
      },
    });

    if (!movement) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.MOVEMENT_NOT_FOUND,
        message: 'Không tìm thấy yêu cầu đảo chuyển bãi.',
      });
    }

    const validation = this.movementPolicy.validateCanStartMovement(movement.status);
    if (!validation.valid) {
      throw new ConflictException({
        code: validation.errorCode,
        message: validation.message,
      });
    }

    const updated = await tx.yardMovement.update({
      where: { id: movement.id },
      data: {
        status: YardMovementStatus.IN_PROGRESS,
        startedAt: new Date(),
      },
      include: {
        fromSlot: { include: { yardBlock: true } },
        toSlot: { include: { yardBlock: true } },
      },
    });

    await this.containerEventService.record(tx, {
      containerVisitId: movement.containerVisitId,
      eventType: CONTAINER_EVENT_TYPES.YARD_MOVEMENT_STARTED,
      actorUserId: actor.id,
      referenceType: 'yard_movement',
      referenceId: movement.id,
      metadataJson: {
        movementId: movement.id,
      },
      note: `Bắt đầu đảo chuyển sang vị trí ${this.locationService.formatSlotCode(movement.toSlot)}`,
    });

    return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async completeMovement(movementId: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const identity = await tx.yardMovement.findFirst({
        where: { id: movementId, containerVisit: { icdId: actor.icdId } },
        select: {
          containerVisitId: true,
          fromSlotId: true,
          toSlotId: true,
          toSlot: { select: { yardBlockId: true, rowNo: true, bayNo: true, tierNo: true, slotCode: true, operational: true, supportedContainerType: true } },
          containerVisit: { select: { container: { select: { size: true } } } },
        },
      });
      if (!identity) throw new NotFoundException({ code: YARD_ERROR_CODES.MOVEMENT_NOT_FOUND, message: 'Không tìm thấy yêu cầu đảo chuyển bãi.' });
      await tx.$queryRaw(Prisma.sql`SELECT id FROM container_visit WHERE id = ${identity.containerVisitId} AND icd_id = ${actor.icdId} FOR UPDATE`);

      // Khoá ô nguồn + dấu chân ô đích (ô đích, bay trước, bay kế nếu 40/45ft) theo id tăng dần.
      const containerSize = identity.containerVisit.container.size as FootprintContainerSize;
      const geometry = await this.footprintService.loadSnapshot(tx, actor.icdId, [identity.toSlot.yardBlockId]);
      const geometryTarget = geometry.slots.find((s) => s.id === identity.toSlotId);
      const footprintIds = footprintLockSlotIds(
        geometryTarget ?? { id: identity.toSlotId, ...identity.toSlot },
        containerSize,
        geometry.slots,
      );
      await this.footprintService.lockSlots(
        tx,
        actor.icdId,
        [...new Set([identity.fromSlotId, ...footprintIds])].sort(),
      );
      // Read current state only after the visit and both slots are locked.
      const movement = await tx.yardMovement.findFirst({
        where: {
          id: movementId,
          containerVisit: { icdId: actor.icdId },
        },
        include: {
          containerVisit: {
            include: {
              container: true,
              reception: true,
            },
          },
          fromSlot: { include: { yardBlock: true } },
          toSlot: {
            include: {
              yardBlock: true,
              locationLogs: { where: { endedAt: null } },
            },
          },
        },
      });

      if (!movement) {
        throw new NotFoundException({
          code: YARD_ERROR_CODES.MOVEMENT_NOT_FOUND,
          message: 'Không tìm thấy yêu cầu đảo chuyển bãi.',
        });
      }

      const validation = this.movementPolicy.validateCanCompleteMovement(movement.status);
      if (!validation.valid) {
        throw new ConflictException({
          code: validation.errorCode,
          message: validation.message,
        });
      }

      // A pending movement does not freeze slot configuration or container data.
      // Reuse the complete request policy after acquiring the destination lock.
      const snapshot = await this.footprintService.loadSnapshot(tx, actor.icdId, [movement.toSlot.yardBlockId]);
      const footprint = checkFootprint({
        target: movement.toSlot,
        containerSize,
        containerType: String(movement.containerVisit.container.type),
        slots: snapshot.slots,
        occupancy: buildOccupancyMap(snapshot.slots, snapshot.placements),
        ignoreVisitId: movement.containerVisitId,
      });
      const destinationValidation = this.movementPolicy.validateCanRequestMovement({
        visit: {
          state: movement.containerVisit.state,
          containerType: movement.containerVisit.container.type,
          effectiveGrossWeight: movement.containerVisit.reception?.actualWeight != null
            ? Number(movement.containerVisit.reception.actualWeight)
            : movement.containerVisit.grossWeight != null ? Number(movement.containerVisit.grossWeight) : null,
        },
        currentSlotId: movement.fromSlotId,
        toSlot: {
          id: movement.toSlot.id,
          slotCode: movement.toSlot.slotCode,
          operational: movement.toSlot.operational,
          blockOperational: movement.toSlot.yardBlock.operational,
          supportedContainerType: movement.toSlot.supportedContainerType,
          reeferPower: movement.toSlot.reeferPower,
          maxWeight: movement.toSlot.maxWeight != null ? Number(movement.toSlot.maxWeight) : null,
          isOccupied: movement.toSlot.locationLogs.length > 0,
          footprint,
        },
        activeMovementExists: false, // The current order is the operation being completed.
      });
      if (!destinationValidation.valid) {
        throw new ConflictException({
          code: destinationValidation.errorCode,
          message: destinationValidation.message,
        });
      }

      const currentLocation = await tx.containerLocationLog.findFirst({ where: { containerVisitId: movement.containerVisitId, endedAt: null } });
      if (movement.containerVisit.state !== 'IN_YARD' || currentLocation?.yardSlotId !== movement.fromSlotId) {
        throw new ConflictException({ message: 'Vị trí hoặc trạng thái container đã thay đổi. Hãy tải lại lệnh.' });
      }
      const now = new Date();

      // End previous location
      await tx.containerLocationLog.updateMany({
        where: {
          containerVisitId: movement.containerVisitId,
          endedAt: null,
        },
        data: {
          endedAt: now,
        },
      });

      // Create new location
      const newLocation = await tx.containerLocationLog.create({
        data: {
          containerVisitId: movement.containerVisitId,
          yardSlotId: movement.toSlotId,
          source: YardLocationSource.MOVEMENT,
          assignedById: actor.id,
          startedAt: now,
        },
      });

      const formattedLocation = this.locationService.formatSlotCode(movement.toSlot);

      // Update movement status
      const completedMovement = await tx.yardMovement.update({
        where: { id: movement.id },
        data: {
          status: YardMovementStatus.COMPLETED,
          completedAt: now,
          completedById: actor.id,
          startedAt: movement.startedAt ?? now,
        },
        include: {
          fromSlot: { include: { yardBlock: true } },
          toSlot: { include: { yardBlock: true } },
          completedByUser: { select: { id: true, name: true, email: true } },
        },
      });

      await this.containerEventService.record(tx, {
        containerVisitId: movement.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.YARD_MOVED,
        actorUserId: actor.id,
        referenceType: 'container_location_log',
        referenceId: newLocation.id,
        metadataJson: {
          movementId: movement.id,
          fromSlotId: movement.fromSlotId,
          toSlotId: movement.toSlotId,
          locationLogId: newLocation.id,
          newLocation: formattedLocation,
        },
        note: `Hoàn tất đảo chuyển container sang vị trí ${formattedLocation}`,
      });

      return completedMovement;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async cancelMovement(movementId: string, dto: CancelYardMovementDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const identity = await tx.yardMovement.findFirst({ where: { id: movementId, containerVisit: { icdId: actor.icdId } }, select: { containerVisitId: true } });
      if (!identity) throw new NotFoundException({ code: YARD_ERROR_CODES.MOVEMENT_NOT_FOUND, message: 'Không tìm thấy yêu cầu đảo chuyển bãi.' });
      await tx.$queryRaw(Prisma.sql`SELECT id FROM container_visit WHERE id = ${identity.containerVisitId} AND icd_id = ${actor.icdId} FOR UPDATE`);
    const movement = await tx.yardMovement.findFirst({
      where: {
        id: movementId,
        containerVisit: { icdId: actor.icdId },
      },
    });

    if (!movement) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.MOVEMENT_NOT_FOUND,
        message: 'Không tìm thấy yêu cầu đảo chuyển bãi.',
      });
    }

    const validation = this.movementPolicy.validateCanCancelMovement(movement.status);
    if (!validation.valid) {
      throw new ConflictException({
        code: validation.errorCode,
        message: validation.message,
      });
    }

    const cancelled = await tx.yardMovement.update({
      where: { id: movement.id },
      data: {
        status: YardMovementStatus.CANCELLED,
        reason: dto.reason ?? movement.reason,
      },
      include: {
        fromSlot: { include: { yardBlock: true } },
        toSlot: { include: { yardBlock: true } },
      },
    });

    await this.containerEventService.record(tx, {
      containerVisitId: movement.containerVisitId,
      eventType: CONTAINER_EVENT_TYPES.YARD_MOVEMENT_CANCELLED,
      actorUserId: actor.id,
      referenceType: 'yard_movement',
      referenceId: movement.id,
      metadataJson: {
        movementId: movement.id,
        reason: dto.reason,
      },
      note: `Đã hủy yêu cầu đảo chuyển container. Lý do: ${dto.reason ?? 'Không có'}`,
    });

    return cancelled;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async findMovements(query: QueryYardMovementsDto, actor: AuthenticatedUser) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.YardMovementWhereInput = {
      containerVisit: {
        icdId: actor.icdId,
        ...(query.containerVisitId ? { id: query.containerVisitId } : {}),
      },
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.yardMovement.count({ where }),
      this.prisma.yardMovement.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          containerVisit: {
            include: {
              container: true,
            },
          },
          fromSlot: { include: { yardBlock: true } },
          toSlot: { include: { yardBlock: true } },
          createdByUser: { select: { id: true, name: true, email: true } },
          completedByUser: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);

    return {
      items,
      meta: getPaginationMeta(page, pageSize, total),
    };
  }

  async getMovementById(movementId: string, actor: AuthenticatedUser) {
    const movement = await this.prisma.yardMovement.findFirst({
      where: {
        id: movementId,
        containerVisit: { icdId: actor.icdId },
      },
      include: {
        containerVisit: {
          include: {
            container: true,
          },
        },
        fromSlot: { include: { yardBlock: true } },
        toSlot: { include: { yardBlock: true } },
        createdByUser: { select: { id: true, name: true, email: true } },
        completedByUser: { select: { id: true, name: true, email: true } },
      },
    });

    if (!movement) {
      throw new NotFoundException({
        code: YARD_ERROR_CODES.MOVEMENT_NOT_FOUND,
        message: 'Không tìm thấy yêu cầu đảo chuyển bãi.',
      });
    }

    return movement;
  }
}
