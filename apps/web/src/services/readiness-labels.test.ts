import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gateOutBlockedMessage, readinessLabel } from './readiness-labels';

test('gate pass checkpoint blockers are shown in Vietnamese', () => {
  assert.equal(readinessLabel('RELEASE_ORDER_MISSING'), 'Chưa có lệnh xuất hàng hợp lệ.');
  assert.equal(readinessLabel('OUTBOUND_APPOINTMENT_MISSING'), 'Chưa có lịch hẹn xe ra còn hiệu lực.');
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

test('a scan that cannot leave yet lists its reasons in Vietnamese, not as codes', () => {
  assert.equal(
    gateOutBlockedMessage(['OUTBOUND_APPOINTMENT_MISSING', 'BILLING_INCOMPLETE'], 'ACTIVE'),
    'Chưa đủ điều kiện xuất cổng: Chưa có lịch hẹn xe ra còn hiệu lực. Thanh toán chưa hoàn tất.',
  );
});

test('a used or expired pass is the reason itself, whatever the container still lacks', () => {
  assert.equal(
    gateOutBlockedMessage(['CONTAINER_NOT_IN_YARD'], 'USED'),
    'Chưa đủ điều kiện xuất cổng: Phiếu đã được sử dụng để ra cổng.',
  );
  assert.match(gateOutBlockedMessage([], 'EXPIRED'), /Phiếu đã hết hạn\./);
});

test('an active pass refused without a listed reason never reads as good to go', () => {
  assert.equal(
    gateOutBlockedMessage([], 'ACTIVE'),
    'Chưa đủ điều kiện xuất cổng: Container không ở trạng thái chờ ra cổng.',
  );
});
