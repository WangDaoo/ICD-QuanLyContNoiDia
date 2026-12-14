import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { CreateRepairEstimateDto } from './dtos/create-repair-estimate.dto';
import { QueryRepairEstimatesDto } from './dtos/query-repair-estimates.dto';
import { RejectRepairEstimateDto } from './dtos/reject-repair-estimate.dto';
import { RepairEstimateService } from './services/repair-estimate.service';

@Controller('repair-estimates')
export class RepairEstimatesController {
  constructor(private readonly repairEstimateService: RepairEstimateService) {}

  @Permissions(PERMISSION_CODES.REPAIR_READ)
  @Get()
  async findMany(
    @Query() query: QueryRepairEstimatesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.repairEstimateService.findMany(query, actor);
  }

  @Permissions(PERMISSION_CODES.REPAIR_READ)
  @Get(':id')
  async findById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairEstimateService.findById(id, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.REPAIR_CREATE)
  @Post()
  async create(
    @Body() dto: CreateRepairEstimateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairEstimateService.create(dto, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.REPAIR_CREATE)
  @Put(':id/submit')
  async submit(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairEstimateService.submit(id, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.REPAIR_APPROVE)
  @Put(':id/approve')
  async approve(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairEstimateService.approve(id, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.REPAIR_APPROVE)
  @Put(':id/reject')
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectRepairEstimateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairEstimateService.reject(id, dto, actor);
    return { data };
  }

  @Permissions(PERMISSION_CODES.REPAIR_CREATE)
  @Put(':id/revise')
  async revise(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.repairEstimateService.revise(id, actor);
    return { data };
  }
}
