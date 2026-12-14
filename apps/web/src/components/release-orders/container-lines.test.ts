// apps/web/src/components/release-orders/container-lines.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseContainerLines } from './container-lines';

test('valid container numbers are returned', () => {
  const result = parseContainerLines('MSCU1234566\nTCKU1234560');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.numbers, ['MSCU1234566', 'TCKU1234560']);
});

test('whitespace is stripped and input is uppercased', () => {
  const result = parseContainerLines('  mscu 1234 566  ');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.numbers, ['MSCU1234566']);
});

test('empty lines are skipped but line numbers count them', () => {
  const result = parseContainerLines('\nMSCU1234566');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.numbers, ['MSCU1234566']);
});

test('invalid check digit produces error with original line number', () => {
  const result = parseContainerLines('MSCU1234567');
  assert.equal(result.numbers.length, 0);
  assert.equal(result.errors.length, 1);
  assert.ok(
    result.errors[0].startsWith('Dòng 1:'),
    `error should start with "Dòng 1:", got: ${result.errors[0]}`,
  );
  assert.ok(
    result.errors[0].includes('mong đợi 6, thực tế là 7'),
    `error should include check-digit message, got: ${result.errors[0]}`,
  );
});

test('duplicate on line 3 (skipping empty line 2) produces error', () => {
  const result = parseContainerLines('MSCU1234566\n\nMSCU1234566');
  assert.deepEqual(result.numbers, ['MSCU1234566']);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /^Dòng 3: MSCU1234566 bị trùng\./);
});

test('wrong format error is included', () => {
  const result = parseContainerLines('ABC');
  assert.equal(result.numbers.length, 0);
  assert.ok(result.errors[0].startsWith('Dòng 1:'), 'line number prefix');
  assert.ok(result.errors[0].includes('11 ký tự'), 'format message');
});
