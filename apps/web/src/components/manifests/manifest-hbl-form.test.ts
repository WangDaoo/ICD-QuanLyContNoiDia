// apps/web/src/components/manifests/manifest-hbl-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateHblForm } from './manifest-hbl-form';

const valid = {
  hblNumber: 'HBL-001',
  consigneeId: 'con-1',
  clearingAgentId: 'ca-1',
  cargoDescription: 'Hàng điện tử',
  grossWeightKg: 1000,
  packageCount: 10,
};

test('hợp lệ khi đủ trường', () => {
  assert.equal(validateHblForm(valid), null);
});

test('lỗi khi hblNumber rỗng', () => {
  const err = validateHblForm({ ...valid, hblNumber: '' });
  assert.ok(err?.hblNumber, `expected hblNumber error, got ${JSON.stringify(err)}`);
});

test('lỗi khi hblNumber quá ngắn (< 2 ký tự)', () => {
  const err = validateHblForm({ ...valid, hblNumber: 'A' });
  assert.ok(err?.hblNumber);
});

test('lỗi khi consigneeId rỗng', () => {
  const err = validateHblForm({ ...valid, consigneeId: '' });
  assert.ok(err?.consigneeId);
});

test('lỗi khi clearingAgentId rỗng', () => {
  const err = validateHblForm({ ...valid, clearingAgentId: '' });
  assert.ok(err?.clearingAgentId);
});

test('lỗi khi cargoDescription rỗng', () => {
  const err = validateHblForm({ ...valid, cargoDescription: '' });
  assert.ok(err?.cargoDescription);
});

test('lỗi khi grossWeightKg = 0', () => {
  const err = validateHblForm({ ...valid, grossWeightKg: 0 });
  assert.ok(err?.grossWeightKg);
});

test('lỗi khi grossWeightKg âm', () => {
  const err = validateHblForm({ ...valid, grossWeightKg: -1 });
  assert.ok(err?.grossWeightKg);
});

test('lỗi khi packageCount = 0', () => {
  const err = validateHblForm({ ...valid, packageCount: 0 });
  assert.ok(err?.packageCount);
});

test('lỗi khi packageCount không phải số nguyên', () => {
  const err = validateHblForm({ ...valid, packageCount: 1.5 });
  assert.ok(err?.packageCount);
});
