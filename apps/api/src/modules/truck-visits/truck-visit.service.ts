import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  ContainerVisitStatus,
  MovementOrderStatus,
  Prisma,
  TruckVisitStatus,
  TruckVisitType,
} from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { ROLE_CODES } from '../../common/constants/role-codes.constants';
import { getPaginationMeta } from '../../common/dto/pagination-query.dto';
import { CONTAINER_EVENT_TYPES } from '../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../containers/services/container-event.service';
import { TRUCK_VISIT_ERROR_CODES } from './constants/truck-visit-error-codes.constants';
import {
  TRUCK_VISIT_DETAIL_INCLUDE,
  TRUCK_VISIT_LIST_INCLUDE,
} from './constants/truck-visit-includes.constants';
import { ArriveTruckVisitDto } from './dto/arrive-truck-visit.dto';
import { CancelTruckVisitDto } from './dto/cancel-truck-visit.dto';
import { CreateTruckVisitDto } from './dto/create-truck-visit.dto';
import { QueryTruckVisitsDto } from './dto/query-truck-visits.dto';
import { TruckVisitStatePolicy } from './policies/truck-visit-state.policy';
import { generateTruckVisitCode } from './utils/truck-visit-code.util';
import { buildTruckVisitListOrderBy, buildTruckVisitListWhere } from './utils/truck-visit-list-query.util';
import { toStatusCounts } from '../../common/utils/status-counts.util';
import { NotificationTriggerService } from '../notifications/services/notification-trigger.service';

@Injectable()
export class TruckVisitService {
  private readonly logger = new Logger(TruckVisitService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly statePolicy: TruckVisitStatePolicy,
    private readonly containerEventService: ContainerEventService,
    private readonly notificationTriggerService: NotificationTriggerService,
  ) {}

