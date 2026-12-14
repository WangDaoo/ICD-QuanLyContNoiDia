import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentDirection, AppointmentStatus, ReleaseOrderStatus, TruckVisitStatus } from '../../../generated/prisma/enums';
import type { Prisma } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { PrismaService } from '../../../database/prisma.service';
import { TRUCK_APPOINTMENT_ERROR_CODES } from '../constants/truck-appointment-error-codes.constants';
import type { CreateTruckAppointmentDto } from '../dtos/create-truck-appointment.dto';
import { toStatusCounts } from '../../../common/utils/status-counts.util';
import {
  buildTruckAppointmentListOrderBy,
  buildTruckAppointmentListWhere,
  type TruckAppointmentListQuery,
} from '../utils/truck-appointment-list-query.util';

export interface QueryTruckAppointmentsParams extends TruckAppointmentListQuery {
  page?: number;
  pageSize?: number;
}

// Alias so the controller DTO (which extends PaginationQueryDto) is structurally compatible
export type QueryTruckAppointmentsDto = QueryTruckAppointmentsParams;

/** Lịch hẹn còn mở: gate-in/gate-out còn được phép cập nhật. */
const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.BOOKED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
];

@Injectable()
export class TruckAppointmentService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(actor: AuthenticatedUser, params: QueryTruckAppointmentsParams = {}) {
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 50;
    const skip = (page - 1) * pageSize;
    const where = buildTruckAppointmentListWhere(actor.icdId, params);
    const countWhere = buildTruckAppointmentListWhere(actor.icdId, params, { includeStatus: false });

