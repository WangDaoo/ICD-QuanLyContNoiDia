import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { WorkInstructionsModule } from '../work-instructions/work-instructions.module';
import { RepairEstimatesController } from './repair-estimates.controller';
import { RepairWorkOrdersController } from './repair-work-orders.controller';
import { RepairEstimateService } from './services/repair-estimate.service';
import { RepairWorkOrderService } from './services/repair-work-order.service';

@Module({
  imports: [PrismaModule, WorkInstructionsModule],
  controllers: [RepairEstimatesController, RepairWorkOrdersController],
  providers: [RepairEstimateService, RepairWorkOrderService],
  exports: [RepairEstimateService, RepairWorkOrderService],
})
export class RepairModule {}
