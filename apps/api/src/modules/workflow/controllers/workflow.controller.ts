import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';

import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { WorkflowStageService } from '../services/workflow-stage.service';

@Controller()
export class WorkflowController {
  constructor(private readonly workflowStageService: WorkflowStageService) {}

  @Permissions(PERMISSION_CODES.CONTAINER_READ)
  @Get('containers/:visitId/workflow')
  async getVisitWorkflow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('visitId', ParseUUIDPipe) visitId: string,
  ) {
    return { data: await this.workflowStageService.getVisitWorkflow(user.icdId, visitId) };
  }

  @Permissions(PERMISSION_CODES.CONTAINER_READ)
  @Get('workflow/stage-summary')
  async getStageSummary(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.workflowStageService.getStageSummary(user.icdId) };
  }
}
