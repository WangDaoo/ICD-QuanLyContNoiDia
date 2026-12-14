import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { WorkInstructionsController } from './work-instructions.controller';
import { WorkInstructionService } from './services/work-instruction.service';

@Module({
  imports: [PrismaModule, WorkflowModule],
  controllers: [WorkInstructionsController],
  providers: [WorkInstructionService],
  exports: [WorkInstructionService],
})
export class WorkInstructionsModule {}
