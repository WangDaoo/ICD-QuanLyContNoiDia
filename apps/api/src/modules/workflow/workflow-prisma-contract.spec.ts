// src/modules/workflow/workflow-prisma-contract.spec.ts
import type { Prisma } from '../../generated/prisma/client';
import { AppointmentDirection, CheckpointStage, TroubleCaseStatus } from '../../generated/prisma/enums';

describe('Prisma contract for the ContPark workflow', () => {
  it('exposes the workflow enums', () => {
    expect(Object.values(AppointmentDirection)).toEqual(['IN', 'OUT']);
    expect(Object.values(CheckpointStage)).toEqual(['GATE_IN', 'GATE_PASS', 'GATE_OUT']);
    expect(Object.values(TroubleCaseStatus)).toEqual(['OPEN', 'OVERRIDDEN', 'RESOLVED']);
  });

  it('types TroubleCase and the new TruckAppointment fields', () => {
    const troubleCase: Prisma.TroubleCaseUncheckedCreateInput = {
      siteId: 'site-1',
      containerVisitId: 'visit-1',
      stage: CheckpointStage.GATE_IN,
      checkpointCode: 'APPOINTMENT_MISSING',
      overridable: true,
      openedById: 'user-1',
    };
    const appointment: Pick<Prisma.TruckAppointmentUncheckedCreateInput, 'direction' | 'releaseOrderId'> = {
      direction: AppointmentDirection.OUT,
      releaseOrderId: null,
    };
    expect(troubleCase.status).toBeUndefined();
    expect(appointment.direction).toBe('OUT');
  });
});
