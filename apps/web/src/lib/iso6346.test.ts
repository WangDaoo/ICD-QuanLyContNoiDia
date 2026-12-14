// apps/web/src/lib/iso6346.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateISO6346 } from './iso6346';

test('validateISO6346: số hợp lệ trả isValid=true', () => {
  // MSCU1234566: sum=5528, 5528%11=6 → check digit 6
  const r1 = validateISO6346('MSCU1234566');
  assert.equal(r1.isValid, true);
  assert.equal(r1.message, 'Chuẩn ISO 6346 hợp lệ');

  // CSQU3054383: sum=6185, 6185%11=3 → check digit 3
  const r2 = validateISO6346('CSQU3054383');
  assert.equal(r2.isValid, true);
  assert.equal(r2.message, 'Chuẩn ISO 6346 hợp lệ');

  // Chữ thường được chấp nhận (hàm trim+toUpperCase)
  const r3 = validateISO6346('mscu1234566');
  assert.equal(r3.isValid, true);
});

test('validateISO6346: sai check digit trả thông báo chính xác', () => {
  // MSCU1234560: check digit thực tế 0, mong đợi 6
  const r = validateISO6346('MSCU1234560');
  assert.equal(r.isValid, false);
  assert.equal(r.message, 'Sai số kiểm tra check-digit: mong đợi 6, thực tế là 0');
});

test('validateISO6346: sai định dạng', () => {
  // Chữ cái ở vị trí số
  const r1 = validateISO6346('MSCU1234XX6');
  assert.equal(r1.isValid, false);
  assert.equal(r1.message, 'Định dạng không đúng (4 chữ cái + 6 số + 1 số kiểm tra)');

  // Số đầu không đủ 4 chữ cái
  const r2 = validateISO6346('12CU1234566');
  assert.equal(r2.isValid, false);
  assert.equal(r2.message, 'Định dạng không đúng (4 chữ cái + 6 số + 1 số kiểm tra)');
});

test('validateISO6346: sai độ dài', () => {
  const r1 = validateISO6346('MSCU123');
  assert.equal(r1.isValid, false);
  assert.equal(r1.message, 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 số)');

  const r2 = validateISO6346('MSCU123456789');
  assert.equal(r2.isValid, false);
  assert.equal(r2.message, 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 số)');
});