    const [total, items, groups] = await Promise.all([
      this.prisma.truckAppointment.count({ where }),
      this.prisma.truckAppointment.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: buildTruckAppointmentListOrderBy(params),
        include: {
          transporter: true,
          truckVisit: true,
          releaseOrder: { select: { id: true, referenceNumber: true, status: true } },
          createdBy: { select: { id: true, name: true, email: true } },
        },
      }),
      this.prisma.truckAppointment.groupBy({ by: ['status'], where: countWhere, _count: { _all: true } }),
    ]);

    return {
      data: items,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(Object.values(AppointmentStatus), groups),
      },
    };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const appt = await this.prisma.truckAppointment.findFirst({
      where: { id, siteId: actor.icdId },
      include: {
        transporter: true,
        truckVisit: true,
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });

    if (!appt) {
      throw new NotFoundException({
        code: TRUCK_APPOINTMENT_ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy lịch hẹn xe tải.',
      });
    }

    return appt;
  }

  async create(dto: CreateTruckAppointmentDto, actor: AuthenticatedUser) {
    const slotStart = new Date(dto.slotStart);
    const slotEnd = new Date(dto.slotEnd);

    const direction = dto.direction ?? AppointmentDirection.IN;

    // Spec §10: lịch IN không gắn Release Order; lịch OUT phải có container hoặc Release Order
    if (direction === AppointmentDirection.IN && dto.releaseOrderId) {
      throw new BadRequestException({
        code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_ALLOWED_FOR_IN,
        message: 'Lịch hẹn nhập (IN) không được gắn Lệnh xuất hàng.',
      });
    }
    if (direction === AppointmentDirection.OUT && !dto.containerNumber && !dto.releaseOrderId) {
      throw new BadRequestException({
        code: TRUCK_APPOINTMENT_ERROR_CODES.OUT_TARGET_REQUIRED,
        message: 'Lịch hẹn xuất (OUT) cần số container hoặc Lệnh xuất hàng.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      // Atomic conflict check + create to prevent TOCTOU race conditions
      if (dto.transporterId) {
        const conflict = await tx.truckAppointment.findFirst({
          where: {
            siteId: actor.icdId,
            transporterId: dto.transporterId,
            status: { notIn: [AppointmentStatus.CANCELLED] },
            OR: [
              { slotStart: { lt: slotEnd }, slotEnd: { gt: slotStart } },
            ],
          },
        });

        if (conflict) {
          throw new ConflictException({
            code: TRUCK_APPOINTMENT_ERROR_CODES.SLOT_CONFLICT,
            message: 'Nhà vận chuyển đã có lịch hẹn trong khung giờ này.',
          });
        }
      }

      if (dto.releaseOrderId) {
        const releaseOrder = await tx.releaseOrder.findFirst({
          where: { id: dto.releaseOrderId, siteId: actor.icdId, status: ReleaseOrderStatus.AUTHORIZED },
          select: { id: true },
        });
        if (!releaseOrder) {
          throw new BadRequestException({
            code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_AUTHORIZED,
            message: 'Lệnh xuất hàng không tồn tại hoặc chưa được duyệt.',
          });
        }
      }

      return tx.truckAppointment.create({
        data: {
          siteId: actor.icdId,
          slotStart,
          slotEnd,
          transporterId: dto.transporterId ?? null,
          plateNumber: dto.plateNumber ?? null,
          containerNumber: dto.containerNumber ?? null,
          notes: dto.notes ?? null,
          createdById: actor.id,
          direction,
          releaseOrderId: dto.releaseOrderId ?? null,
        },
      });
    });
  }

  async confirm(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const appt = await tx.truckAppointment.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!appt) {
        throw new NotFoundException({
          code: TRUCK_APPOINTMENT_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy lịch hẹn xe tải.',
        });
      }

      if (appt.status !== AppointmentStatus.BOOKED) {
        throw new BadRequestException({
          code: TRUCK_APPOINTMENT_ERROR_CODES.NOT_BOOKED,
          message: 'Lịch hẹn không ở trạng thái đã đặt.',
        });
      }

      return tx.truckAppointment.update({
        where: { id },
        data: { status: AppointmentStatus.CONFIRMED },
      });
    });
  }

  async checkIn(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const appt = await tx.truckAppointment.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!appt) {
        throw new NotFoundException({
          code: TRUCK_APPOINTMENT_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy lịch hẹn xe tải.',
        });
      }

      if (appt.status !== AppointmentStatus.CONFIRMED) {
        throw new BadRequestException({
          code: TRUCK_APPOINTMENT_ERROR_CODES.NOT_CONFIRMED,
          message: 'Lịch hẹn chưa được xác nhận.',
        });
      }

      // Link to an ARRIVED/IN_PROGRESS TruckVisit with matching plate, if any
      let matchedVisitId: string | undefined;
      if (appt.plateNumber) {
        const matchedVisit = await tx.truckVisit.findFirst({
          where: {
            icdId: actor.icdId,
            vehiclePlate: appt.plateNumber,
            status: { in: [TruckVisitStatus.ARRIVED, TruckVisitStatus.IN_PROGRESS] },
          },
          select: { id: true },
        });
        matchedVisitId = matchedVisit?.id;
      }

      return tx.truckAppointment.update({
        where: { id },
        data: {
          status: AppointmentStatus.CHECKED_IN,
          ...(matchedVisitId ? { truckVisitId: matchedVisitId } : {}),
        },
      });
    });
  }

  async cancel(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const appt = await tx.truckAppointment.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!appt) {
        throw new NotFoundException({
          code: TRUCK_APPOINTMENT_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy lịch hẹn xe tải.',
        });
      }

      if (appt.status === AppointmentStatus.CANCELLED) {
        throw new BadRequestException({
          code: TRUCK_APPOINTMENT_ERROR_CODES.ALREADY_CANCELLED,
          message: 'Lịch hẹn đã được hủy trước đó.',
        });
      }

      if (
        appt.status === AppointmentStatus.COMPLETED ||
        appt.status === AppointmentStatus.CHECKED_IN
      ) {
        throw new BadRequestException({
          code: 'CANNOT_CANCEL',
          message: 'Không thể hủy lịch hẹn đã hoàn thành hoặc đã check-in.',
        });
      }

      return tx.truckAppointment.update({
        where: { id },
        data: { status: AppointmentStatus.CANCELLED },
      });
    });
  }

  /**
   * Gate-in khớp lịch hẹn IN: chuyển CHECKED_IN và gắn truck visit nếu an toàn.
   * `truckVisitId` là unique, nên không gắn khi lịch đã có truck visit hoặc truck visit đã thuộc lịch khác.
   */
  async markCheckedInInTx(tx: Prisma.TransactionClient, appointmentId: string, truckVisitId: string): Promise<void> {
    const appointment = await tx.truckAppointment.findFirst({
      where: { id: appointmentId },
      select: { status: true, truckVisitId: true },
    });
    if (!appointment || !ACTIVE_APPOINTMENT_STATUSES.includes(appointment.status)) return;

    let linkTruckVisit = false;
    if (appointment.truckVisitId === null) {
      const linkedElsewhere = await tx.truckAppointment.findFirst({
        where: { truckVisitId, id: { not: appointmentId } },
        select: { id: true },
      });
      linkTruckVisit = linkedElsewhere === null;
    }

    await tx.truckAppointment.update({
      where: { id: appointmentId },
      data: { status: AppointmentStatus.CHECKED_IN, ...(linkTruckVisit ? { truckVisitId } : {}) },
    });
  }

  /** Gate-out khớp lịch hẹn OUT: chuyển COMPLETED nếu lịch còn mở. Gọi lại nhiều lần vẫn an toàn. */
  async completeInTx(tx: Prisma.TransactionClient, appointmentId: string): Promise<void> {
    await tx.truckAppointment.updateMany({
      where: { id: appointmentId, status: { in: ACTIVE_APPOINTMENT_STATUSES } },
      data: { status: AppointmentStatus.COMPLETED },
    });
  }

  /**
   * Spec §10: truck visit COMPLETED → lịch hẹn IN đã CHECKED_IN của xe đó chuyển COMPLETED.
   * Gọi trong transaction hoàn tất truck visit. Trả về số lịch đã cập nhật.
   */
  async completeByTruckVisitInTx(tx: Prisma.TransactionClient, truckVisitId: string): Promise<number> {
    const result = await tx.truckAppointment.updateMany({
      where: {
        truckVisitId,
        direction: AppointmentDirection.IN,
        status: AppointmentStatus.CHECKED_IN,
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
    return result.count;
  }

}
