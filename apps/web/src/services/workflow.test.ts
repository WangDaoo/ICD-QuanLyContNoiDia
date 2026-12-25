import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '@icd/api-client';
import {
  CHECKPOINT_STAGE_LABELS,
  WORKFLOW_STAGES,
  apiErrorCode,
  apiErrorStatus,
  checkpointLabel,
  groupWorkQueue,
  isValidOverrideReason,
  isWorkflowStage,
  parseCheckpointFailure,
  toWorkflowStage,
  workflowErrorMessage,
  workflowStageLabel,
} from './workflow';

const blockedPayload = {
  error: {
    code: 'CHECKPOINT_FAILED',
    message: 'Container bị chặn tại chốt vào cổng',
    details: {
      stage: 'GATE_IN',
      failures: [
        { code: 'APPOINTMENT_MISSING', message: 'Không tìm thấy lịch hẹn', overridable: true, troubleCaseId: 'case-1' },
        { code: 'OPERATIONAL_HOLD', message: '', overridable: false, troubleCaseId: null },
      ],
    },
  },
  requestId: 'req-1',
};

test('workflow stage helpers', () => {
  assert.equal(WORKFLOW_STAGES.length, 7);
  assert.equal(isWorkflowStage('DAMAGED'), true);
  assert.equal(isWorkflowStage('CANCELLED'), false);
  assert.equal(toWorkflowStage('READY'), 'READY');
  assert.equal(toWorkflowStage(undefined), null);
  assert.equal(workflowStageLabel('UNDER_REPAIR'), 'Đang sửa');
  assert.equal(workflowStageLabel('PENDING'), null);
  assert.equal(checkpointLabel('REPAIR_PENDING'), 'Container hỏng chưa sửa xong');
  // An appointment past its slot also fails this check, so the label must not claim none was booked.
  assert.equal(checkpointLabel('OUTBOUND_APPOINTMENT_MISSING'), 'Chưa có lịch hẹn xe ra còn hiệu lực');
  assert.equal(checkpointLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});

test('parseCheckpointFailure reads web ApiError payload', () => {
  const failure = parseCheckpointFailure(new ApiError('Container bị chặn tại chốt vào cổng', 409, blockedPayload));
  assert.ok(failure);
  assert.equal(failure.stage, 'GATE_IN');
  assert.equal(failure.message, 'Container bị chặn tại chốt vào cổng');
  assert.deepEqual(failure.failures, [
    { code: 'APPOINTMENT_MISSING', message: 'Không tìm thấy lịch hẹn', overridable: true, troubleCaseId: 'case-1' },
    { code: 'OPERATIONAL_HOLD', message: 'Container đang bị giữ (hold)', overridable: false, troubleCaseId: null },
  ]);
});

test('parseCheckpointFailure reads mobile-style body and bare envelope', () => {
  const mobile = parseCheckpointFailure({ status: 409, body: blockedPayload });
  assert.equal(mobile?.failures.length, 2);
  assert.equal(mobile?.failures[0]?.troubleCaseId, 'case-1');
  const bare = parseCheckpointFailure(blockedPayload.error);
  assert.equal(bare?.stage, 'GATE_IN');
});

test('parseCheckpointFailure rejects other errors', () => {
  assert.equal(parseCheckpointFailure(new Error('network')), null);
  assert.equal(parseCheckpointFailure(new ApiError('Conflict', 409, { error: { code: 'TROUBLE_CASE_OPEN' } })), null);
  assert.equal(
    parseCheckpointFailure({ body: { error: { code: 'CHECKPOINT_FAILED', details: { stage: 'YARD', failures: [{ code: 'X' }] } } } }),
    null,
  );
  assert.equal(
    parseCheckpointFailure({ body: { error: { code: 'CHECKPOINT_FAILED', details: { stage: 'GATE_OUT', failures: [] } } } }),
    null,
  );
  assert.equal(parseCheckpointFailure(null), null);
});

test('parseCheckpointFailure falls back to labels', () => {
  const failure = parseCheckpointFailure({
    code: 'CHECKPOINT_FAILED',
    details: { stage: 'GATE_PASS', failures: [{ code: 'RELEASE_ORDER_MISSING', overridable: true }] },
  });
  assert.equal(failure?.message, `Bị chặn tại chốt ${CHECKPOINT_STAGE_LABELS.GATE_PASS}`);
  assert.equal(failure?.failures[0]?.troubleCaseId, null);
  assert.equal(failure?.failures[0]?.message, 'Chưa có lệnh xuất hàng hợp lệ');
});

test('workflowErrorMessage maps workflow codes and 403', () => {
  const closed = new ApiError('x', 409, { error: { code: 'TROUBLE_CASE_CLOSED' } });
  assert.equal(apiErrorCode(closed), 'TROUBLE_CASE_CLOSED');
  assert.equal(apiErrorStatus(new ApiError('x', 403)), 403);
  assert.match(workflowErrorMessage(closed, 'fb'), /đã được xử lý/);
  assert.match(workflowErrorMessage(new ApiError('x', 422, { error: { code: 'CHECKPOINT_NOT_OVERRIDABLE' } }), 'fb'), /nguyên nhân gốc/);
  assert.match(workflowErrorMessage(new ApiError('x', 409, { error: { code: 'TROUBLE_CASE_OPEN' } }), 'fb'), /đang mở/);
  assert.match(workflowErrorMessage(new ApiError('x', 404, { error: { code: 'TROUBLE_CASE_NOT_FOUND' } }), 'fb'), /Không tìm thấy/);
  assert.equal(workflowErrorMessage(new ApiError('Forbidden', 403), 'fb'), 'Tài khoản chưa được cấp quyền cho thao tác này.');
  assert.equal(workflowErrorMessage(new ApiError('Forbidden', 403), 'fb', 'Chỉ quản lý được duyệt vượt.'), 'Chỉ quản lý được duyệt vượt.');
  assert.equal(workflowErrorMessage(new Error('Mất kết nối'), 'fb'), 'Mất kết nối');
  assert.equal(workflowErrorMessage('boom', 'fb'), 'fb');
});

test('override reason needs 10 to 1000 characters after trimming', () => {
  assert.equal(isValidOverrideReason('   ngắn   '), false);
  assert.equal(isValidOverrideReason('Xe đến sớm, đã xác nhận với hãng tàu'), true);
  assert.equal(isValidOverrideReason('x'.repeat(1001)), false);
});

test('groupWorkQueue splits trouble-case tasks and keeps order', () => {
  const { troubleTasks, otherTasks } = groupWorkQueue([
    { id: 'a', taskType: 'GATE_IN' },
    { id: 'b', taskType: 'TROUBLE_CASE' },
    { id: 'c', taskType: 'BILLING' },
  ]);
  assert.deepEqual(troubleTasks.map((task) => task.id), ['b']);
  assert.deepEqual(otherTasks.map((task) => task.id), ['a', 'c']);
});
