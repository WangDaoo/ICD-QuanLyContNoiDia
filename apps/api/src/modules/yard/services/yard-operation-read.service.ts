import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ContainerInspectionResult,
  ContainerInspectionStatus,
  InYardBookingStatus,
  YardMovementStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { YARD_ERROR_CODES } from '../constants/yard-error-codes.constants';
import { findInspectionHoldResolutions } from '../utils/inspection-hold-resolution.util';

@Injectable()
export class YardOperationReadService {
  constructor(private readonly prisma: PrismaService) {}

  async getActiveSummary(visitId: string, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({ where: { id: visitId, icdId: actor.icdId }, select: { id: true } });
    if (!visit) throw new NotFoundException({ code: YARD_ERROR_CODES.VISIT_NOT_FOUND, message: 'Không tìm thấy Container Visit.' });
    const resolutions = await findInspectionHoldResolutions(this.prisma, [visit.id]);
    const [activeMovements, activeInspections, holdInspections, activeBookings] = await Promise.all(
      [
        this.prisma.yardMovement.findMany({
          where: {
            containerVisitId: visitId,
            containerVisit: { icdId: actor.icdId },
            status: {
              in: [YardMovementStatus.PENDING, YardMovementStatus.IN_PROGRESS],
            },
          },
          include: {
            fromSlot: { include: { yardBlock: true } },
            toSlot: { include: { yardBlock: true } },
          },
        }),
        this.prisma.containerInspection.findMany({
          where: {
            containerVisitId: visitId,
            containerVisit: { icdId: actor.icdId },
            status: {
              in: [ContainerInspectionStatus.PENDING, ContainerInspectionStatus.IN_PROGRESS],
            },
          },
        }),
        this.prisma.containerInspection.findMany({
          where: {
            containerVisitId: visitId,
            containerVisit: { icdId: actor.icdId },
            status: ContainerInspectionStatus.COMPLETED,
            result: ContainerInspectionResult.HOLD,
            id: { notIn: [...resolutions.keys()] },
          },
        }),
        this.prisma.inYardBooking.findMany({
          where: {
            containerVisitId: visitId,
            containerVisit: { icdId: actor.icdId },
            status: {
              in: [InYardBookingStatus.PENDING, InYardBookingStatus.IN_PROGRESS],
            },
          },
        }),
      ],
    );

    const hasActiveOperations =
      activeMovements.length > 0 || activeInspections.length > 0 || activeBookings.length > 0;

    const hasHoldInspection = holdInspections.length > 0;

    return {
      hasActiveOperations,
      hasHoldInspection,
      activeMovements,
      activeInspections,
      holdInspections,
      activeBookings,
    };
  }
}
