import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { CreateDepotOrderDto } from './dtos/create-depot-order.dto';
import { QueryDepotOrdersDto } from './dtos/query-depot-orders.dto';
import { DepotOrderService } from './services/depot-order.service';

@Controller('depot-orders')
export class DepotOrdersController {
  constructor(private readonly depotOrderService: DepotOrderService) {}

  @Permissions(PERMISSION_CODES.DEPOT_ORDER_READ)
  @Get()
  async findMany(@Query() query: QueryDepotOrdersDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.depotOrderService.findMany(query, actor);
  }

  @Permissions(PERMISSION_CODES.DEPOT_ORDER_READ)
  @Get(':id')
  async findById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.depotOrderService.findById(id, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.DEPOT_ORDER_MANAGE)
  @Post()
  async create(@Body() dto: CreateDepotOrderDto, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.depotOrderService.create(dto, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.DEPOT_ORDER_MANAGE)
  @Put(':id/activate')
  async activate(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.depotOrderService.activate(id, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.DEPOT_ORDER_MANAGE)
  @Put(':id/cancel')
  async cancel(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.depotOrderService.cancel(id, actor);
    return { data };
  }
}
