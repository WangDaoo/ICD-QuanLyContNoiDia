import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';

import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { CreateEirDto } from './dtos/create-eir.dto';
import { QueryEirDto } from './dtos/query-eir.dto';
import { EirService } from './services/eir.service';

@Controller('eir')
export class EirController {
  constructor(private readonly eirService: EirService) {}

  @Get()
  @Permissions(PERMISSION_CODES.EIR_READ)
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryEirDto,
  ) {
    return this.eirService.findAll(query, user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions(PERMISSION_CODES.EIR_CREATE)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEirDto,
  ) {
    return this.eirService.createEir(dto, user);
  }

  @Get(':id')
  @Permissions(PERMISSION_CODES.EIR_READ)
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.eirService.findById(id, user);
  }
}
