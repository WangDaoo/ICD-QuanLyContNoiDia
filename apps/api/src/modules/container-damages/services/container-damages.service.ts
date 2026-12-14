import { Injectable, NotFoundException } from '@nestjs/common';

import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { CreateContainerDamageDto } from '../dtos/create-container-damage.dto';
import { QueryContainerDamagesDto } from '../dtos/query-container-damages.dto';

const DAMAGE_NOT_FOUND = 'CONTAINER_DAMAGE_NOT_FOUND';

@Injectable()
export class ContainerDamagesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateContainerDamageDto, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: dto.containerVisitId, icdId: actor.icdId },
      select: { id: true },
    });

    if (!visit) {
      throw new NotFoundException({
        code: 'CONTAINER_VISIT_NOT_FOUND',
        message: 'Không tìm thấy Container Visit.',
      });
    }

    if (dto.eirRecordId) {
      const eir = await this.prisma.eirRecord.findFirst({
        where: { id: dto.eirRecordId, containerVisitId: dto.containerVisitId, siteId: actor.icdId },
        select: { id: true },
      });
      if (!eir) {
        throw new NotFoundException({
          code: 'EIR_NOT_FOUND',
          message: 'Không tìm thấy EIR cho container visit này.',
        });
      }
    }

    const damage = await this.prisma.containerDamage.create({
      data: {
        containerVisitId: dto.containerVisitId,
        eirRecordId: dto.eirRecordId ?? null,
        face: dto.face,
        damageType: dto.damageType ?? null,
        repairMethod: dto.repairMethod ?? null,
        cedexComponent: dto.cedexComponent ?? null,
        cedexDamageCode: dto.cedexDamageCode ?? null,
        cedexRepairCode: dto.cedexRepairCode ?? null,
        position: dto.position ?? null,
        severity: dto.severity ?? null,
        photoUrl: dto.photoUrl ?? null,
        notes: dto.notes ?? null,
        recordedById: actor.id,
      },
    });

    return damage;
  }

  async findAll(query: QueryContainerDamagesDto, actor: AuthenticatedUser) {
    const { page, pageSize, containerVisitId, eirRecordId, face } = query;
    const skip = (page - 1) * pageSize;

    const where: Prisma.ContainerDamageWhereInput = {
      containerVisit: { icdId: actor.icdId },
      ...(containerVisitId ? { containerVisitId } : {}),
      ...(eirRecordId ? { eirRecordId } : {}),
      ...(face ? { face } : {}),
    };

    const [total, damages] = await Promise.all([
      this.prisma.containerDamage.count({ where }),
      this.prisma.containerDamage.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { recordedAt: 'desc' },
        include: {
          recordedBy: { select: { id: true, name: true } },
          eir: { select: { id: true, eirType: true } },
        },
      }),
    ]);

    const data = damages.map((d) => ({
      id: d.id,
      containerVisitId: d.containerVisitId,
      eirRecordId: d.eirRecordId,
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
      eirType: d.eir?.eirType ?? null,
    }));

    return { data, meta: getPaginationMeta(page, pageSize, total) };
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const damage = await this.prisma.containerDamage.findFirst({
      where: { id, containerVisit: { icdId: actor.icdId } },
      include: {
        recordedBy: { select: { id: true, name: true } },
        eir: { select: { id: true, eirType: true } },
        containerVisit: {
          include: { container: { select: { containerNumber: true } } },
        },
      },
    });

    if (!damage) {
      throw new NotFoundException({
        code: DAMAGE_NOT_FOUND,
        message: 'Không tìm thấy bản ghi hư hỏng.',
      });
    }

    return damage;
  }
}
