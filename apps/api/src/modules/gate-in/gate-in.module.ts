import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ContainersModule } from '../containers/containers.module';
import { MovementOrdersModule } from '../movement-orders/movement-orders.module';
import { RepairModule } from '../repair/repair.module';
import { TruckVisitsModule } from '../truck-visits/truck-visits.module';
import { EdiModule } from '../edi/edi.module';
import { TruckAppointmentsModule } from '../truck-appointments/truck-appointments.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { WorkInstructionsModule } from '../work-instructions/work-instructions.module';
import { GateInController } from './gate-in.controller';
import { GateInService } from './gate-in.service';
import { GateInPolicy } from './policies/gate-in.policy';
import { GateInAutomationService } from './services/gate-in-automation.service';

@Module({
  imports: [
    PrismaModule,
    ContainersModule,
    MovementOrdersModule,
    RepairModule,
    TruckVisitsModule,
    EdiModule,
    TruckAppointmentsModule,
    WorkflowModule,
    WorkInstructionsModule,
  ],
  controllers: [GateInController],
  providers: [GateInService, GateInPolicy, GateInAutomationService],
  exports: [GateInService, GateInPolicy],
})
export class GateInModule {}
