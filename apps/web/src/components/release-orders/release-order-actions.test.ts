// apps/web/src/components/release-orders/release-order-actions.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RELEASE_ORDER_ACTION_LABELS,
  RELEASE_ORDER_ACTIVE_STATUSES,
  releaseOrderActions,
} from './release-order-actions';

const user = (...permissionCodes: string[]) => ({ permissionCodes });

test('PENDING: authorize + cancel cần release_order.authorize; view cần release_order.read', () => {
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, user('*')), ['authorize', 'cancel', 'view']);
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, user('release_order.authorize')), ['authorize', 'cancel']);
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, user('release_order.read')), ['view']);
  assert.deepEqual(releaseOrderActions({ status: 'PENDING' }, {}), []);
});

test('AUTHORIZED: chỉ cancel và view; authorize không còn hiện', () => {
  assert.deepEqual(releaseOrderActions({ status: 'AUTHORIZED' }, user('*')), ['cancel', 'view']);
  assert.deepEqual(releaseOrderActions({ status: 'AUTHORIZED' }, user('release_order.authorize')), ['cancel']);
  assert.deepEqual(releaseOrderActions({ status: 'AUTHORIZED' }, user('release_order.read')), ['view']);
});

test('FULFILLED và CANCELLED: chỉ view', () => {
  assert.deepEqual(releaseOrderActions({ status: 'FULFILLED' }, user('*')), ['view']);
  assert.deepEqual(releaseOrderActions({ status: 'CANCELLED' }, user('*')), ['view']);
  assert.deepEqual(releaseOrderActions({ status: 'FULFILLED' }, {}), []);
});

test('mọi action đều có nhãn tiếng Việt', () => {
  assert.deepEqual(RELEASE_ORDER_ACTION_LABELS, {
    authorize: 'Duyệt',
    cancel: 'Huỷ',
    view: 'Xem',
  });
});

test('RELEASE_ORDER_ACTIVE_STATUSES chứa đúng PENDING và AUTHORIZED', () => {
  assert.deepEqual([...RELEASE_ORDER_ACTIVE_STATUSES], ['PENDING', 'AUTHORIZED']);
});
