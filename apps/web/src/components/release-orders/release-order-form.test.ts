// apps/web/src/components/release-orders/release-order-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateReleaseOrderForm, RELEASE_ORDER_REFERENCE_MAX, RELEASE_ORDER_NOTES_MAX } from './release-order-form';

// now = 2026-12-14T10:00:00+07:00 → UTC 2026-12-14T03:00:00.000Z
const NOW = new Date('2026-12-14T10:00:00+07:00').getTime();

const VALID_VALUES = {
  consigneeId: 'c-1',
  referenceNumber: 'REF-001',
  validUntil: '2026-12-14T10:01', // 1 minute after NOW in VN time
  notes: '',
  containers: 'MSCU1234566\nTCKU1234560',
};

test('valid form returns payload and no errors', () => {
  const { errors, payload } = validateReleaseOrderForm(VALID_VALUES, NOW);
  assert.deepEqual(errors, {});
  assert.ok(payload !== null, 'payload not null');
  assert.equal(payload!.consigneeId, 'c-1');
  assert.equal(payload!.referenceNumber, 'REF-001');
  assert.ok(payload!.validUntil?.endsWith('Z'), 'validUntil is ISO');
  assert.deepEqual(payload!.items, [
    { containerNumber: 'MSCU1234566' },
    { containerNumber: 'TCKU1234560' },
  ]);
});

test('missing consigneeId produces error', () => {
  const { errors, payload } = validateReleaseOrderForm({ ...VALID_VALUES, consigneeId: '' }, NOW);
  assert.ok('consigneeId' in errors, 'consigneeId error');
  assert.equal(errors.consigneeId, 'Vui lòng chọn chủ hàng.');
  assert.equal(payload, null);
});

test('referenceNumber over limit produces error', () => {
  const longRef = 'A'.repeat(RELEASE_ORDER_REFERENCE_MAX + 1);
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, referenceNumber: longRef }, NOW);
  assert.ok('referenceNumber' in errors);
  assert.equal(errors.referenceNumber, 'Số tham chiếu tối đa 50 ký tự.');
});

test('validUntil in the past produces error', () => {
  const { errors } = validateReleaseOrderForm(
    { ...VALID_VALUES, validUntil: '2026-12-14T09:59' },
    NOW,
  );
  assert.ok('validUntil' in errors);
  assert.equal(errors.validUntil, 'Thời điểm phải sau hiện tại.');
});

test('invalid validUntil format produces error', () => {
  const { errors } = validateReleaseOrderForm(
    { ...VALID_VALUES, validUntil: 'not-a-date' },
    NOW,
  );
  assert.ok('validUntil' in errors);
  assert.equal(errors.validUntil, 'Thời điểm không hợp lệ.');
});

test('notes over limit produces error', () => {
  const longNotes = 'A'.repeat(RELEASE_ORDER_NOTES_MAX + 1);
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, notes: longNotes }, NOW);
  assert.ok('notes' in errors);
  assert.equal(errors.notes, 'Ghi chú tối đa 2.000 ký tự.');
});

test('empty containers produces required error', () => {
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, containers: '   ' }, NOW);
  assert.ok('containers' in errors);
  assert.equal(errors.containers, 'Nhập ít nhất 1 số container.');
});

test('invalid container line produces parseContainerLines error', () => {
  const { errors } = validateReleaseOrderForm({ ...VALID_VALUES, containers: 'MSCU1234567' }, NOW);
  assert.ok('containers' in errors);
  assert.ok(errors.containers!.includes('Dòng 1:'), 'line error');
});

test('empty referenceNumber is omitted from payload', () => {
  const { payload } = validateReleaseOrderForm({ ...VALID_VALUES, referenceNumber: '' }, NOW);
  assert.ok(payload !== null);
  assert.equal(payload!.referenceNumber, undefined);
});

test('empty validUntil is omitted from payload', () => {
  const { payload } = validateReleaseOrderForm({ ...VALID_VALUES, validUntil: '' }, NOW);
  assert.ok(payload !== null);
  assert.equal(payload!.validUntil, undefined);
});
