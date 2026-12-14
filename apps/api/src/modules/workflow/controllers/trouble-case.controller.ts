// src/modules/workflow/controllers/trouble-case.controller.ts
import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { OverrideTroubleCaseDto } from '../dto/override-trouble-case.dto';
import { TroubleCaseService } from '../services/trouble-case.service';

@Controller('trouble-cases')
export class TroubleCaseController {
  constructor(private readonly troubleCaseService: TroubleCaseService) {}

  @Permissions(PERMISSION_CODES.TROUBLE_GATE_OVERRIDE)
  @Post(':id/override')
  @HttpCode(200)
  async override(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OverrideTroubleCaseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.troubleCaseService.override(id, body.reason, actor) };
  }

  @Permissions(PERMISSION_CODES.CONTAINER_UPDATE)
  @Post(':id/recheck')
  @HttpCode(200)
  async recheck(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.troubleCaseService.recheck(id, actor) };
  }
}
