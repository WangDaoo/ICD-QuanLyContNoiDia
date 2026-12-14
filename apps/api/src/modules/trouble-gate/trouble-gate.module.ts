import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { TroubleGateController } from './trouble-gate.controller';
import { TroubleGateService } from './services/trouble-gate.service';

@Module({
  imports: [PrismaModule, WorkflowModule],
  controllers: [TroubleGateController],
  providers: [TroubleGateService],
  exports: [TroubleGateService],
})
export class TroubleGateModule {}
