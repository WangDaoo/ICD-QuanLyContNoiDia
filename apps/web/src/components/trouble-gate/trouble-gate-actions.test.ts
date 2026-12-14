// apps/web/src/components/trouble-gate/trouble-gate-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TroubleGateRow } from '../../services/mappers/trouble-gate-row.mapper';
import type { TroubleCaseDto } from '../../services/workflow';
import { troubleGateActions } from './trouble-gate-actions';

function troubleCase(id: string, checkpointCode: string, overridable: boolean): TroubleCaseDto {
  return {
    id,
    containerVisitId: 'cv-1',
    truckVisitId: null,
    stage: 'GATE_IN',
    checkpointCode,
    overridable,
    status: 'OPEN',
    detailJson: null,
    openedAt: '2026-12-01T01:00:00.000Z',
    openedBy: null,
    overriddenAt: null,
    overriddenBy: null,
    overrideReason: null,
    resolvedAt: null,
  };
}

const row: TroubleGateRow = {
  id: 'cv-1',
  containerNumber: 'MSCU1234567',
  priorityFlag: false,
  troubleGateAt: '2026-12-01T01:00:00.000Z',
  truckVisitCodes: [],
  plates: [],
  transporterNames: [],
  holds: [],
  openCases: [troubleCase('tc-1', 'APPOINTMENT_MISSING', true)],
};

const ALL = { canUpdate: true, canOverride: true };
const labels = (target: TroubleGateRow, abilities = ALL) => troubleGateActions(target, abilities).map((a) => a.label);

test('a stuck container: priority, recheck, override — no resolve', () => {
  assert.deepEqual(labels(row), ['Ưu tiên', 'Kiểm tra lại', 'Duyệt vượt']);
});

test('priority toggles both ways', () => {
  const [action] = troubleGateActions({ ...row, priorityFlag: true }, ALL);
  assert.equal(action.kind, 'priority');
  assert.equal(action.label, 'Bỏ ưu tiên');
  assert.equal(action.kind === 'priority' && action.next, false);
});

test('resolve only appears once no case is open', () => {
  assert.deepEqual(labels({ ...row, openCases: [] }), ['Ưu tiên', 'Giải quyết']);
});

test('override needs the permission and an overridable case', () => {
  assert.deepEqual(labels({ ...row, openCases: [troubleCase('tc-1', 'OPERATIONAL_HOLD', false)] }), [
    'Ưu tiên',
    'Kiểm tra lại',
  ]);
  assert.deepEqual(labels(row, { canUpdate: false, canOverride: true }), ['Duyệt vượt']);
  assert.deepEqual(labels(row, { canUpdate: true, canOverride: false }), ['Ưu tiên', 'Kiểm tra lại']);
  assert.deepEqual(labels(row, { canUpdate: false, canOverride: false }), []);
});

test('several open cases name the checkpoint in each label', () => {
  const many = { ...row, openCases: [row.openCases[0], troubleCase('tc-2', 'REPAIR_PENDING', false)] };
  assert.deepEqual(labels(many), [
    'Ưu tiên',
    'Kiểm tra lại: Chưa có lịch hẹn xe',
    'Duyệt vượt: Chưa có lịch hẹn xe',
    'Kiểm tra lại: Container hỏng chưa sửa xong',
  ]);
  assert.equal(new Set(troubleGateActions(many, ALL).map((action) => action.key)).size, 4);
});
