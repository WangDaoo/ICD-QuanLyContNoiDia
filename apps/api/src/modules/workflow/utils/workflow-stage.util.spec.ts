import { ContainerRepairStatus, ContainerVisitStatus } from '../../../generated/prisma/client';
import {
  WORKFLOW_STAGES,
  createEmptyStageCounts,
  deriveWorkflowStage,
  type WorkflowStage,
} from './workflow-stage.util';

describe('deriveWorkflowStage', () => {
  it.each<[string, ContainerVisitStatus, ContainerRepairStatus | null, boolean, WorkflowStage | null]>([
    ['EXITED wins over everything', ContainerVisitStatus.EXITED, ContainerRepairStatus.PENDING, false, 'EXITED'],
    ['CANCELLED has no stage', ContainerVisitStatus.CANCELLED, null, true, null],
    ['GATE_PASS_ISSUED is RELEASED', ContainerVisitStatus.GATE_PASS_ISSUED, ContainerRepairStatus.IN_PROGRESS, false, 'RELEASED'],
    ['PENDING awaits appointment', ContainerVisitStatus.PENDING, null, false, 'AWAITING_APPOINTMENT'],
    ['AUTHORIZED awaits appointment', ContainerVisitStatus.AUTHORIZED, null, true, 'AWAITING_APPOINTMENT'],
    ['IN_YARD with repair IN_PROGRESS', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.IN_PROGRESS, true, 'UNDER_REPAIR'],
    ['IN_YARD with repair PENDING', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.PENDING, true, 'DAMAGED'],
    ['IN_YARD, repair COMPLETED, checkpoints passed', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.COMPLETED, true, 'READY'],
    ['IN_YARD, no repair, checkpoints passed', ContainerVisitStatus.IN_YARD, null, true, 'READY'],
    ['IN_YARD, checkpoints not passed', ContainerVisitStatus.IN_YARD, null, false, 'IN_YARD'],
    ['IN_YARD, repair CANCELLED, checkpoints not passed', ContainerVisitStatus.IN_YARD, ContainerRepairStatus.CANCELLED, false, 'IN_YARD'],
  ])('%s', (_label, state, repairStatus, gatePassCheckpointsPassed, expected) => {
    expect(deriveWorkflowStage({ state, repairStatus, gatePassCheckpointsPassed })).toBe(expected);
  });

  it('createEmptyStageCounts returns every stage at 0', () => {
    const counts = createEmptyStageCounts();

    expect(Object.keys(counts).sort()).toEqual([...WORKFLOW_STAGES].sort());
    expect(Object.values(counts).every((value) => value === 0)).toBe(true);
  });
});
