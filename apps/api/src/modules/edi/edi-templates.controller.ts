import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { CreateEdiTemplateDto, CreateEdiTemplateVersionDto } from './services/edi-template.service';
import { EdiTemplateService } from './services/edi-template.service';

@Controller()
export class EdiTemplatesController {
  constructor(private readonly service: EdiTemplateService) {}

  @Permissions(PERMISSION_CODES.EDI_TEMPLATE_MANAGE)
  @Get('edi-templates')
  async findAll(@CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.findAll(actor) };
  }

  @Permissions(PERMISSION_CODES.EDI_TEMPLATE_MANAGE)
  @Get('edi-templates/:id')
  async findById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.findById(id, actor) };
  }

  @Permissions(PERMISSION_CODES.EDI_TEMPLATE_MANAGE)
  @Post('edi-templates')
  async create(@Body() dto: CreateEdiTemplateDto, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.create(dto, actor) };
  }

  @Permissions(PERMISSION_CODES.EDI_TEMPLATE_MANAGE)
  @Post('edi-templates/:id/versions')
  async createVersion(
    @Param('id') id: string,
    @Body() dto: CreateEdiTemplateVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.service.createVersion(id, dto, actor) };
  }

  @Permissions(PERMISSION_CODES.EDI_TEMPLATE_MANAGE)
  @Post('edi-templates/:id/validate')
  async validate(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.validate(id, actor) };
  }
}
