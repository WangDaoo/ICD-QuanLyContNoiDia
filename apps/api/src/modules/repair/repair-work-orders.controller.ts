import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { CompleteWorkOrderDto } from './dtos/complete-work-order.dto';
import { QueryRepairWorkOrdersDto } from './dtos/query-repair-work-orders.dto';
import { StartWorkOrderDto } from './dtos/start-work-order.dto';
import { RepairWorkOrderService } from './services/repair-work-order.service';

@Controller('repair-work-orders')
export class RepairWorkOrdersController {
  constructor(private readonly repairWorkOrderService: RepairWorkOrderService) {}

  @Permissions(PERMISSION_CODES.REPAIR_READ)
  @Get()
  async findMany(
    @Query() query: QueryRepairWorkOrdersDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.repairWorkOrderService.findMany(query, actor);
  }

  @Permissions(PERMISSION_CODES.REPAIR_READ)
  @Get(':id')
  async findById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairWorkOrderService.findById(id, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.REPAIR_EXECUTE)
  @Put(':id/start')
  async start(
    @Param('id') id: string,
    @Body() dto: StartWorkOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairWorkOrderService.start(id, dto, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.REPAIR_EXECUTE)
  @Put(':id/complete')
  async complete(
    @Param('id') id: string,
    @Body() dto: CompleteWorkOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairWorkOrderService.complete(id, dto, actor);
    return { data };
  }
}
