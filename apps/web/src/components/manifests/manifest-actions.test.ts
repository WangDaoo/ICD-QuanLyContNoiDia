import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MANIFEST_ACTION_LABELS,
  MANIFEST_ACTIVE_STATUSES,
  manifestActions,
} from './manifest-actions';

const user = (...codes: string[]) => ({ permissionCodes: codes });
const all = user('*');

test('DRAFT với đủ quyền → submit, cancel, view', () => {
  assert.deepEqual(
    manifestActions({ status: 'DRAFT' }, all),
    ['submit', 'cancel', 'view'],
  );
});

test('DRAFT chỉ có manifest.read → chỉ view', () => {
  assert.deepEqual(
    manifestActions({ status: 'DRAFT' }, user('manifest.read')),
    ['view'],
  );
});

test('DRAFT chỉ có manifest.submit → submit, view', () => {
  assert.deepEqual(
    manifestActions({ status: 'DRAFT' }, user('manifest.submit', 'manifest.read')),
    ['submit', 'view'],
  );
});

test('SUBMITTED với đủ quyền → cancel, view', () => {
  assert.deepEqual(
    manifestActions({ status: 'SUBMITTED' }, all),
    ['cancel', 'view'],
  );
});

test('SUBMITTED chỉ có manifest.read → chỉ view', () => {
  assert.deepEqual(
    manifestActions({ status: 'SUBMITTED' }, user('manifest.read')),
    ['view'],
  );
});

test('CANCELLED → chỉ view khi có manifest.read', () => {
  assert.deepEqual(
    manifestActions({ status: 'CANCELLED' }, all),
    ['view'],
  );
});

test('không có quyền nào → danh sách rỗng', () => {
  assert.deepEqual(manifestActions({ status: 'DRAFT' }, {}), []);
  assert.deepEqual(manifestActions({ status: 'SUBMITTED' }, {}), []);
});

test('nhãn hành động đầy đủ bằng tiếng Việt', () => {
  assert.deepEqual(MANIFEST_ACTION_LABELS, {
    submit: 'Nộp',
    cancel: 'Huỷ',
    view: 'Xem',
  });
});

test('MANIFEST_ACTIVE_STATUSES chứa DRAFT và SUBMITTED', () => {
  assert.deepEqual([...MANIFEST_ACTIVE_STATUSES], ['DRAFT', 'SUBMITTED']);
});
