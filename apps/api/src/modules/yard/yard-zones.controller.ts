import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { CreateYardZoneDto, UpdateYardZoneDto } from './services/yard-zone.service';
import { YardZoneService } from './services/yard-zone.service';

@Controller()
export class YardZonesController {
  constructor(private readonly service: YardZoneService) {}

  @Permissions(PERMISSION_CODES.YARD_CONFIGURE)
  @Get('yard-zones')
  async findAll(@CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.findAll(actor) };
  }

  @Permissions(PERMISSION_CODES.YARD_CONFIGURE)
  @Get('yard-zones/:id')
  async findById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.findById(id, actor) };
  }

  @Permissions(PERMISSION_CODES.YARD_CONFIGURE)
  @Post('yard-zones')
  async create(@Body() dto: CreateYardZoneDto, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.create(dto, actor) };
  }

  @Permissions(PERMISSION_CODES.YARD_CONFIGURE)
  @Put('yard-zones/:id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateYardZoneDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.service.update(id, dto, actor) };
  }
}
