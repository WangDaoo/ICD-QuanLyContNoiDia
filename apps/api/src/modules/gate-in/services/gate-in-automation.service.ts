import { Injectable } from '@nestjs/common';
import {
  ContainerConditionCode,
  Prisma,
  WorkInstructionType,
} from '../../../generated/prisma/client';
import { RepairEstimateService } from '../../repair/services/repair-estimate.service';
import { WorkInstructionService } from '../../work-instructions/services/work-instruction.service';

const DAMAGED_CONDITIONS: ReadonlySet<ContainerConditionCode> = new Set<ContainerConditionCode>([
  ContainerConditionCode.MAJOR_DAMAGE,
  ContainerConditionCode.NOT_SUITABLE_FOR_USE,
]);

export type GateInAutomationInput = {
  siteId: string;
  containerVisitId: string;
  eirRecordId: string;
  conditionCode: ContainerConditionCode;
  conditionNotes: string | null;
  actorId: string;
};

@Injectable()
export class GateInAutomationService {
  constructor(
    private readonly workInstructionService: WorkInstructionService,
    private readonly repairEstimateService: RepairEstimateService,
  ) {}

  async afterGateInTx(
    tx: Prisma.TransactionClient,
    input: GateInAutomationInput,
  ): Promise<{ draftEstimateId: string | null }> {
    await this.workInstructionService.openSystemInstruction(tx, {
      siteId: input.siteId,
      containerVisitId: input.containerVisitId,
      wiType: WorkInstructionType.MOVE,
      notes: 'Di chuyển vào bãi sau gate-in',
      actorId: input.actorId,
    });

    if (!DAMAGED_CONDITIONS.has(input.conditionCode)) {
      return { draftEstimateId: null };
    }

    const draft = await this.repairEstimateService.createDraftInTx(tx, {
      siteId: input.siteId,
      containerVisitId: input.containerVisitId,
      eirRecordId: input.eirRecordId,
      actorId: input.actorId,
    });

    await this.workInstructionService.openSystemInstruction(tx, {
      siteId: input.siteId,
      containerVisitId: input.containerVisitId,
      wiType: WorkInstructionType.SURVEY,
      notes: `Giám định hư hỏng: ${input.conditionNotes ?? 'không có ghi chú'}`,
      actorId: input.actorId,
    });

    return { draftEstimateId: draft.id };
  }
}
