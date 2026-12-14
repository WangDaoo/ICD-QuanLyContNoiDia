import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { WorkflowModule } from '../workflow/workflow.module';
import { ContainersController } from './containers.controller';
import { ContainersService } from './containers.service';
import { FieldEvidenceController } from './field-evidence.controller';
import { FieldEvidenceService } from './field-evidence.service';
import { ContainerStatePolicy } from './policies/container-state.policy';
import { ContainerEventService } from './services/container-event.service';
import { ContainerVisitTransitionService } from './services/container-visit-transition.service';

@Module({
  imports: [PrismaModule, forwardRef(() => WorkflowModule)],
  controllers: [ContainersController, FieldEvidenceController],
  providers: [
    FieldEvidenceService,
    ContainersService,
    ContainerStatePolicy,
    ContainerEventService,
    ContainerVisitTransitionService,
  ],
  exports: [
    ContainersService,
    ContainerStatePolicy,
    ContainerEventService,
    ContainerVisitTransitionService,
  ],
})
export class ContainersModule {}
