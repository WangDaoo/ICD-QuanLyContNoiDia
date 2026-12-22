import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentDirection,
  AppointmentStatus,
  MovementOrderStatus,
  Prisma,
  TruckVisitStatus,
} from '../../generated/prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { getPaginationMeta } from '../../common/dto/pagination-query.dto';
import { CONTAINER_ERROR_CODES } from './constants/container-error-codes.constants';
import { CONTAINER_EVENT_TYPES } from './constants/container-event-types.constants';
import { CancelContainerVisitDto } from './dtos/cancel-container-visit.dto';
import { CreateContainerVisitDto } from './dtos/create-container-visit.dto';
import { QueryContainerVisitsDto } from './dtos/query-container-visits.dto';
import { UpdateContainerVisitDto } from './dtos/update-container-visit.dto';
import { ContainerStatePolicy } from './policies/container-state.policy';
import { Iso6346Validator } from './utils/iso-6346.validator';
import { resolveTruckVisitOutcome } from '../truck-visits/utils/truck-visit-outcome.util';

/** Movement Order còn hiệu lực — hủy theo khi Container Visit bị hủy. */
const ACTIVE_MOVEMENT_ORDER_STATUSES = [MovementOrderStatus.DRAFT, MovementOrderStatus.AUTHORIZED];
const ACTIVE_TRUCK_VISIT_STATUSES: TruckVisitStatus[] = [
  TruckVisitStatus.SCHEDULED,
  TruckVisitStatus.ARRIVED,
  TruckVisitStatus.IN_PROGRESS,
];

@Injectable()
export class ContainersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(icdId: string, query: QueryContainerVisitsDto) {
    const page = query.page || 1;
    const pageSize = query.pageSize;
    const skip = (page - 1) * pageSize;

    const where: Prisma.ContainerVisitWhereInput = {
      icdId,
      ...(query.containerNumber && { container: { containerNumber: query.containerNumber } }),
      ...(query.state && { state: query.state }),
      ...(query.category && { category: query.category }),
      ...(query.isOverstay !== undefined && { isOverstay: query.isOverstay }),
      ...(query.search && {
        OR: [
          {
            container: {
              containerNumber: {
                contains: query.search.trim(),
              },
            },
          },
          {
            sealNo: {
              contains: query.search.trim(),
            },
          },
          {
            houseBl: {
              hblNumber: {
                contains: query.search.trim(),
              },
            },
          },
        ],
      }),
    };

