import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ContainerRepairStatus,
  Prisma,
  RepairEstimateStatus,
  RepairStandard,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';
import { REPAIR_ERROR_CODES } from '../constants/repair-error-codes.constants';
import { CreateRepairEstimateDto } from '../dtos/create-repair-estimate.dto';
import { QueryRepairEstimatesDto } from '../dtos/query-repair-estimates.dto';
import { RejectRepairEstimateDto } from '../dtos/reject-repair-estimate.dto';

export type CreateDraftEstimateInput = {
  siteId: string;
  containerVisitId: string;
  eirRecordId?: string | null;
  actorId: string;
};

const ESTIMATE_DETAIL_INCLUDE = {
  containerVisit: {
    include: {
      container: true,
    },
  },
  createdBy: { select: { id: true, name: true, email: true } },
  approvedBy: { select: { id: true, name: true, email: true } },
  items: {
    include: {
      containerDamage: true,
    },
  },
  workOrder: { include: { assignedTo: { select: { id: true, name: true, email: true } } } },
} as const;

@Injectable()
export class RepairEstimateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workInstructionService: WorkInstructionService,
  ) {}

  async create(dto: CreateRepairEstimateDto, actor: AuthenticatedUser) {
    // Validate the container visit belongs to this site
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: dto.containerVisitId, icdId: actor.icdId },
    });
    if (!visit) {
      throw new NotFoundException({
        code: 'CONTAINER_VISIT_NOT_FOUND',
        message: `ContainerVisit ${dto.containerVisitId} not found`,
      });
    }

    // Validate that all containerDamageIds belong to the same containerVisit
    const damageIds = (dto.items ?? [])
      .map((i) => i.containerDamageId)
      .filter((id): id is string => !!id);

    if (damageIds.length > 0) {
      const damages = await this.prisma.containerDamage.findMany({
        where: { id: { in: damageIds } },
        select: { id: true, containerVisitId: true },
      });
      const mismatch = damages.find((d) => d.containerVisitId !== dto.containerVisitId);
      if (mismatch) {
        throw new BadRequestException({
          code: 'CONTAINER_DAMAGE_VISIT_MISMATCH',
          message: `ContainerDamage ${mismatch.id} does not belong to containerVisit ${dto.containerVisitId}`,
        });
      }
    }

    const totalCost =
      dto.items?.reduce((sum, item) => {
        const qty = item.quantity ?? 1;
        return sum + item.unitCost * qty;
      }, 0) ?? 0;

    const itemsData = dto.items?.map((item) => ({
      face: item.face,
      damageType: item.damageType,
      repairMethod: item.repairMethod,
      cedexComponent: item.cedexComponent,
      cedexDamageCode: item.cedexDamageCode,
      cedexRepairCode: item.cedexRepairCode,
      containerDamageId: item.containerDamageId,
      quantity: item.quantity ?? 1,
      unitCost: item.unitCost,
      totalCost: item.unitCost * (item.quantity ?? 1),
      notes: item.notes,
    }));

    // Spec §8.3: gate-in đã tạo sẵn DRAFT → hoàn thiện DRAFT đó thay vì tạo báo giá thứ hai.
    const existingDraft = await this.prisma.repairEstimate.findFirst({
      where: {
        siteId: actor.icdId,
        containerVisitId: dto.containerVisitId,
        status: RepairEstimateStatus.DRAFT,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingDraft) {
      return this.prisma.$transaction(async (tx) => {
        if (itemsData) {
          await tx.repairEstimateItem.deleteMany({ where: { estimateId: existingDraft.id } });
        }
        return tx.repairEstimate.update({
          where: { id: existingDraft.id },
          data: {
            ...(dto.repairStandard ? { repairStandard: dto.repairStandard } : {}),
            currency: dto.currency ?? existingDraft.currency,
            ...(itemsData ? { totalCost, items: { create: itemsData } } : {}),
          },
          include: ESTIMATE_DETAIL_INCLUDE,
        });
      });
    }

    return this.prisma.repairEstimate.create({
      data: {
        siteId: actor.icdId,
        containerVisitId: dto.containerVisitId,
        repairStandard: dto.repairStandard,
        currency: dto.currency ?? 'VND',
        totalCost,
        createdById: actor.id,
        items: itemsData ? { create: itemsData } : undefined,
      },
      include: ESTIMATE_DETAIL_INCLUDE,
    });
  }

  async createDraftInTx(tx: Prisma.TransactionClient, input: CreateDraftEstimateInput) {
    const existing = await tx.repairEstimate.findFirst({
      where: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        status: RepairEstimateStatus.DRAFT,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return existing;
    }

    const damages = await tx.containerDamage.findMany({
      where: {
        containerVisitId: input.containerVisitId,
        ...(input.eirRecordId ? { eirRecordId: input.eirRecordId } : {}),
      },
    });

    const estimate = await tx.repairEstimate.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        repairStandard: RepairStandard.IICL,
        currency: 'VND',
        totalCost: 0,
        createdById: input.actorId,
        items:
          damages.length > 0
            ? {
                create: damages.map((damage) => ({
                  face: damage.face,
                  damageType: damage.damageType,
                  repairMethod: damage.repairMethod,
                  cedexComponent: damage.cedexComponent,
                  cedexDamageCode: damage.cedexDamageCode,
                  cedexRepairCode: damage.cedexRepairCode,
                  containerDamageId: damage.id,
                  quantity: 1,
                  unitCost: 0,
                  totalCost: 0,
                  notes: damage.notes,
                })),
              }
            : undefined,
      },
    });

    await tx.containerVisit.update({
      where: { id: input.containerVisitId },
      data: { repairStatus: ContainerRepairStatus.PENDING },
    });

    return estimate;
  }

  async findMany(query: QueryRepairEstimatesDto, actor: AuthenticatedUser) {
    const { page, pageSize, status, containerVisitId, workOrderStatus } = query;
    const skip = (page - 1) * pageSize;

    const where: Prisma.RepairEstimateWhereInput = {
      siteId: actor.icdId,
      ...(status ? { status } : {}),
      ...(containerVisitId ? { containerVisitId } : {}),
      ...(workOrderStatus ? { workOrder: { status: workOrderStatus } } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.repairEstimate.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: ESTIMATE_DETAIL_INCLUDE,
      }),
      this.prisma.repairEstimate.count({ where }),
    ]);

    return {
      data,
      meta: getPaginationMeta(page, pageSize, total),
    };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const estimate = await this.prisma.repairEstimate.findFirst({
      where: { id, siteId: actor.icdId },
      include: ESTIMATE_DETAIL_INCLUDE,
    });
    if (!estimate) {
      throw new NotFoundException({
        code: REPAIR_ERROR_CODES.ESTIMATE_NOT_FOUND,
        message: `RepairEstimate ${id} not found`,
      });
    }
    return estimate;
  }

  async submit(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await tx.repairEstimate.findFirst({
        where: { id, siteId: actor.icdId },
        include: { items: true },
      });
      if (!estimate) {
        throw new NotFoundException({
          code: REPAIR_ERROR_CODES.ESTIMATE_NOT_FOUND,
          message: `RepairEstimate ${id} not found`,
        });
      }
      if (estimate.status !== RepairEstimateStatus.DRAFT) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.ESTIMATE_INVALID_STATE,
          message: `Cannot submit estimate in state ${estimate.status}. Must be DRAFT.`,
        });
      }
      if (estimate.items.length === 0) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.ESTIMATE_NO_ITEMS,
          message: 'Cannot submit an estimate with no items.',
        });
      }
      const submitted = await tx.repairEstimate.update({
        where: { id },
        data: {
          status: RepairEstimateStatus.SUBMITTED,
          submittedAt: new Date(),
        },
        include: ESTIMATE_DETAIL_INCLUDE,
      });

      await this.workInstructionService.closeOpenInstructions(
        tx,
        estimate.containerVisitId,
        WorkInstructionType.SURVEY,
        actor.id,
      );

      return submitted;
    });
  }

  async approve(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      // Row-level lock to prevent double-approve race condition
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM repair_estimate WHERE id = ${id} AND site_id = ${actor.icdId} FOR UPDATE`,
      );
      const estimate = await tx.repairEstimate.findFirst({
        where: { id, siteId: actor.icdId },
      });
      if (!estimate) {
        throw new NotFoundException({
          code: REPAIR_ERROR_CODES.ESTIMATE_NOT_FOUND,
          message: `RepairEstimate ${id} not found`,
        });
      }
      if (estimate.status !== RepairEstimateStatus.SUBMITTED) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.ESTIMATE_INVALID_STATE,
          message: `Cannot approve estimate in state ${estimate.status}. Must be SUBMITTED.`,
        });
      }

      // Guard against concurrent approvals (race condition)
      const existingWO = await tx.repairWorkOrder.findUnique({ where: { estimateId: id } });
      if (existingWO) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.WORK_ORDER_ALREADY_EXISTS,
          message: 'A work order already exists for this estimate.',
        });
      }

      const now = new Date();

      // Update estimate to APPROVED
      const updated = await tx.repairEstimate.update({
        where: { id },
        data: {
          status: RepairEstimateStatus.APPROVED,
          approvedAt: now,
          approvedById: actor.id,
        },
        include: ESTIMATE_DETAIL_INCLUDE,
      });

      // Atomically create work order
      await tx.repairWorkOrder.create({
        data: {
          estimateId: id,
          status: ContainerRepairStatus.PENDING,
        },
      });

      // Update container visit repair status
      await tx.containerVisit.update({
        where: { id: estimate.containerVisitId },
        data: { repairStatus: ContainerRepairStatus.PENDING },
      });

      await this.workInstructionService.openSystemInstruction(tx, {
        siteId: actor.icdId,
        containerVisitId: estimate.containerVisitId,
        wiType: WorkInstructionType.REPAIR,
        notes: `Sửa chữa theo báo giá ${id}`,
        actorId: actor.id,
      });

      return updated;
    });
  }

  async reject(id: string, dto: RejectRepairEstimateDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await tx.repairEstimate.findFirst({
        where: { id, siteId: actor.icdId },
      });
      if (!estimate) {
        throw new NotFoundException({
          code: REPAIR_ERROR_CODES.ESTIMATE_NOT_FOUND,
          message: `RepairEstimate ${id} not found`,
        });
      }
      if (estimate.status !== RepairEstimateStatus.SUBMITTED) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.ESTIMATE_INVALID_STATE,
          message: `Cannot reject estimate in state ${estimate.status}. Must be SUBMITTED.`,
        });
      }

      return tx.repairEstimate.update({
        where: { id },
        data: {
          status: RepairEstimateStatus.REJECTED,
          rejectionReason: dto.reason,
        },
        include: ESTIMATE_DETAIL_INCLUDE,
      });
    });
  }

  /**
   * Revise a rejected estimate back to DRAFT for resubmission.
   */
  async revise(id: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const estimate = await tx.repairEstimate.findFirst({
        where: { id, siteId: actor.icdId },
      });
      if (!estimate) {
        throw new NotFoundException({
          code: REPAIR_ERROR_CODES.ESTIMATE_NOT_FOUND,
          message: `RepairEstimate ${id} not found`,
        });
      }
      if (estimate.status !== RepairEstimateStatus.REJECTED) {
        throw new BadRequestException({
          code: REPAIR_ERROR_CODES.ESTIMATE_INVALID_STATE,
          message: `Cannot revise estimate in state ${estimate.status}. Must be REJECTED.`,
        });
      }

      return tx.repairEstimate.update({
        where: { id },
        data: {
          status: RepairEstimateStatus.DRAFT,
          rejectionReason: null,
          submittedAt: null,
        },
        include: ESTIMATE_DETAIL_INCLUDE,
      });
    });
  }
}
