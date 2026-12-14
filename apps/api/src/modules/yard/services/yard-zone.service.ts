import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { YardZoneType } from '../../../generated/prisma/enums';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { isPrismaUniqueConstraintError } from '../../../database/prisma-error.util';
import { PrismaService } from '../../../database/prisma.service';

export interface CreateYardZoneDto {
  name: string;
  code: string;
  zoneType: YardZoneType;
  colorHex?: string;
  notes?: string;
}

export interface UpdateYardZoneDto {
  name?: string;
  colorHex?: string;
  notes?: string;
}

@Injectable()
export class YardZoneService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(actor: AuthenticatedUser) {
    return this.prisma.yardZone.findMany({
      where: { siteId: actor.icdId },
      include: {
        _count: { select: { blocks: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const zone = await this.prisma.yardZone.findFirst({
      where: { id, siteId: actor.icdId },
      include: {
        blocks: { orderBy: { blockCode: 'asc' } },
        _count: { select: { blocks: true } },
      },
    });

    if (!zone) {
      throw new NotFoundException({
        code: 'YARD_ZONE_NOT_FOUND',
        message: 'Không tìm thấy khu vực bãi.',
      });
    }

    return zone;
  }

  async create(dto: CreateYardZoneDto, actor: AuthenticatedUser) {
    try {
      return await this.prisma.yardZone.create({
        data: {
          siteId: actor.icdId,
          name: dto.name,
          code: dto.code.toUpperCase(),
          zoneType: dto.zoneType,
          colorHex: dto.colorHex ?? null,
          notes: dto.notes ?? null,
        },
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ConflictException({
          code: 'YARD_ZONE_CODE_IN_USE',
          message: 'Mã khu vực bãi đã tồn tại trong site này.',
        });
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateYardZoneDto, actor: AuthenticatedUser) {
    const zone = await this.prisma.yardZone.findFirst({
      where: { id, siteId: actor.icdId },
    });

    if (!zone) {
      throw new NotFoundException({
        code: 'YARD_ZONE_NOT_FOUND',
        message: 'Không tìm thấy khu vực bãi.',
      });
    }

    return this.prisma.yardZone.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.colorHex !== undefined ? { colorHex: dto.colorHex } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
    });
  }
}
