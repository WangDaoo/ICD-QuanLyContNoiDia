import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapStageSummaryDto, mapTroubleCaseDto, mapVisitWorkflowDto } from './workflow.mapper';

test('mapTroubleCaseDto fills defaults and actor names', () => {
  const mapped = mapTroubleCaseDto({
    id: 'case-1',
    containerVisitId: 'v1',
    stage: 'GATE_PASS',
    checkpointCode: 'REPAIR_PENDING',
    overridable: true,
    status: 'OVERRIDDEN',
    openedAt: '2026-12-09T01:00:00.000Z',
    openedBy: { id: 'u1', name: 'Nguyễn Văn A' },
    overriddenBy: { id: 'u2', fullName: 'Trần Quản Lý' },
    overrideReason: 'Khách cam kết sửa tại kho',
  });
  assert.equal(mapped.stage, 'GATE_PASS');
  assert.equal(mapped.status, 'OVERRIDDEN');
  assert.equal(mapped.truckVisitId, null);
  assert.equal(mapped.detailJson, null);
  assert.deepEqual(mapped.openedBy, { id: 'u1', fullName: 'Nguyễn Văn A' });
  assert.deepEqual(mapped.overriddenBy, { id: 'u2', fullName: 'Trần Quản Lý' });
  assert.equal(mapped.overrideReason, 'Khách cam kết sửa tại kho');
  assert.equal(mapped.resolvedAt, null);
  assert.equal(mapTroubleCaseDto(null).status, 'OPEN');
});

test('mapVisitWorkflowDto maps three stages and unknown values', () => {
  const workflow = mapVisitWorkflowDto({
    visitId: 'v1',
    stage: 'CANCELLED',
    hasOpenTroubleCase: false,
    checkpoints: {
      GATE_IN: [{ code: 'APPOINTMENT_MISSING', status: 'PASS', message: 'Khớp lịch hẹn', overridable: true }],
      GATE_PASS: [{ code: 'REPAIR_PENDING', status: 'WEIRD', message: 'Chưa sửa', overridable: true, troubleCaseId: 'case-2' }],
    },
    troubleCases: [
      { id: 'case-2', containerVisitId: 'v1', stage: 'GATE_PASS', checkpointCode: 'REPAIR_PENDING', status: 'OPEN', overridable: true },
    ],
    openWorkInstructions: [{ id: 'wi-1', wiType: 'REPAIR', status: 'OPEN', createdAt: '2026-12-09T02:00:00.000Z' }],
    appointments: { in: { id: 'a1', direction: 'IN', status: 'COMPLETED', slotStart: 's', slotEnd: 'e' }, out: null },
    releaseOrder: { id: 'ro-1', referenceNumber: 'RO-001', status: 'AUTHORIZED' },
  });
  assert.equal(workflow.stage, null);
  assert.equal(workflow.hasOpenTroubleCase, true);
  assert.equal(workflow.checkpoints.GATE_IN[0]?.stage, 'GATE_IN');
  assert.equal(workflow.checkpoints.GATE_IN[0]?.troubleCaseId, null);
  assert.equal(workflow.checkpoints.GATE_PASS[0]?.status, 'FAIL');
  assert.equal(workflow.checkpoints.GATE_PASS[0]?.troubleCaseId, 'case-2');
  assert.deepEqual(workflow.checkpoints.GATE_OUT, []);
  assert.equal(workflow.appointments.in?.plateNumber, null);
  assert.equal(workflow.appointments.out, null);
  assert.equal(workflow.releaseOrder?.referenceNumber, 'RO-001');
  assert.equal(workflow.releaseOrder?.validUntil, null);
  assert.equal(workflow.openWorkInstructions[0]?.wiType, 'REPAIR');
});

test('mapStageSummaryDto zero-fills counts and parses numeric strings', () => {
  const summary = mapStageSummaryDto({ counts: { IN_YARD: 12, DAMAGED: '3' }, openTroubleCases: '2' });
  assert.equal(summary.counts.IN_YARD, 12);
  assert.equal(summary.counts.DAMAGED, 3);
  assert.equal(summary.counts.EXITED, 0);
  assert.equal(Object.keys(summary.counts).length, 7);
  assert.equal(summary.openTroubleCases, 2);
});
