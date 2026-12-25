// apps/web/src/components/gate-pass/gate-pass-write-outcome.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GATE_PASS_UNKNOWN_OUTCOME,
  REFRESH_FAILED_SUFFIX,
  exitOutcome,
  filtersAfterExit,
  writeNotice,
} from './gate-pass-write-outcome';

const OK = 'Đã xong.';

// ─── writeNotice ──────────────────────────────────────────────────────────────

test('writeNotice — unknown outcome returns info notice', () => {
  const r = writeNotice({ success: false, message: 'err', outcome: 'unknown' }, OK);
  assert.equal(r.tone, 'info');
  assert.equal(r.message, GATE_PASS_UNKNOWN_OUTCOME);
});

test('writeNotice — success returns green notice with okMessage', () => {
  const r = writeNotice({ success: true, message: 'server ok', refreshStatus: 'refreshed' }, OK);
  assert.equal(r.tone, 'success');
  assert.equal(r.message, OK);
});

test('writeNotice — success with refreshStatus failed appends warning', () => {
  const r = writeNotice({ success: true, message: 'server ok', refreshStatus: 'failed' }, OK);
  assert.equal(r.tone, 'success');
  assert.ok(r.message.startsWith(OK), 'starts with okMessage');
  assert.ok(r.message.includes(REFRESH_FAILED_SUFFIX.trim()), 'appends refresh warning');
});

test('writeNotice — failure returns error notice with result message', () => {
  const r = writeNotice({ success: false, message: 'Server lỗi' }, OK);
  assert.equal(r.tone, 'error');
  assert.equal(r.message, 'Server lỗi');
});

// ─── exitOutcome ──────────────────────────────────────────────────────────────

test('exitOutcome — unknown outcome returns info notice without clearing scan', () => {
  const o = exitOutcome({ success: false, message: 'err', outcome: 'unknown' });
  assert.equal(o.notice?.tone, 'info');
  assert.equal(o.notice?.message, GATE_PASS_UNKNOWN_OUTCOME);
  assert.equal(o.blocked, null);
  assert.equal(o.clearScan, false);
});

test('exitOutcome — success with containerNumber clears scan and names container', () => {
  const o = exitOutcome({ success: true, message: 'ok', containerNumber: 'ABC123' });
  assert.equal(o.notice?.tone, 'success');
  assert.ok(o.notice?.message.includes('ABC123'));
  assert.equal(o.blocked, null);
  assert.equal(o.clearScan, true);
});

test('exitOutcome — success without containerNumber still clears scan', () => {
  const o = exitOutcome({ success: true, message: 'Đã ra cổng.' });
  assert.equal(o.notice?.tone, 'success');
  assert.equal(o.notice?.message, 'Đã ra cổng.');
  assert.equal(o.clearScan, true);
});

test('exitOutcome — success whose refresh failed appends the refresh warning', () => {
  const o = exitOutcome({ success: true, message: 'ok', containerNumber: 'ABC123', refreshStatus: 'failed' });
  assert.equal(o.notice?.tone, 'success');
  assert.equal(o.notice?.message, `Container ABC123 đã ra cổng.${REFRESH_FAILED_SUFFIX}`);
  assert.equal(o.clearScan, true);
});

test('exitOutcome — checkpoint failure returns null notice and sets blocked', () => {
  const checkpointError = {
    code: 'CHECKPOINT_FAILED',
    message: 'Bị chặn tại chốt',
    details: {
      stage: 'GATE_OUT',
      failures: [{ code: 'UNPAID', message: 'Chưa thanh toán', overridable: false }],
    },
  };
  const o = exitOutcome({ success: false, message: 'blocked', error: checkpointError });
  assert.equal(o.notice, null);
  assert.notEqual(o.blocked, null);
  assert.equal(o.clearScan, false);
});

test('exitOutcome — regular failure returns error notice', () => {
  const o = exitOutcome({ success: false, message: 'QR hết hạn', error: { status: 400 } });
  assert.equal(o.notice?.tone, 'error');
  assert.equal(o.notice?.message, 'QR hết hạn');
  assert.equal(o.blocked, null);
  assert.equal(o.clearScan, false);
});

// ─── filtersAfterExit ─────────────────────────────────────────────────────────

test('filtersAfterExit — the code filter set by the scan goes away with the pass', () => {
  assert.deepEqual(filtersAfterExit({ code: 'GP-1' }, 'GP-1'), {});
});

test('filtersAfterExit — filters the operator typed since the scan stay', () => {
  assert.deepEqual(filtersAfterExit({ code: 'GP-1', vehiclePlate: '51C' }, 'GP-1'), { vehiclePlate: '51C' });
  assert.deepEqual(filtersAfterExit({ code: 'GP-2' }, 'GP-1'), { code: 'GP-2' });
});
