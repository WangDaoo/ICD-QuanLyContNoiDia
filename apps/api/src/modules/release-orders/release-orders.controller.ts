import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CustomerScoped } from '../../common/decorators/customer-scoped.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { CreateReleaseOrderDto } from './dtos/create-release-order.dto';
import { QueryReleaseOrdersDto } from './dtos/query-release-orders.dto';
import { ReleaseOrderService } from './services/release-order.service';

@Controller('release-orders')
export class ReleaseOrdersController {
  constructor(private readonly releaseOrderService: ReleaseOrderService) {}

  @CustomerScoped()
  @Permissions(PERMISSION_CODES.RELEASE_ORDER_READ)
  @Get()
  async findMany(@Query() query: QueryReleaseOrdersDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.releaseOrderService.findMany(query, actor);
  }

  @CustomerScoped()
  @Permissions(PERMISSION_CODES.RELEASE_ORDER_READ)
  @Get(':id')
  async findById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.releaseOrderService.findById(id, actor);
    return { data };
  }

  @CustomerScoped()
  @Permissions(PERMISSION_CODES.RELEASE_ORDER_CREATE)
  @Post()
  async create(@Body() dto: CreateReleaseOrderDto, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.releaseOrderService.create(dto, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.RELEASE_ORDER_AUTHORIZE)
  @Put(':id/authorize')
  async authorize(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.releaseOrderService.authorize(id, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.RELEASE_ORDER_AUTHORIZE)
  @Put(':id/cancel')
  async cancel(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.releaseOrderService.cancel(id, actor);
    return { data };
  }
}
