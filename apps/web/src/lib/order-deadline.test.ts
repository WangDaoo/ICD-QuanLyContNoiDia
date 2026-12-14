// apps/web/src/lib/order-deadline.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOverdue, futureDateTimeError } from './order-deadline';
import { vietnamDateTimeInput } from './time';

// Mốc cố định: 2026-12-13T05:00:00.000Z = 12:00 giờ Việt Nam
// vietnamDateTimeInput(now) === '2026-12-13T12:00'
const now = new Date('2026-12-13T05:00:00.000Z').getTime();

const ACTIVE = ['DRAFT', 'AUTHORIZED'] as const;

test('isOverdue: trả true khi deadline đã qua và status trong activeStatuses', () => {
  const past = new Date(now - 60_000).toISOString();   // 1 phút trước (ISO)
  const future = new Date(now + 60_000).toISOString(); // 1 phút sau  (ISO)

  assert.equal(isOverdue('DRAFT', past, ACTIVE, now), true);
  assert.equal(isOverdue('AUTHORIZED', past, ACTIVE, now), true);
  assert.equal(isOverdue('CANCELLED', past, ACTIVE, now), false); // không trong activeStatuses
  assert.equal(isOverdue('EXPIRED', past, ACTIVE, now), false);   // không trong activeStatuses
  assert.equal(isOverdue('DRAFT', future, ACTIVE, now), false);   // chưa quá hạn
  assert.equal(isOverdue('DRAFT', null, ACTIVE, now), false);     // không có hạn
  assert.equal(isOverdue('DRAFT', undefined, ACTIVE, now), false);
  assert.equal(isOverdue('DRAFT', 'không-phải-ngày', ACTIVE, now), false);
});

test('futureDateTimeError: trả null khi VN datetime hợp lệ ở tương lai', () => {
  // 1 phút trong tương lai theo giờ Việt Nam
  assert.equal(futureDateTimeError(vietnamDateTimeInput(now + 60_000), now), null);
});

test('futureDateTimeError: trả lỗi khi VN datetime là hiện tại hoặc quá khứ', () => {
  // Đúng "bây giờ" (cắt ngắn tới phút) → Date.parse(iso) === now → ≤ now → lỗi
  assert.equal(
    futureDateTimeError(vietnamDateTimeInput(now), now),
    'Thời điểm phải sau hiện tại.',
  );
  // 1 phút trước
  assert.equal(
    futureDateTimeError(vietnamDateTimeInput(now - 60_000), now),
    'Thời điểm phải sau hiện tại.',
  );
});

test('futureDateTimeError: trả lỗi khi định dạng không hợp lệ', () => {
  assert.equal(futureDateTimeError('không-phải-ngày', now), 'Thời điểm không hợp lệ.');
  assert.equal(futureDateTimeError('2026-13-01T00:00', now), 'Thời điểm không hợp lệ.'); // tháng 13
  assert.equal(futureDateTimeError('', now), 'Thời điểm không hợp lệ.');
});
