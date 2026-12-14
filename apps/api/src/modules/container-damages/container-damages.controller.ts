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
import { CreateContainerDamageDto } from './dtos/create-container-damage.dto';
import { QueryContainerDamagesDto } from './dtos/query-container-damages.dto';
import { ContainerDamagesService } from './services/container-damages.service';

@Controller('container-damages')
export class ContainerDamagesController {
  constructor(private readonly containerDamagesService: ContainerDamagesService) {}

  @Get()
  @Permissions(PERMISSION_CODES.CONTAINER_READ)
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryContainerDamagesDto,
  ) {
    return this.containerDamagesService.findAll(query, user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions(PERMISSION_CODES.EIR_CREATE)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateContainerDamageDto,
  ) {
    return this.containerDamagesService.create(dto, user);
  }

  @Get(':id')
  @Permissions(PERMISSION_CODES.CONTAINER_READ)
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.containerDamagesService.findById(id, user);
  }
}
