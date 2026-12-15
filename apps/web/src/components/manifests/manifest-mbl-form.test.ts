// apps/web/src/components/manifests/manifest-mbl-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateMblForm } from './manifest-mbl-form';

test('hợp lệ khi đủ trường', () => {
  assert.equal(validateMblForm('MBL-001', 'sl-1'), null);
});

test('hợp lệ khi shippingLineName rỗng (shippingLineId tuỳ chọn)', () => {
  assert.equal(validateMblForm('MBL-001', ''), null);
});

test('lỗi khi mblNumber rỗng', () => {
  const err = validateMblForm('', 'sl-1');
  assert.ok(err?.mblNumber, `expected mblNumber error, got ${JSON.stringify(err)}`);
});

test('lỗi khi mblNumber quá ngắn (< 2 ký tự)', () => {
  const err = validateMblForm('A', 'sl-1');
  assert.ok(err?.mblNumber, `expected mblNumber error, got ${JSON.stringify(err)}`);
});

test('lỗi khi mblNumber quá dài (> 100 ký tự)', () => {
  const err = validateMblForm('A'.repeat(101), 'sl-1');
  assert.ok(err?.mblNumber, `expected mblNumber error, got ${JSON.stringify(err)}`);
});
