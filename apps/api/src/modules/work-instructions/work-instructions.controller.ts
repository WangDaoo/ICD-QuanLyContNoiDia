import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { CreateWorkInstructionDto } from './dtos/create-work-instruction.dto';
import { QueryWorkInstructionsDto } from './dtos/query-work-instructions.dto';
import type { CompleteWorkInstructionDto } from './services/work-instruction.service';
import { WorkInstructionService } from './services/work-instruction.service';

@Controller()
export class WorkInstructionsController {
  constructor(private readonly service: WorkInstructionService) {}

  @Permissions(PERMISSION_CODES.WORK_INSTRUCTION_EXECUTE)
  @Get('work-instructions')
  async findAll(
    @Query() query: QueryWorkInstructionsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.findAll(actor, query);
  }

  @Permissions(PERMISSION_CODES.WORK_INSTRUCTION_EXECUTE)
  @Get('work-instructions/:id')
  async findById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.findById(id, actor) };
  }

  @Permissions(PERMISSION_CODES.WORK_INSTRUCTION_EXECUTE)
  @Post('work-instructions')
  async create(@Body() dto: CreateWorkInstructionDto, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.create(dto, actor) };
  }

  @Permissions(PERMISSION_CODES.WORK_INSTRUCTION_EXECUTE)
  @Put('work-instructions/:id/start')
  async start(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.start(id, actor) };
  }

  @Permissions(PERMISSION_CODES.WORK_INSTRUCTION_EXECUTE)
  @Put('work-instructions/:id/complete')
  async complete(
    @Param('id') id: string,
    @Body() dto: CompleteWorkInstructionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.service.complete(id, dto, actor) };
  }

  @Permissions(PERMISSION_CODES.WORK_INSTRUCTION_EXECUTE)
  @Delete('work-instructions/:id')
  async cancel(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.cancel(id, actor) };
  }
}
