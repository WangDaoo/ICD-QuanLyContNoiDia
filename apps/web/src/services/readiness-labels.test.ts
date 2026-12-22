import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readinessLabel } from './readiness-labels';

test('gate pass checkpoint blockers are shown in Vietnamese', () => {
  assert.equal(readinessLabel('RELEASE_ORDER_MISSING'), 'Chưa có lệnh xuất hàng hợp lệ.');
  assert.equal(readinessLabel('OUTBOUND_APPOINTMENT_MISSING'), 'Chưa có lịch hẹn xe ra.');
  assert.equal(readinessLabel('REPAIR_PENDING'), 'Container hỏng chưa sửa xong.');
});

test('every blocker code the API can return has a Vietnamese label', () => {
  const source = readFileSync(
    new URL('../../../api/src/modules/gate-pass/constants/gate-pass-blocker-codes.constants.ts', import.meta.url),
    'utf8',
  );
  const codes = [...source.matchAll(/^\s+([A-Z_]+): '\1',$/gm)].map((match) => match[1]);
  assert.ok(codes.length >= 12, `expected the API blocker list, got ${codes.length} codes`);
  const unlabelled = codes.filter((code) => readinessLabel(code) === code);
  assert.deepEqual(unlabelled, []);
});

test('unknown blocker codes are shown as-is', () => {
  assert.equal(readinessLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});
