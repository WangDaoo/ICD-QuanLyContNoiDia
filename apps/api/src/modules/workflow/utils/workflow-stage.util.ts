import { ContainerRepairStatus, ContainerVisitStatus } from '../../../generated/prisma/client';

export const WORKFLOW_STAGES = [
  'AWAITING_APPOINTMENT',
  'IN_YARD',
  'DAMAGED',
  'UNDER_REPAIR',
  'READY',
  'RELEASED',
  'EXITED',
] as const;

export type WorkflowStage = (typeof WORKFLOW_STAGES)[number];

export type WorkflowStageInput = {
  state: ContainerVisitStatus;
  repairStatus: ContainerRepairStatus | null;
  /** true when every GATE_PASS checkpoint is PASS, OVERRIDDEN or SKIPPED. */
  gatePassCheckpointsPassed: boolean;
};

/** Spec §12 precedence: the first matching row wins. */
export function deriveWorkflowStage(input: WorkflowStageInput): WorkflowStage | null {
  switch (input.state) {
    case ContainerVisitStatus.EXITED:
      return 'EXITED';
    case ContainerVisitStatus.CANCELLED:
      return null;
    case ContainerVisitStatus.GATE_PASS_ISSUED:
      return 'RELEASED';
    case ContainerVisitStatus.PENDING:
    case ContainerVisitStatus.AUTHORIZED:
      return 'AWAITING_APPOINTMENT';
    case ContainerVisitStatus.IN_YARD:
      if (input.repairStatus === ContainerRepairStatus.IN_PROGRESS) {
        return 'UNDER_REPAIR';
      }
      if (input.repairStatus === ContainerRepairStatus.PENDING) {
        return 'DAMAGED';
      }
      return input.gatePassCheckpointsPassed ? 'READY' : 'IN_YARD';
    default:
      return null;
  }
}

export function createEmptyStageCounts(): Record<WorkflowStage, number> {
  return Object.fromEntries(WORKFLOW_STAGES.map((stage) => [stage, 0])) as Record<WorkflowStage, number>;
}
