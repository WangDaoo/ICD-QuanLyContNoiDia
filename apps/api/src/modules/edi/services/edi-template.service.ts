import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsEnum, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { EdiTemplateEventType } from '../../../generated/prisma/enums';
import { Prisma } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { isPrismaUniqueConstraintError } from '../../../database/prisma-error.util';
import { PrismaService } from '../../../database/prisma.service';

export class CreateEdiTemplateDtoContent {
  @IsString({ each: true })
  @IsOptional()
  segmentOrder?: string[];

  @IsObject()
  @IsOptional()
  customFields?: Record<string, string>;
}

export class CreateEdiTemplateDto {
  @IsString()
  @MaxLength(100)
  name!: string;

  @IsEnum(EdiTemplateEventType)
  eventType!: EdiTemplateEventType;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  description?: string;
}

export class CreateEdiTemplateVersionDto {
  @IsObject()
  @ValidateNested()
  @Type(() => CreateEdiTemplateDtoContent)
  content!: {
    segmentOrder: string[];
    customFields: Record<string, string>;
  };
}

export interface ValidateEdiTemplateResult {
  valid: boolean;
  errors: string[];
}

// CODECO D95B required segments
const CODECO_REQUIRED_SEGMENTS = ['BGM', 'TDT', 'LOC', 'GID', 'EQD'];

@Injectable()
export class EdiTemplateService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(actor: AuthenticatedUser) {
    return this.prisma.ediTemplate.findMany({
      where: { siteId: actor.icdId },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          take: 1,
        },
        _count: { select: { versions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string, actor: AuthenticatedUser) {
    const template = await this.prisma.ediTemplate.findFirst({
      where: { id, siteId: actor.icdId },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          include: {
            createdBy: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!template) {
      throw new NotFoundException({
        code: 'EDI_TEMPLATE_NOT_FOUND',
        message: 'Không tìm thấy mẫu EDI.',
      });
    }

    return template;
  }

  async create(dto: CreateEdiTemplateDto, actor: AuthenticatedUser) {
    try {
      return await this.prisma.ediTemplate.create({
        data: {
          siteId: actor.icdId,
          name: dto.name,
          eventType: dto.eventType,
          description: dto.description ?? null,
        },
      });
    } catch (error: unknown) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ConflictException({
          code: 'EDI_TEMPLATE_NAME_IN_USE',
          message: 'Tên mẫu EDI đã tồn tại trong site này.',
        });
      }
      throw error;
    }
  }

  async createVersion(templateId: string, dto: CreateEdiTemplateVersionDto, actor: AuthenticatedUser) {
    const template = await this.prisma.ediTemplate.findFirst({
      where: { id: templateId, siteId: actor.icdId },
    });

    if (!template) {
      throw new NotFoundException({
        code: 'EDI_TEMPLATE_NOT_FOUND',
        message: 'Không tìm thấy mẫu EDI.',
      });
    }

    // Auto-increment version using a Serializable transaction to prevent concurrent inserts
    // from both computing the same nextVersion and hitting the @@unique([templateId, version]) constraint.
    return this.prisma.$transaction(
      async (tx) => {
        const latestVersion = await tx.ediTemplateVersion.findFirst({
          where: { templateId },
          orderBy: { version: 'desc' },
        });

        const nextVersion = (latestVersion?.version ?? 0) + 1;

        try {
          return await tx.ediTemplateVersion.create({
            data: {
              templateId,
              version: nextVersion,
              content: dto.content,
              createdById: actor.id,
            },
          });
        } catch (error: unknown) {
          if (isPrismaUniqueConstraintError(error)) {
            throw new ConflictException({
              code: 'EDI_TEMPLATE_VERSION_CONFLICT',
              message: 'Phiên bản EDI đang được tạo đồng thời. Vui lòng thử lại.',
            });
          }
          throw error;
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async validate(templateId: string, actor: AuthenticatedUser): Promise<ValidateEdiTemplateResult> {
    const template = await this.prisma.ediTemplate.findFirst({
      where: { id: templateId, siteId: actor.icdId },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
    });

    if (!template) {
      throw new NotFoundException({
        code: 'EDI_TEMPLATE_NOT_FOUND',
        message: 'Không tìm thấy mẫu EDI.',
      });
    }

    if (template.versions.length === 0) {
      throw new BadRequestException({
        code: 'EDI_TEMPLATE_NO_VERSION',
        message: 'Mẫu EDI chưa có phiên bản nào.',
      });
    }

    const latestVersion = template.versions[0]!;
    const content = latestVersion.content as { segmentOrder?: string[]; customFields?: Record<string, string> };
    const segmentOrder = content.segmentOrder ?? [];

    const errors: string[] = [];

    // Validate CODECO D95B required segments
    for (const seg of CODECO_REQUIRED_SEGMENTS) {
      if (!segmentOrder.includes(seg)) {
        errors.push(`Thiếu segment bắt buộc: ${seg}`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}
