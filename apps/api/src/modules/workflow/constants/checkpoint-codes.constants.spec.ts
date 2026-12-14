// src/modules/workflow/constants/checkpoint-codes.constants.spec.ts
import { CheckpointStage } from '../../../generated/prisma/client';
import type { CheckpointEvaluation, CheckpointFailure, TroubleCaseDto } from '../types/checkpoint.types';
import {
  CHECKPOINT_CODES,
  NON_OVERRIDABLE_CODES,
  STAGE_CHECKPOINT_CODES,
  WORKFLOW_ERROR_CODES,
} from './checkpoint-codes.constants';

describe('checkpoint codes', () => {
  it('uses the code itself as the value', () => {
    expect(Object.keys(CHECKPOINT_CODES)).toHaveLength(6);
    for (const [key, value] of Object.entries(CHECKPOINT_CODES)) expect(value).toBe(key);
    for (const [key, value] of Object.entries(WORKFLOW_ERROR_CODES)) expect(value).toBe(key);
  });

  it('marks only the operational hold as non-overridable', () => {
    expect(NON_OVERRIDABLE_CODES.has(CHECKPOINT_CODES.OPERATIONAL_HOLD)).toBe(true);
    expect(NON_OVERRIDABLE_CODES.has(CHECKPOINT_CODES.APPOINTMENT_MISSING)).toBe(false);
    expect(NON_OVERRIDABLE_CODES.size).toBe(1);
  });

  it('lists the codes evaluated at each stage', () => {
    expect(STAGE_CHECKPOINT_CODES[CheckpointStage.GATE_IN]).toEqual(['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW']);
    expect(STAGE_CHECKPOINT_CODES[CheckpointStage.GATE_PASS]).toEqual([
      'REPAIR_PENDING',
      'RELEASE_ORDER_MISSING',
      'OUTBOUND_APPOINTMENT_MISSING',
    ]);
    expect(STAGE_CHECKPOINT_CODES[CheckpointStage.GATE_OUT]).toEqual(['APPOINTMENT_MISSING', 'APPOINTMENT_OUT_OF_WINDOW']);
  });

  it('keeps the shared types assignable to the HTTP contract', () => {
    const evaluation: CheckpointEvaluation = {
      stage: CheckpointStage.GATE_IN,
      results: [
        {
          stage: CheckpointStage.GATE_IN,
          code: CHECKPOINT_CODES.APPOINTMENT_MISSING,
          status: 'FAIL',
          message: 'Thiếu lịch hẹn.',
          overridable: true,
        },
      ],
      matchedAppointmentId: null,
    };
    const failure: CheckpointFailure = { code: 'APPOINTMENT_MISSING', message: 'x', overridable: true, troubleCaseId: null };
    const dto: TroubleCaseDto = {
      id: 'case-1',
      containerVisitId: 'visit-1',
      truckVisitId: null,
      stage: CheckpointStage.GATE_IN,
      checkpointCode: 'APPOINTMENT_MISSING',
      overridable: true,
      status: 'OPEN',
      detailJson: null,
      openedAt: '2026-12-09T00:00:00.000Z',
      openedBy: null,
      overriddenAt: null,
      overriddenBy: null,
      overrideReason: null,
      resolvedAt: null,
    };
    expect(evaluation.results).toHaveLength(1);
    expect(failure.troubleCaseId).toBeNull();
    expect(dto.status).toBe('OPEN');
  });
});