    const [total, items] = await Promise.all([
      this.prisma.containerVisit.count({ where }),
      this.prisma.containerVisit.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          container: true,
          reception: true,
          houseBl: {
            include: {
              masterBl: {
                include: {
                  manifest: {
                    include: {
                      shippingLine: true,
                    },
                  },
                },
              },
              consignee: true,
            },
          },
        },
      }),
    ]);

    return {
      data: items,
      meta: getPaginationMeta(page, pageSize, total),
    };
  }

  async findById(icdId: string, visitId: string) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: visitId, icdId },
      include: {
        container: true,
        reception: {
          include: {
            receivedByUser: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
            truckVisit: {
              include: {
                transporter: true,
              },
            },
          },
        },
        houseBl: {
          include: {
            masterBl: {
              include: {
                manifest: {
                  include: {
                    shippingLine: true,
                  },
                },
              },
            },
            consignee: true,
            clearingAgent: true,
          },
        },
        events: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: {
            actor: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    if (!visit) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Container visit not found',
      });
    }

    return visit;
  }

  async getEvents(icdId: string, visitId: string) {
    await this.verifyVisitExists(icdId, visitId);

    return this.prisma.containerEvent.findMany({
      where: { visitId },
      orderBy: { createdAt: 'desc' },
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  async createVisit(icdId: string, actorId: string, dto: CreateContainerVisitDto) {
    const normalizedContainerNumber = Iso6346Validator.normalize(dto.containerNumber);

    if (!Iso6346Validator.validate(normalizedContainerNumber)) {
      throw new BadRequestException({
        code: CONTAINER_ERROR_CODES.INVALID_ISO_NUMBER,
        message: 'Invalid container number according to ISO 6346 specification',
      });
    }

    const createWithTransaction = () =>
      this.prisma.$transaction(
        async (tx: Prisma.TransactionClient) => {
          const documents = await this.validateDocuments(tx, icdId, dto);
          const container = await tx.container.upsert({
            where: { containerNumber: normalizedContainerNumber },
            create: {
              containerNumber: normalizedContainerNumber,
              isoCode: dto.isoCode.toUpperCase(),
              size: dto.size,
              type: dto.type,
              height: dto.height,
              tareWeight: dto.tareWeight,
              maxPayload: dto.maxPayload,
            },
            update: {},
          });

          // The physical container is shared across ICDs. Serialize active-visit checks
          // on that row and defer all specification updates until after validation.
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM container WHERE id = ${container.id} FOR UPDATE`,
          );
          const activeVisit = await tx.containerVisit.findFirst({
            where: {
              containerId: container.id,
              state: {
                notIn: ['EXITED', 'CANCELLED'],
              },
            },
          });

          if (activeVisit) {
            throw new BadRequestException({
              code: CONTAINER_ERROR_CODES.ACTIVE_VISIT_EXISTS,
              message: 'An active visit already exists for this container',
            });
          }

          await tx.container.update({
            where: { id: container.id },
            data: {
              isoCode: dto.isoCode.toUpperCase(),
              size: dto.size,
              type: dto.type,
              ...(dto.height !== undefined && { height: dto.height }),
              ...(dto.tareWeight !== undefined && { tareWeight: dto.tareWeight }),
              ...(dto.maxPayload !== undefined && { maxPayload: dto.maxPayload }),
            },
          });
          const visit = await tx.containerVisit.create({
            data: {
              icdId,
              containerId: container.id,
              ...documents,
              fullEmptyStatus: dto.fullEmptyStatus,
              sealNo: dto.sealNo,
              cargoDescription: dto.cargoDescription,
              grossWeight: dto.grossWeight,
              category: dto.category,
            },
            include: {
              container: true,
              houseBl: true,
            },
          });

          await tx.containerEvent.create({
            data: {
              visitId: visit.id,
              eventType: CONTAINER_EVENT_TYPES.VISIT_CREATED,
              toState: visit.state,
              actorId,
              note: 'Container visit registered',
            },
          });

          return visit;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    try {
      return await createWithTransaction();
    } catch (error: unknown) {
      if (!this.isContainerNumberConflict(error)) throw error;
      // Concurrent first inserts can collide before a container row exists to
      // lock. Restart once, then lock/recheck the winner's active visit normally.
      return createWithTransaction();
    }
  }

  async updateVisit(icdId: string, visitId: string, actorId: string, dto: UpdateContainerVisitDto) {
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM container_visit WHERE id = ${visitId} AND icd_id = ${icdId} FOR UPDATE`,
        );
        const visit = await this.verifyVisitExists(icdId, visitId, tx);

        if (!ContainerStatePolicy.canUpdate(visit.state)) {
          throw new BadRequestException({
            code: CONTAINER_ERROR_CODES.UPDATE_NOT_ALLOWED,
            message: `Container visit cannot be modified in state ${visit.state}`,
          });
        }

        // Unlinking an HBL retains omitted parents in Prisma. Validate those
        // effective values rather than validating an incomplete request object.
        const replacingHouseBl = dto.houseBlId != null && dto.houseBlId !== visit.houseBlId;
        const replacingMasterBl = dto.masterBlId != null && dto.masterBlId !== visit.masterBlId;
        const documents = await this.validateDocuments(tx, icdId, {
          houseBlId: dto.houseBlId !== undefined ? dto.houseBlId : visit.houseBlId,
          masterBlId:
            dto.masterBlId !== undefined
              ? dto.masterBlId
              : replacingHouseBl
                ? undefined
                : visit.masterBlId,
          manifestId:
            dto.manifestId !== undefined
              ? dto.manifestId
              : replacingHouseBl || replacingMasterBl
                ? undefined
                : visit.manifestId,
          consigneeId:
            dto.consigneeId !== undefined
              ? dto.consigneeId
              : replacingHouseBl
                ? undefined
                : visit.consigneeId,
        });
        const updated = await tx.containerVisit.update({
          where: { id: visitId },
          data: {
            ...documents,
            ...(dto.sealNo !== undefined && { sealNo: dto.sealNo }),
            ...(dto.cargoDescription !== undefined && {
              cargoDescription: dto.cargoDescription,
            }),
            ...(dto.grossWeight !== undefined && {
              grossWeight: dto.grossWeight,
            }),
            ...(dto.category !== undefined && { category: dto.category }),
            ...(dto.fullEmptyStatus !== undefined && {
              fullEmptyStatus: dto.fullEmptyStatus,
            }),
          },
          include: {
            container: true,
            houseBl: true,
          },
        });

        await tx.containerEvent.create({
          data: {
            visitId,
            eventType: CONTAINER_EVENT_TYPES.VISIT_UPDATED,
            actorId,
            metadata: dto as Prisma.InputJsonValue,
            note: dto.note || 'Container visit updated',
          },
        });

        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async cancelVisit(icdId: string, visitId: string, actorId: string, dto: CancelContainerVisitDto) {
    return this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM container_visit WHERE id = ${visitId} AND icd_id = ${icdId} FOR UPDATE`,
        );
        const visit = await this.verifyVisitExists(icdId, visitId, tx);

        if (!ContainerStatePolicy.canCancel(visit.state)) {
          throw new BadRequestException({
            code: CONTAINER_ERROR_CODES.CANCEL_NOT_ALLOWED,
            message: `Container visit cannot be cancelled in state ${visit.state}`,
          });
        }

        // Lệnh điều chuyển còn hiệu lực không dùng được nữa khi visit bị hủy — hủy theo
        // trong cùng transaction. Mọi thao tác đổi trạng thái lệnh đều lock visit trước,
        // nên đã giữ lock ở trên thì không lệnh nào đổi trạng thái giữa chừng.
        const cancelledOrderIds = await this.cancelActiveMovementOrders(
          tx,
          visitId,
          actorId,
          dto.reason,
        );

        const updated = await tx.containerVisit.update({
          where: { id: visitId },
          data: {
            state: 'CANCELLED',
          },
          include: {
            container: true,
            houseBl: true,
          },
        });

        await tx.containerEvent.create({
          data: {
            visitId,
            eventType: CONTAINER_EVENT_TYPES.VISIT_CANCELLED,
            fromState: visit.state,
            toState: 'CANCELLED',
            actorId,
            ...(cancelledOrderIds.length > 0 && {
              metadata: { cancelledMovementOrderIds: cancelledOrderIds },
            }),
            note: dto.reason,
          },
        });

        await this.settleActiveTruckVisits(tx, visitId, actorId);

        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  /**
   * Hủy các Movement Order DRAFT/AUTHORIZED của visit (visit phải đang được lock).
   * Ghi sự kiện MOVEMENT_ORDER_CANCELLED cho từng lệnh để danh sách lệnh hiện lý do hủy.
   */
  private async cancelActiveMovementOrders(
    tx: Prisma.TransactionClient,
    visitId: string,
    actorId: string,
    reason: string,
  ): Promise<string[]> {
    const orders = await tx.movementOrder.findMany({
      where: { containerVisitId: visitId, status: { in: ACTIVE_MOVEMENT_ORDER_STATUSES } },
      select: { id: true },
    });
    if (orders.length === 0) return [];

    const orderIds = orders.map((order) => order.id);
    const cancelled = await tx.movementOrder.updateMany({
      where: { id: { in: orderIds }, status: { in: ACTIVE_MOVEMENT_ORDER_STATUSES } },
      data: { status: MovementOrderStatus.CANCELLED },
    });
    if (cancelled.count !== orderIds.length) {
      throw new ConflictException({
        code: CONTAINER_ERROR_CODES.INVALID_STATE,
        message: 'Movement Order của container vừa thay đổi trạng thái. Vui lòng tải lại dữ liệu.',
      });
    }

    for (const orderId of orderIds) {
      await tx.containerEvent.create({
        data: {
          visitId,
          eventType: CONTAINER_EVENT_TYPES.MOVEMENT_ORDER_CANCELLED,
          actorId,
          metadata: { referenceType: 'movement_order', referenceId: orderId },
          note: `Hủy theo Container Visit: ${reason.trim()}`,
        },
      });
    }
    return orderIds;
  }

  /**
   * Chuyến xe chứa visit vừa hủy có thể không còn container nào chờ Gate-in: khi đó chuyến
   * tự hoàn tất (còn container đã Gate-in) hoặc tự hủy (mọi container đều bị hủy), để không
   * kẹt ở trạng thái active. Khóa theo thứ tự container_visit → truck_visit như luồng Gate-in.
   */
  private async settleActiveTruckVisits(
    tx: Prisma.TransactionClient,
    visitId: string,
    actorId: string,
  ): Promise<void> {
    const links = await tx.truckVisitContainer.findMany({
      where: { containerVisitId: visitId, truckVisit: { status: { in: ACTIVE_TRUCK_VISIT_STATUSES } } },
      select: { truckVisitId: true },
    });

    for (const { truckVisitId } of links) {
      const [locked] = await tx.$queryRaw<{ id: string; status: TruckVisitStatus }[]>(
        Prisma.sql`SELECT id, status FROM truck_visit WHERE id = ${truckVisitId} FOR UPDATE`,
      );
      // Chuyến có thể vừa kết thúc giữa lúc tìm và lúc lấy được khóa.
      if (!locked || !ACTIVE_TRUCK_VISIT_STATUSES.includes(locked.status)) continue;

      const members = await tx.truckVisitContainer.findMany({
        where: { truckVisitId },
        select: { containerVisitId: true, containerVisit: { select: { state: true } } },
      });
      const outcome = resolveTruckVisitOutcome(members.map((m) => m.containerVisit.state));

      // Chỉ chuyển theo máy trạng thái Truck Visit: hoàn tất từ IN_PROGRESS, hủy từ SCHEDULED/ARRIVED.
      if (outcome === 'COMPLETE' && locked.status === TruckVisitStatus.IN_PROGRESS) {
        await tx.truckVisit.update({
          where: { id: truckVisitId },
          data: { status: TruckVisitStatus.COMPLETED, completedAt: new Date() },
        });
        // Giống TruckAppointmentService.completeByTruckVisitInTx (không inject được vì
        // TruckVisitsModule đã import ContainersModule).
        await tx.truckAppointment.updateMany({
          where: {
            truckVisitId,
            direction: AppointmentDirection.IN,
            status: AppointmentStatus.CHECKED_IN,
          },
          data: { status: AppointmentStatus.COMPLETED },
        });
      } else if (
        outcome === 'CANCEL' &&
        (locked.status === TruckVisitStatus.SCHEDULED || locked.status === TruckVisitStatus.ARRIVED)
      ) {
        await tx.truckVisit.update({
          where: { id: truckVisitId },
          data: { status: TruckVisitStatus.CANCELLED },
        });
        for (const member of members) {
          await tx.containerEvent.create({
            data: {
              visitId: member.containerVisitId,
              eventType: CONTAINER_EVENT_TYPES.TRUCK_VISIT_CANCELLED,
              actorId,
              metadata: { referenceType: 'truck_visit', referenceId: truckVisitId },
              note: 'Hủy chuyến xe vì mọi container trong chuyến đã bị hủy',
            },
          });
        }
      }
    }
  }

  private isContainerNumberConflict(error: unknown): boolean {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
      return false;
    }
    const target = error.meta?.target;
    if (Array.isArray(target)) {
      return (
        target.length === 1 && (target[0] === 'containerNumber' || target[0] === 'container_number')
      );
    }
    if (target === 'container_container_number_key') return true;
    const adapterError = error.meta?.driverAdapterError;
    if (typeof adapterError !== 'object' || adapterError === null || !('cause' in adapterError))
      return false;
    const cause = adapterError.cause;
    if (
      typeof cause !== 'object' ||
      cause === null ||
      !('kind' in cause) ||
      cause.kind !== 'UniqueConstraintViolation' ||
      !('constraint' in cause)
    )
      return false;
    const constraint = cause.constraint;
    return (
      typeof constraint === 'object' &&
      constraint !== null &&
      'index' in constraint &&
      constraint.index === 'container_container_number_key'
    );
  }

  private async validateDocuments(
    tx: Prisma.TransactionClient,
    icdId: string,
    input: {
      houseBlId?: string | null;
      masterBlId?: string | null;
      manifestId?: string | null;
      consigneeId?: string | null;
    },
  ) {
    const mismatch = () =>
      new BadRequestException({
        code: CONTAINER_ERROR_CODES.DOCUMENT_CHAIN_MISMATCH,
        message: 'Manifest, MBL, HBL và chủ hàng phải thuộc cùng hồ sơ.',
      });
    if (input.houseBlId) {
      const houseBl = await tx.houseBl.findFirst({
        where: { id: input.houseBlId, masterBl: { manifest: { icdId } } },
        include: { masterBl: { select: { id: true, manifestId: true } } },
      });
      if (!houseBl)
        throw new NotFoundException({
          code: CONTAINER_ERROR_CODES.HOUSE_BL_NOT_FOUND,
          message: 'Không tìm thấy HBL trong ICD hiện tại.',
        });
      if (
        (input.masterBlId != null && input.masterBlId !== houseBl.masterBlId) ||
        (input.manifestId != null && input.manifestId !== houseBl.masterBl.manifestId) ||
        (input.consigneeId != null && input.consigneeId !== houseBl.consigneeId)
      )
        throw mismatch();
      return {
        houseBlId: houseBl.id,
        masterBlId: houseBl.masterBlId,
        manifestId: houseBl.masterBl.manifestId,
        consigneeId: houseBl.consigneeId,
      };
    }
    let manifestId = input.manifestId;
    if (input.masterBlId) {
      const masterBl = await tx.masterBl.findFirst({
        where: { id: input.masterBlId, manifest: { icdId } },
      });
      if (!masterBl)
        throw new NotFoundException({
          code: CONTAINER_ERROR_CODES.DOCUMENT_NOT_FOUND,
          message: 'Không tìm thấy MBL trong ICD hiện tại.',
        });
      if (manifestId != null && manifestId !== masterBl.manifestId) throw mismatch();
      manifestId = masterBl.manifestId;
    }
    if (manifestId && !(await tx.manifest.findFirst({ where: { id: manifestId, icdId } }))) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.DOCUMENT_NOT_FOUND,
        message: 'Không tìm thấy Manifest trong ICD hiện tại.',
      });
    }
    if (
      input.consigneeId &&
      !(await tx.consignee.findUnique({ where: { id: input.consigneeId } }))
    ) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.DOCUMENT_NOT_FOUND,
        message: 'Không tìm thấy chủ hàng.',
      });
    }
    return {
      houseBlId: input.houseBlId,
      masterBlId: input.masterBlId,
      manifestId,
      consigneeId: input.consigneeId,
    };
  }

  private async verifyVisitExists(
    icdId: string,
    visitId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const visit = await db.containerVisit.findFirst({
      where: { id: visitId, icdId },
    });

    if (!visit) {
      throw new NotFoundException({
        code: CONTAINER_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Container visit not found',
      });
    }

    return visit;
  }
}
