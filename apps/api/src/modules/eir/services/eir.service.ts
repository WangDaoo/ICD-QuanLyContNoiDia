import { Injectable, NotFoundException } from '@nestjs/common';

import { EirType, type ContainerConditionCode, type Prisma, type SealStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import {
  getPaginationMeta,
} from '../../../common/dto/pagination-query.dto';
import { EIR_ERROR_CODES } from '../constants/eir-error-codes.constants';
import { CreateContainerDamageInlineDto, CreateEirDto } from '../dtos/create-eir.dto';
import { QueryEirDto } from '../dtos/query-eir.dto';
import { toStatusCounts } from '../../../common/utils/status-counts.util';
import { buildEirListOrderBy, buildEirListWhere } from '../utils/eir-list-query.util';

/** Đầu vào của `createInTx`; caller tự kiểm tra visit thuộc site. */
export type CreateEirInTxInput = {
  siteId: string;
  containerVisitId: string;
  eirType: EirType;
  actorId: string;
  conditionCode?: ContainerConditionCode;
  sealStatus?: SealStatus;
  sealNumber?: string | null;
  overallNotes?: string | null;
  pdfUrl?: string | null;
  damages?: CreateContainerDamageInlineDto[];
};

@Injectable()
export class EirService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Tạo EirRecord + các ContainerDamage inline.
   * Nếu có ContainerReception đã tồn tại cho visit, tự động cập nhật
   * eirRecordId trên reception để liên kết cross-reference.
   */
  async createEir(dto: CreateEirDto, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: dto.containerVisitId, icdId: actor.icdId },
      select: { id: true },
    });

    if (!visit) {
      throw new NotFoundException({
        code: EIR_ERROR_CODES.VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    const eir = await this.prisma.$transaction((tx) =>
      this.createInTx(tx, { ...dto, siteId: actor.icdId, actorId: actor.id }),
    );

    return this.findById(eir.id, actor);
  }

  /** Ghi EIR trong transaction của caller (gate-out dùng để tạo EIR `GATE_OUT` nguyên tử với việc ra cổng). */
  async createInTx(tx: Prisma.TransactionClient, input: CreateEirInTxInput) {
    const record = await tx.eirRecord.create({
      data: {
        siteId: input.siteId,
        containerVisitId: input.containerVisitId,
        eirType: input.eirType,
        conditionCode: input.conditionCode ?? 'SOUND',
        sealStatus: input.sealStatus ?? 'NOT_APPLICABLE',
        sealNumber: input.sealNumber ?? null,
        overallNotes: input.overallNotes ?? null,
        pdfUrl: input.pdfUrl ?? null,
        createdById: input.actorId,
      },
    });

    if (input.damages && input.damages.length > 0) {
      await tx.containerDamage.createMany({
        data: input.damages.map((d) => ({
          containerVisitId: input.containerVisitId,
          eirRecordId: record.id,
          face: d.face,
          damageType: d.damageType ?? null,
          repairMethod: d.repairMethod ?? null,
          cedexComponent: d.cedexComponent ?? null,
          cedexDamageCode: d.cedexDamageCode ?? null,
          cedexRepairCode: d.cedexRepairCode ?? null,
          position: d.position ?? null,
          severity: d.severity ?? null,
          photoUrl: d.photoUrl ?? null,
          notes: d.notes ?? null,
          recordedById: input.actorId,
        })),
      });
    }

    // Cross-reference: only link GATE_IN EIR to ContainerReception (design spec §4.4 note 5)
    if (input.eirType === 'GATE_IN') {
      await tx.containerReception.updateMany({
        where: { containerVisitId: input.containerVisitId, eirRecordId: null },
        data: { eirRecordId: record.id },
      });
    }

    return record;
  }

  async findAll(query: QueryEirDto, actor: AuthenticatedUser) {
    const { page, pageSize } = query;
    const where = buildEirListWhere(actor.icdId, query);
    const countWhere = buildEirListWhere(actor.icdId, query, { includeType: false });

    const [total, records, groups] = await Promise.all([
      this.prisma.eirRecord.count({ where }),
      this.prisma.eirRecord.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: buildEirListOrderBy(query),
        include: {
          containerVisit: {
            include: { container: { select: { containerNumber: true } } },
          },
          createdBy: { select: { id: true, name: true } },
          _count: { select: { damages: true } },
        },
      }),
      this.prisma.eirRecord.groupBy({ by: ['eirType'], where: countWhere, _count: { _all: true } }),
    ]);

    const data = records.map((r) => ({
      id: r.id,
      eirType: r.eirType,
      conditionCode: r.conditionCode,
      sealStatus: r.sealStatus,
      sealNumber: r.sealNumber,
      overallNotes: r.overallNotes,
      pdfUrl: r.pdfUrl,
      createdAt: r.createdAt,
      createdByName: r.createdBy?.name ?? null,
      damageCount: r._count.damages,
      containerVisitId: r.containerVisitId,
      containerNumber: r.containerVisit.container?.containerNumber ?? null,
    }));

    return {
      data,
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        statusCounts: toStatusCounts(
          Object.values(EirType),
          groups.map((group) => ({ status: group.eirType, _count: group._count })),
        ),
      },
    };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const record = await this.prisma.eirRecord.findFirst({
      where: { id, siteId: actor.icdId },
      include: {
        containerVisit: {
          include: { container: { select: { containerNumber: true } } },
        },
        createdBy: { select: { id: true, name: true } },
        damages: {
          orderBy: { recordedAt: 'asc' },
          include: { recordedBy: { select: { id: true, name: true } } },
        },
      },
    });

    if (!record) {
      throw new NotFoundException({
        code: EIR_ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy EIR.',
      });
    }

    return {
      id: record.id,
      eirType: record.eirType,
      conditionCode: record.conditionCode,
      sealStatus: record.sealStatus,
      sealNumber: record.sealNumber,
      overallNotes: record.overallNotes,
      pdfUrl: record.pdfUrl,
      createdAt: record.createdAt,
      createdByName: record.createdBy?.name ?? null,
      containerVisitId: record.containerVisitId,
      containerNumber: record.containerVisit.container?.containerNumber ?? null,
      damages: record.damages.map((d) => ({
        id: d.id,
        face: d.face,
        damageType: d.damageType,
        repairMethod: d.repairMethod,
        cedexComponent: d.cedexComponent,
        cedexDamageCode: d.cedexDamageCode,
        cedexRepairCode: d.cedexRepairCode,
        position: d.position,
        severity: d.severity,
        photoUrl: d.photoUrl,
        notes: d.notes,
        recordedAt: d.recordedAt,
        recordedByName: d.recordedBy?.name ?? null,
      })),
    };
  }
}
