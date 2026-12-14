// src/modules/workflow/workflow.module.spec.ts
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CheckpointService } from './services/checkpoint.service';
import { TroubleCaseService } from './services/trouble-case.service';
import { WorkflowSettingsService } from './services/workflow-settings.service';
import { WorkflowModule } from './workflow.module';

@Global()
@Module({
  providers: [{ provide: AuditService, useValue: { record: jest.fn() } }],
  exports: [AuditService],
})
class FakeAuditModule {}

describe('WorkflowModule', () => {
  it('wires CheckpointService and TroubleCaseService to each other', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [FakeAuditModule, WorkflowModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();

    const checkpoints = moduleRef.get(CheckpointService);
    const troubleCases = moduleRef.get(TroubleCaseService);

    expect(moduleRef.get(WorkflowSettingsService)).toBeInstanceOf(WorkflowSettingsService);
    expect((checkpoints as unknown as { troubleCaseService: unknown }).troubleCaseService).toBe(troubleCases);
    expect((troubleCases as unknown as { checkpointService: unknown }).checkpointService).toBe(checkpoints);
    await moduleRef.close();
  });
});
