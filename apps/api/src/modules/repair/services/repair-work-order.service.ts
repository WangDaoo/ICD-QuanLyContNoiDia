import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ContainerRepairStatus,
  Prisma,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { REPAIR_ERROR_CODES } from '../constants/repair-error-codes.constants';
import { StartWorkOrderDto } from '../dtos/start-work-order.dto';
import { CompleteWorkOrderDto } from '../dtos/complete-work-order.dto';

const WORK_ORDER_DETAIL_INCLUDE = {
  estimate: {
    include: {
      containerVisit: {
        include: { container: true },
      },
      items: true,
      createdBy: { select: { id: true, name: true, email: true } },
      approvedBy: { select: { id: true, name: true, email: true } },
    },
  },
  assignedTo: { select: { id: true, name: true, email: true } },
} as const;

export interface QueryWorkOrdersParams {
  page: number;
  pageSize: number;
  status?: ContainerRepairStatus;
}

@Injectable()
export class RepairWorkOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workInstructionService: WorkInstructionService,
  ) {}

  async findMany(query: QueryWorkOrdersParams, actor: AuthenticatedUser) {
    const { page, pageSize, status } = query;
    const skip = (page - 1) * pageSize;

    const where: Prisma.RepairWorkOrderWhereInput = {
      estimate: { siteId: actor.icdId },
      ...(status ? { status } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.repairWorkOrder.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: WORK_ORDER_DETAIL_INCLUDE,
      }),
      this.prisma.repairWorkOrder.count({ where }),
    ]);

    return {
      data,
      meta: getPaginationMeta(page, pageSize, total),
    };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const workOrder = await this.prisma.repairWorkOrder.findFirst({
      where: { id, estimate: { siteId: actor.icdId } },
      include: WORK_ORDER_DETAIL_INCLUDE,
    });
    if (!workOrder) {
      throw new NotFoundException({
        code: REPAIR_ERROR_CODES.WORK_ORDER_NOT_FOUND,
        message: `RepairWorkOrder ${id} not found`,
      });
    }
    return workOrder;
  }

  async start(id: string, dto: StartWorkOrderDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const workOrder = await tx.repairWorkOrder.findFirst({
        where: { id, estimate: { siteId: actor.icdId } },
        include: { estimate: true },
      });
      if (!workOrder) {
        throw new NotFoundException({
          code: REPAIR_ERROR_CODES.WORK_ORDER_NOT_FOUND,
          message: `RepairWorkOrder ${id} not found`,
        });
      }
      if (workOrder.status !== ContainerRepairStatus.PENDING) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.WORK_ORDER_INVALID_STATE,
          message: `Cannot start work order in state ${workOrder.status}. Must be PENDING.`,
        });
      }

      const assignedToId = dto.assignedToId ?? actor.id;

      const updated = await tx.repairWorkOrder.update({
        where: { id },
        data: {
          status: ContainerRepairStatus.IN_PROGRESS,
          startedAt: new Date(),
          assignedToId,
        },
        include: WORK_ORDER_DETAIL_INCLUDE,
      });

      // Sync container visit repair status
      await tx.containerVisit.update({
        where: { id: workOrder.estimate.containerVisitId },
        data: { repairStatus: ContainerRepairStatus.IN_PROGRESS },
      });

      return updated;
    });
  }

  async complete(id: string, dto: CompleteWorkOrderDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const workOrder = await tx.repairWorkOrder.findFirst({
        where: { id, estimate: { siteId: actor.icdId } },
        include: { estimate: true },
      });
      if (!workOrder) {
        throw new NotFoundException({
          code: REPAIR_ERROR_CODES.WORK_ORDER_NOT_FOUND,
          message: `RepairWorkOrder ${id} not found`,
        });
      }
      if (workOrder.status !== ContainerRepairStatus.IN_PROGRESS) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.WORK_ORDER_INVALID_STATE,
          message: `Cannot complete work order in state ${workOrder.status}. Must be IN_PROGRESS.`,
        });
      }

      const updated = await tx.repairWorkOrder.update({
        where: { id },
        data: {
          status: ContainerRepairStatus.COMPLETED,
          completedAt: new Date(),
          technicianNotes: dto.technicianNotes,
        },
        include: WORK_ORDER_DETAIL_INCLUDE,
      });

      // Sync container visit repair status to COMPLETED
      await tx.containerVisit.update({
        where: { id: workOrder.estimate.containerVisitId },
        data: { repairStatus: ContainerRepairStatus.COMPLETED },
      });

      await this.workInstructionService.closeOpenInstructions(
        tx,
        workOrder.estimate.containerVisitId,
        WorkInstructionType.REPAIR,
        actor.id,
      );

      return updated;
    });
  }
}
