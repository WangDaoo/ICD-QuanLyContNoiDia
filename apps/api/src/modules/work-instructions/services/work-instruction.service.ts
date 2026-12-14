import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { WorkInstructionStatus, WorkInstructionType } from '../../../generated/prisma/enums';
import type { Prisma } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { PrismaService } from '../../../database/prisma.service';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { WorkflowSettingsService } from '../../workflow/services/workflow-settings.service';
import { WORK_INSTRUCTION_ERROR_CODES } from '../constants/work-instruction-error-codes.constants';
import type { CreateWorkInstructionDto } from '../dtos/create-work-instruction.dto';
import type { QueryWorkInstructionsDto } from '../dtos/query-work-instructions.dto';

export interface CompleteWorkInstructionDto {
  notes?: string;
}

export type OpenSystemInstructionInput = {
  siteId: string;
  containerVisitId: string;
  wiType: WorkInstructionType;
  notes: string;
  actorId: string;
};

const OPEN_WI_STATUSES = [WorkInstructionStatus.PENDING, WorkInstructionStatus.IN_PROGRESS];

@Injectable()
export class WorkInstructionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowSettingsService: WorkflowSettingsService,
  ) {}

  async findAll(actor: AuthenticatedUser, query: QueryWorkInstructionsDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where = {
      siteId: actor.icdId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.wiType ? { wiType: query.wiType } : {}),
      ...(query.assignedToId ? { assignedToId: query.assignedToId } : {}),
      ...(query.containerVisitId ? { containerVisitId: query.containerVisitId } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.workInstruction.count({ where }),
      this.prisma.workInstruction.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        include: {
          containerVisit: {
            include: { container: true },
          },
          assignedTo: { select: { id: true, name: true, email: true } },
          createdBy: { select: { id: true, name: true, email: true } },
          targetSlot: { include: { yardBlock: true } },
        },
      }),
    ]);

    return {
      data: items,
      meta: getPaginationMeta(page, pageSize, total),
    };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const wi = await this.prisma.workInstruction.findFirst({
      where: { id, siteId: actor.icdId },
      include: {
        containerVisit: { include: { container: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        createdBy: { select: { id: true, name: true, email: true } },
        targetSlot: { include: { yardBlock: true } },
      },
    });

    if (!wi) {
      throw new NotFoundException({
        code: WORK_INSTRUCTION_ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy lệnh công việc.',
      });
    }

    return wi;
  }

  async create(dto: CreateWorkInstructionDto, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: dto.containerVisitId, icdId: actor.icdId },
    });

    if (!visit) {
      throw new NotFoundException({
        code: WORK_INSTRUCTION_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const wi = await tx.workInstruction.create({
        data: {
          siteId: actor.icdId,
          containerVisitId: dto.containerVisitId,
          wiType: dto.wiType,
          priority: dto.priority ?? 0,
          assignedToId: dto.assignedToId ?? null,
          targetSlotId: dto.targetSlotId ?? null,
          notes: dto.notes ?? null,
          createdById: actor.id,
        },
      });

      await tx.containerEvent.create({
        data: {
          visitId: dto.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CREATED,
          actorId: actor.id,
        },
      });

      return wi;
    });
  }

  async start(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const wi = await tx.workInstruction.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!wi) {
        throw new NotFoundException({
          code: WORK_INSTRUCTION_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy lệnh công việc.',
        });
      }

      if (wi.assignedToId && wi.assignedToId !== actor.id) {
        throw new ForbiddenException({
          code: WORK_INSTRUCTION_ERROR_CODES.NOT_ASSIGNEE,
          message: 'Chỉ người được giao mới có thể bắt đầu lệnh này.',
        });
      }

      // Atomic status check: updateMany ensures no concurrent start slips through
      const updated = await tx.workInstruction.updateMany({
        where: { id, status: WorkInstructionStatus.PENDING },
        data: {
          status: WorkInstructionStatus.IN_PROGRESS,
          startedAt: new Date(),
        },
      });

      if (updated.count === 0) {
        throw new BadRequestException({
          code: WORK_INSTRUCTION_ERROR_CODES.NOT_PENDING,
          message: 'Lệnh công việc không ở trạng thái chờ xử lý.',
        });
      }

      await tx.containerEvent.create({
        data: {
          visitId: wi.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_STARTED,
          actorId: actor.id,
        },
      });

      return tx.workInstruction.findFirst({ where: { id } });
    });
  }

  async complete(id: string, dto: CompleteWorkInstructionDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const wi = await tx.workInstruction.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!wi) {
        throw new NotFoundException({
          code: WORK_INSTRUCTION_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy lệnh công việc.',
        });
      }

      if (wi.status !== WorkInstructionStatus.IN_PROGRESS) {
        throw new BadRequestException({
          code: WORK_INSTRUCTION_ERROR_CODES.NOT_IN_PROGRESS,
          message: 'Lệnh công việc không ở trạng thái đang thực hiện.',
        });
      }

      const result = await tx.workInstruction.update({
        where: { id },
        data: {
          status: WorkInstructionStatus.COMPLETED,
          completedAt: new Date(),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        },
      });

      await tx.containerEvent.create({
        data: {
          visitId: wi.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_COMPLETED,
          actorId: actor.id,
        },
      });

      return result;
    });
  }

  async cancel(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const wi = await tx.workInstruction.findFirst({
        where: { id, siteId: actor.icdId },
      });

      if (!wi) {
        throw new NotFoundException({
          code: WORK_INSTRUCTION_ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy lệnh công việc.',
        });
      }

      if (wi.status === WorkInstructionStatus.COMPLETED || wi.status === WorkInstructionStatus.CANCELLED) {
        throw new BadRequestException({
          code: WORK_INSTRUCTION_ERROR_CODES.INVALID_TRANSITION,
          message: 'Không thể hủy lệnh công việc đã hoàn thành hoặc đã hủy.',
        });
      }

      const result = await tx.workInstruction.update({
        where: { id },
        data: { status: WorkInstructionStatus.CANCELLED },
      });

      await tx.containerEvent.create({
        data: {
          visitId: wi.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CANCELLED,
          actorId: actor.id,
        },
      });

      return result;
    });
  }

  async openSystemInstruction(tx: Prisma.TransactionClient, input: OpenSystemInstructionInput) {
    const settings = await this.workflowSettingsService.get(tx, input.siteId);
    if (!settings.autoWorkInstructions) {
      return null;
    }

    const existing = await tx.workInstruction.findFirst({
      where: {
        containerVisitId: input.containerVisitId,
        wiType: input.wiType,
        status: { in: OPEN_WI_STATUSES },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return existing;
    }

    const wi = await tx.workInstruction.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        wiType: input.wiType,
        priority: 0,
        notes: input.notes,
        createdById: input.actorId,
      },
    });

    await tx.containerEvent.create({
      data: {
        visitId: input.containerVisitId,
        eventType: CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CREATED,
        actorId: input.actorId,
        metadata: { workInstructionId: wi.id, wiType: input.wiType, source: 'SYSTEM' },
      },
    });

    return wi;
  }

  async closeOpenInstructions(
    tx: Prisma.TransactionClient,
    containerVisitId: string,
    wiType: WorkInstructionType,
    actorId: string,
  ): Promise<number> {
    return this.finishOpenInstructions(tx, containerVisitId, wiType, actorId, WorkInstructionStatus.COMPLETED);
  }

  async cancelOpenInstructions(
    tx: Prisma.TransactionClient,
    containerVisitId: string,
    wiType: WorkInstructionType,
    actorId: string,
  ): Promise<number> {
    return this.finishOpenInstructions(tx, containerVisitId, wiType, actorId, WorkInstructionStatus.CANCELLED);
  }

  private async finishOpenInstructions(
    tx: Prisma.TransactionClient,
    containerVisitId: string,
    wiType: WorkInstructionType,
    actorId: string,
    target: typeof WorkInstructionStatus.COMPLETED | typeof WorkInstructionStatus.CANCELLED,
  ): Promise<number> {
    const rows = await tx.workInstruction.findMany({
      where: { containerVisitId, wiType, status: { in: OPEN_WI_STATUSES } },
      select: { id: true, siteId: true },
    });
    if (rows.length === 0) {
      return 0;
    }

    const settings = await this.workflowSettingsService.get(tx, rows[0]!.siteId);
    if (!settings.autoWorkInstructions) {
      return 0;
    }

    const isCompletion = target === WorkInstructionStatus.COMPLETED;
    await tx.workInstruction.updateMany({
      where: { id: { in: rows.map((row) => row.id) } },
      data: isCompletion
        ? { status: WorkInstructionStatus.COMPLETED, completedAt: new Date() }
        : { status: WorkInstructionStatus.CANCELLED },
    });

    for (const row of rows) {
      await tx.containerEvent.create({
        data: {
          visitId: containerVisitId,
          eventType: isCompletion
            ? CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_COMPLETED
            : CONTAINER_EVENT_TYPES.WORK_INSTRUCTION_CANCELLED,
          actorId,
          metadata: { workInstructionId: row.id, wiType, source: 'SYSTEM' },
        },
      });
    }

    return rows.length;
  }
}
