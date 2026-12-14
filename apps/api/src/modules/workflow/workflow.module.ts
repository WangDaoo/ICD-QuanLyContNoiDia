// src/modules/workflow/workflow.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ContainersModule } from '../containers/containers.module';
import { TroubleCaseController } from './controllers/trouble-case.controller';
import { WorkflowController } from './controllers/workflow.controller';
import { CheckpointService } from './services/checkpoint.service';
import { TroubleCaseService } from './services/trouble-case.service';
import { WorkflowSettingsService } from './services/workflow-settings.service';
import { WorkflowStageService } from './services/workflow-stage.service';

@Module({
  imports: [PrismaModule, forwardRef(() => ContainersModule)],
  controllers: [TroubleCaseController, WorkflowController],
  providers: [WorkflowSettingsService, CheckpointService, TroubleCaseService, WorkflowStageService],
  exports: [WorkflowSettingsService, CheckpointService, TroubleCaseService, WorkflowStageService],
})
export class WorkflowModule {}
