import { Body, Controller, Get, Param, Patch, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { QueryTroubleGateDto } from './dtos/query-trouble-gate.dto';
import { TroubleGateService } from './services/trouble-gate.service';

@Controller()
export class TroubleGateController {
  constructor(private readonly service: TroubleGateService) {}

  @Permissions(PERMISSION_CODES.CONTAINER_READ)
  @Get('trouble-gate')
  async findAll(
    @Query() query: QueryTroubleGateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.findAll(actor, query);
  }

  @Permissions(PERMISSION_CODES.CONTAINER_UPDATE)
  @Put('containers/:visitId/clear-trouble-gate')
  async clearTroubleGate(
    @Param('visitId') visitId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.service.clearTroubleGate(visitId, actor) };
  }

  @Permissions(PERMISSION_CODES.CONTAINER_UPDATE)
  @Patch('containers/:visitId/priority-flag')
  async setPriorityFlag(
    @Param('visitId') visitId: string,
    @Body() body: { priorityFlag: boolean },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.service.setPriorityFlag(visitId, body.priorityFlag, actor) };
  }
}
