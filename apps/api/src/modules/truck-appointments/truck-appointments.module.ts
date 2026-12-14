import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { TruckAppointmentsController } from './truck-appointments.controller';
import { TruckAppointmentService } from './services/truck-appointment.service';

@Module({
  imports: [PrismaModule],
  controllers: [TruckAppointmentsController],
  providers: [TruckAppointmentService],
  exports: [TruckAppointmentService],
})
export class TruckAppointmentsModule {}
