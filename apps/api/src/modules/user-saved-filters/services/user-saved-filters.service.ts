import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CreateUserSavedFilterDto } from '../dtos/create-user-saved-filter.dto';

@Injectable()
export class UserSavedFiltersService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(view: string, actor: AuthenticatedUser) {
    return this.prisma.userSavedFilter.findMany({
      where: {
        userId: actor.id,
        view,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(dto: CreateUserSavedFilterDto, actor: AuthenticatedUser) {
    return this.prisma.userSavedFilter.create({
      data: {
        userId: actor.id,
        view: dto.view,
        name: dto.name,
        filterJson: dto.filterJson as Prisma.InputJsonValue,
      },
    });
  }

  async remove(id: string, actor: AuthenticatedUser) {
    const filter = await this.prisma.userSavedFilter.findUnique({ where: { id } });
    if (!filter) {
      throw new NotFoundException({
        code: 'SAVED_FILTER_NOT_FOUND',
        message: 'Không tìm thấy bộ lọc đã lưu.',
      });
    }
    if (filter.userId !== actor.id) {
      throw new ForbiddenException({
        code: 'SAVED_FILTER_FORBIDDEN',
        message: 'Bạn không có quyền xóa bộ lọc này.',
      });
    }
    await this.prisma.userSavedFilter.delete({ where: { id } });
  }
}