  async findAll(icdId: string, query: QueryTruckVisitsDto) {
    const page = query.page || 1;
    const pageSize = query.pageSize;
    const skip = (page - 1) * pageSize;
    const where = buildTruckVisitListWhere(icdId, query);
    const countWhere = buildTruckVisitListWhere(icdId, query, { includeStatus: false });

    const [total, items, groups] = await Promise.all([
      this.prisma.truckVisit.count({ where }),
      this.prisma.truckVisit.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: buildTruckVisitListOrderBy(query),
        include: TRUCK_VISIT_LIST_INCLUDE,
      }),
      this.prisma.truckVisit.groupBy({ by: ['status'], where: countWhere, _count: { _all: true } }),
    ]);

    return {
      data: items,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(TruckVisitStatus), groups),
      },
    };
  }

  async findById(icdId: string, visitId: string) {
    const visit = await this.prisma.truckVisit.findFirst({
      where: {
        id: visitId,
        icdId,
      },
      include: TRUCK_VISIT_DETAIL_INCLUDE,
    });

    if (!visit) {
      throw new NotFoundException({
        code: TRUCK_VISIT_ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy chuyến xe (Truck Visit).',
      });
    }

    return visit;
  }

  async create(icdId: string, actorId: string, dto: CreateTruckVisitDto) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Validate unique container visits in request
      const uniqueContainerIds = Array.from(new Set(dto.containerVisitIds));
      if (uniqueContainerIds.length !== dto.containerVisitIds.length) {
        throw new BadRequestException({
          code: TRUCK_VISIT_ERROR_CODES.DUPLICATE_CONTAINER_IN_REQUEST,
          message: 'Danh sách container visit có phần tử trùng lặp.',
        });
      }

      // Check transporter if provided
      if (dto.transporterId) {
        const transporter = await tx.transporter.findFirst({
          where: { id: dto.transporterId, active: true },
        });
        if (!transporter) {
          throw new BadRequestException({
            code: TRUCK_VISIT_ERROR_CODES.INVALID_STATE,
            message: 'Đơn vị vận tải không hợp lệ hoặc đã bị vô hiệu hóa.',
          });
        }
      }

      // Validate each container visit
      for (const containerVisitId of uniqueContainerIds) {
        const containerVisit = await tx.containerVisit.findFirst({
          where: {
            id: containerVisitId,
            icdId,
          },
          include: {
            container: true,
            movementOrders: {
              where: {
                status: MovementOrderStatus.AUTHORIZED,
              },
              orderBy: {
                createdAt: 'desc',
              },
            },
            truckVisitLinks: {
              include: {
                truckVisit: true,
              },
            },
          },
        });

        if (!containerVisit) {
          throw new NotFoundException({
            code: TRUCK_VISIT_ERROR_CODES.INVALID_CONTAINER_VISIT,
            message: `Không tìm thấy Container Visit ID: ${containerVisitId}`,
          });
        }

        // Must be AUTHORIZED state
        if (containerVisit.state !== ContainerVisitStatus.AUTHORIZED) {
          throw new BadRequestException({
            code: TRUCK_VISIT_ERROR_CODES.CONTAINER_NOT_AUTHORIZED,
            message: `Container ${containerVisit.container.containerNumber} chưa được AUTHORIZED (trạng thái hiện tại: ${containerVisit.state}).`,
          });
        }

        // Must have a valid, non-expired AUTHORIZED Movement Order
        const now = new Date();
        const activeOrder = containerVisit.movementOrders.find(
          (order) => !order.expiresAt || order.expiresAt > now,
        );

        if (!activeOrder) {
          throw new BadRequestException({
            code: TRUCK_VISIT_ERROR_CODES.MOVEMENT_ORDER_EXPIRED_OR_MISSING,
            message: `Container ${containerVisit.container.containerNumber} không có Movement Order hợp lệ hoặc lệnh đã hết hạn.`,
          });
        }

        // Must not be attached to an active Gate-in TruckVisit
        const activeStatuses: TruckVisitStatus[] = [
          TruckVisitStatus.SCHEDULED,
          TruckVisitStatus.ARRIVED,
          TruckVisitStatus.IN_PROGRESS,
        ];

        const activeTruckVisit = containerVisit.truckVisitLinks.find(
          (link) => link.truckVisit && activeStatuses.includes(link.truckVisit.status),
        );

        if (activeTruckVisit) {
          throw new ConflictException({
            code: TRUCK_VISIT_ERROR_CODES.CONTAINER_HAS_ACTIVE_TRUCK_VISIT,
            message: `Container ${containerVisit.container.containerNumber} đang nằm trong chuyến xe khác (${activeTruckVisit.truckVisit.visitCode}) chưa hoàn tất.`,
          });
        }
      }

      // Generate unique visitCode
      let visitCode = generateTruckVisitCode();
      let isUnique = false;
      let attempts = 0;
      while (!isUnique && attempts < 5) {
        const existing = await tx.truckVisit.findUnique({
          where: { visitCode },
        });
        if (!existing) {
          isUnique = true;
        } else {
          visitCode = generateTruckVisitCode();
          attempts++;
        }
      }

      // Create TruckVisit
      const createdTruckVisit = await tx.truckVisit.create({
        data: {
          icdId,
          visitCode,
          visitType: dto.visitType ?? TruckVisitType.GATE_IN,
          status: TruckVisitStatus.SCHEDULED,
          appointmentAt: dto.appointmentAt,
          vehiclePlate: dto.vehiclePlate.trim().toUpperCase(),
          trailerPlate: dto.trailerPlate ? dto.trailerPlate.trim().toUpperCase() : null,
          driverName: dto.driverName.trim(),
          driverPhone: dto.driverPhone ? dto.driverPhone.trim() : null,
          transporterId: dto.transporterId,
          gateLane: dto.gateLane ? dto.gateLane.trim() : null,
          containers: {
            create: uniqueContainerIds.map((cId, idx) => ({
              containerVisitId: cId,
              sequenceNo: idx + 1,
            })),
          },
        },
        include: TRUCK_VISIT_DETAIL_INCLUDE,
      });

      // Record container timeline events
      for (const cId of uniqueContainerIds) {
        await this.containerEventService.record(tx, {
          containerVisitId: cId,
          eventType: CONTAINER_EVENT_TYPES.TRUCK_VISIT_SCHEDULED,
          actorUserId: actorId,
          referenceType: 'truck_visit',
          referenceId: createdTruckVisit.id,
          note: `Lên lịch chuyến xe ${createdTruckVisit.visitCode} (Biển số: ${createdTruckVisit.vehiclePlate})`,
        });
      }

      return createdTruckVisit;
    });
  }

  async arrive(icdId: string, visitId: string, actorId: string, dto: ArriveTruckVisitDto) {
    const arrived = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const visit = await tx.truckVisit.findFirst({
        where: {
          id: visitId,
          icdId,
        },
        include: {
          containers: true,
        },
      });

      if (!visit) {
        throw new NotFoundException({
          code: TRUCK_VISIT_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy chuyến xe (Truck Visit).',
        });
      }

      this.statePolicy.assertCanArrive(visit.status);

      const arrivedAt = dto.arrivedAt ?? new Date();
      const gateLane = dto.gateLane ? dto.gateLane.trim() : visit.gateLane;

      const updated = await tx.truckVisit.update({
        where: { id: visitId },
        data: {
          status: TruckVisitStatus.ARRIVED,
          arrivedAt,
          gateLane,
        },
        include: TRUCK_VISIT_DETAIL_INCLUDE,
      });

      for (const c of visit.containers) {
        await this.containerEventService.record(tx, {
          containerVisitId: c.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.TRUCK_VISIT_ARRIVED,
          actorUserId: actorId,
          referenceType: 'truck_visit',
          referenceId: visit.id,
          note: `Xe đã đến cổng ICD (Làn: ${gateLane || 'N/A'})`,
        });
      }

      return updated;
    });

    // The receipt command must remain successful if notification persistence fails.
    if (arrived.visitType === TruckVisitType.GATE_IN) {
      try {
        const [recipients, visits] = await Promise.all([
          this.prisma.user.findMany({
            where: {
              icdId,
              active: true,
              AND: [
                { roles: { some: { role: { code: ROLE_CODES.GATE_STAFF, active: true } } } },
                {
                  roles: {
                    some: {
                      role: {
                        active: true,
                        permissions: {
                          some: {
                            permission: { code: PERMISSION_CODES.GATE_IN_CREATE, active: true },
                          },
                        },
                      },
                    },
                  },
                },
              ],
            },
            select: { id: true },
          }),
          this.prisma.containerVisit.findMany({
            where: {
              icdId,
              state: ContainerVisitStatus.AUTHORIZED,
              reception: null,
              truckVisitLinks: { some: { truckVisitId: arrived.id } },
            },
            select: { id: true, container: { select: { containerNumber: true } } },
          }),
        ]);
        await Promise.all(visits.flatMap((visit) => recipients.map((recipient) =>
          this.notificationTriggerService.triggerGateInWorkQueueNotification({
            icdId,
            containerVisitId: visit.id,
            containerNo: visit.container.containerNumber,
            operatorUserId: recipient.id,
          }),
        )));
      } catch (error: unknown) {
        this.logger.error(`Không tạo được thông báo nhận cổng cho chuyến xe ${arrived.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return arrived;
  }

  async cancel(icdId: string, visitId: string, actorId: string, dto: CancelTruckVisitDto) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Khóa dòng trước khi kiểm tra trạng thái: Gate-in hoặc việc hủy container có thể vừa
      // chuyển chuyến xe sang IN_PROGRESS/COMPLETED/CANCELLED. Kiểm tra trên bản đọc cũ rồi
      // ghi CANCELLED sẽ ghi đè kết quả đó.
      const [locked] = await tx.$queryRaw<{ id: string; status: TruckVisitStatus }[]>(
        Prisma.sql`SELECT id, status FROM truck_visit WHERE id = ${visitId} AND icd_id = ${icdId} FOR UPDATE`,
      );

      const visit = await tx.truckVisit.findFirst({
        where: {
          id: visitId,
          icdId,
        },
        include: {
          containers: true,
        },
      });

      if (!locked || !visit) {
        throw new NotFoundException({
          code: TRUCK_VISIT_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy chuyến xe (Truck Visit).',
        });
      }

      this.statePolicy.assertCanCancel(locked.status);

      const updated = await tx.truckVisit.update({
        where: { id: visitId },
        data: {
          status: TruckVisitStatus.CANCELLED,
        },
        include: TRUCK_VISIT_DETAIL_INCLUDE,
      });

      for (const c of visit.containers) {
        await this.containerEventService.record(tx, {
          containerVisitId: c.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.TRUCK_VISIT_CANCELLED,
          actorUserId: actorId,
          referenceType: 'truck_visit',
          referenceId: visit.id,
          note: dto.reason || 'Hủy chuyến xe (Truck Visit)',
        });
      }

      return updated;
    });
  }
}
