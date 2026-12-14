import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { CreateTruckAppointmentDto } from './dtos/create-truck-appointment.dto';
import { QueryTruckAppointmentsDto } from './dtos/query-truck-appointments.dto';
import { TruckAppointmentService } from './services/truck-appointment.service';

@Controller()
export class TruckAppointmentsController {
  constructor(private readonly service: TruckAppointmentService) {}

  @Permissions(PERMISSION_CODES.TRUCK_APPOINTMENT_MANAGE)
  @Get('truck-appointments')
  async findAll(
    @Query() query: QueryTruckAppointmentsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.service.findAll(actor, query);
  }

  @Permissions(PERMISSION_CODES.TRUCK_APPOINTMENT_MANAGE)
  @Get('truck-appointments/:id')
  async findById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.findById(id, actor) };
  }

  @Permissions(PERMISSION_CODES.TRUCK_APPOINTMENT_MANAGE)
  @Post('truck-appointments')
  async create(@Body() dto: CreateTruckAppointmentDto, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.create(dto, actor) };
  }

  @Permissions(PERMISSION_CODES.TRUCK_APPOINTMENT_MANAGE)
  @Put('truck-appointments/:id/confirm')
  async confirm(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.confirm(id, actor) };
  }

  @Permissions(PERMISSION_CODES.TRUCK_APPOINTMENT_MANAGE)
  @Put('truck-appointments/:id/check-in')
  async checkIn(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.checkIn(id, actor) };
  }

  @Permissions(PERMISSION_CODES.TRUCK_APPOINTMENT_MANAGE)
  @Delete('truck-appointments/:id')
  async cancel(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return { data: await this.service.cancel(id, actor) };
  }
}
