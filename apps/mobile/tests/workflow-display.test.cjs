'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');
const path = require('path');
const fs = require('fs');

function loadModule(relPath) {
  const fullPath = path.resolve(__dirname, '..', relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const result = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const m = { exports: {} };
  const fn = new Function('module', 'exports', 'require', result.outputText);
  fn(m, m.exports, () => ({}));
  return m.exports;
}

const wd = loadModule('src/features/workflow/workflow-display.ts');

test('workflowStageDisplay maps every stage', () => {
  for (const stage of ['AWAITING_APPOINTMENT', 'IN_YARD', 'DAMAGED', 'UNDER_REPAIR', 'READY', 'RELEASED', 'EXITED']) {
    const { label, variant } = wd.workflowStageDisplay(stage);
    assert.ok(label.length > 0, `${stage} label empty`);
    assert.ok(['neutral', 'info', 'success', 'warning', 'danger'].includes(variant), `${stage} variant invalid`);
  }
});

// ApiError.body is the raw API response: GlobalExceptionFilter wraps CheckpointService's 409 as
// { error: { code: 'CHECKPOINT_FAILED', message, details: { stage, failures } }, requestId }.
const checkpointConflict = (details, code = 'CHECKPOINT_FAILED') => ({
  name: 'ApiError',
  status: 409,
  message: 'Container chưa qua được chốt kiểm soát cổng vào.',
  body: { error: { code, message: 'Container chưa qua được chốt kiểm soát cổng vào.', details }, requestId: 'req-1' },
});

test('parseCheckpointFailure reads the 409 CHECKPOINT_FAILED envelope the API actually sends', () => {
  const result = wd.parseCheckpointFailure(checkpointConflict({
    stage: 'GATE_IN',
    failures: [
      { code: 'APPOINTMENT_MISSING', message: 'Chưa có lịch hẹn.', overridable: true, troubleCaseId: 'tc1' },
      { code: 'OPERATIONAL_HOLD', message: 'Container bị giữ.', overridable: false, troubleCaseId: null },
    ],
  }));
  assert.ok(result !== null);
  assert.equal(result.stage, 'GATE_IN');
  assert.equal(result.message, 'Container chưa qua được chốt kiểm soát cổng vào.');
  assert.equal(result.failures.length, 2);
  assert.equal(result.failures[0].code, 'APPOINTMENT_MISSING');
  assert.equal(result.failures[0].overridable, true);
  assert.equal(result.failures[0].troubleCaseId, 'tc1');
  assert.equal(result.failures[1].overridable, false);
  assert.equal(result.failures[1].troubleCaseId, null);
});

test('parseCheckpointFailure rejects other conflicts, unknown stages and empty failure lists', () => {
  const failures = [{ code: 'APPOINTMENT_MISSING', message: 'Chưa có lịch hẹn.', overridable: true }];
  assert.equal(wd.parseCheckpointFailure(checkpointConflict({ stage: 'GATE_IN', failures }, 'CONFLICT')), null);
  assert.equal(wd.parseCheckpointFailure(checkpointConflict({ stage: 'YARD', failures })), null);
  assert.equal(wd.parseCheckpointFailure(checkpointConflict({ stage: 'GATE_IN', failures: [] })), null);
  assert.equal(wd.parseCheckpointFailure(checkpointConflict(undefined)), null);
});

test('parseCheckpointFailure returns null for unrelated or missing errors', () => {
  assert.equal(wd.parseCheckpointFailure(null), null);
  assert.equal(wd.parseCheckpointFailure(undefined), null);
  assert.equal(wd.parseCheckpointFailure({ body: { type: 'SOMETHING_ELSE' } }), null);
  assert.equal(wd.parseCheckpointFailure({ payload: { type: 'NOT_CHECKPOINT' } }), null);
  assert.equal(wd.parseCheckpointFailure('string error'), null);
});

test('checkpointRows returns all three checkpoints in order', () => {
  const workflow = {
    visitId: 'v1',
    workflowStage: 'IN_YARD',
    checkpoints: [
      { stage: 'GATE_IN', status: 'PASSED', passedAt: '2026-12-09T08:00:00.000Z' },
      { stage: 'GATE_PASS', status: 'BLOCKED', passedAt: null },
    ],
    openTroubleCases: [],
  };
  const rows = wd.checkpointRows(workflow);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].stage, 'GATE_IN');
  assert.equal(rows[0].status, 'PASSED');
  assert.equal(rows[0].variant, 'success');
  assert.equal(rows[1].stage, 'GATE_PASS');
  assert.equal(rows[1].status, 'BLOCKED');
  assert.equal(rows[1].variant, 'danger');
  assert.equal(rows[2].stage, 'GATE_OUT');
  assert.equal(rows[2].status, 'PENDING');
  assert.equal(rows[2].variant, 'neutral');
});

test('openTroubleCaseCount counts only OPEN cases', () => {
  const workflow = {
    visitId: 'v1',
    workflowStage: 'IN_YARD',
    checkpoints: [],
    openTroubleCases: [
      { id: 'tc1', status: 'OPEN', failureCode: 'APPOINTMENT_MISSING' },
      { id: 'tc2', status: 'OVERRIDDEN', failureCode: 'OPERATIONAL_HOLD' },
      { id: 'tc3', status: 'OPEN', failureCode: 'DEBT_OVERDUE' },
    ],
  };
  assert.equal(wd.openTroubleCaseCount(workflow), 2);
});

test('unwrapWorkflowResponse accepts bare object and envelope with data key', () => {
  const bare = {
    visitId: 'v1',
    workflowStage: 'READY',
    checkpoints: [],
    openTroubleCases: [],
  };
  assert.equal(wd.unwrapWorkflowResponse(bare)?.visitId, 'v1');
  assert.equal(wd.unwrapWorkflowResponse({ data: bare })?.visitId, 'v1');
  assert.equal(wd.unwrapWorkflowResponse(null), null);
  assert.equal(wd.unwrapWorkflowResponse({ data: { notAVisit: true } }), null);
});
