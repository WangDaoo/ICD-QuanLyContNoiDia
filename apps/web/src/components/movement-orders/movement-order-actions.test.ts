import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MOVEMENT_ORDER_ACTION_LABELS,
  MOVEMENT_ORDER_ACTIVE_STATUSES,
  movementOrderActions,
} from './movement-order-actions';

// Mốc thời gian cố định để test không phụ thuộc vào Date.now()
const NOW = 1_750_000_000_000;
const EXPIRED_AT = new Date(NOW - 60_000).toISOString(); // 1 phút trước NOW → quá hạn
const FUTURE_AT = new Date(NOW + 48 * 60 * 60 * 1000).toISOString(); // +48 giờ → chưa quá hạn

const user = (...codes: string[]) => ({ permissionCodes: codes });
const all = user('*');

test('DRAFT với đủ quyền → authorize, cancel, view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'DRAFT', expiresAt: null }, all, NOW),
    ['authorize', 'cancel', 'view'],
  );
});

test('DRAFT chỉ có movement_order.read → chỉ view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'DRAFT', expiresAt: null }, user('movement_order.read'), NOW),
    ['view'],
  );
});

test('DRAFT chỉ có movement_order.authorize → authorize, view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'DRAFT', expiresAt: null }, user('movement_order.authorize', 'movement_order.read'), NOW),
    ['authorize', 'view'],
  );
});

test('AUTHORIZED chưa quá hạn + truck_visit.create → truck-visit, view', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'AUTHORIZED', expiresAt: FUTURE_AT }, all, NOW),
    ['truck-visit', 'view'],
  );
});

test('AUTHORIZED đã quá hạn → không có truck-visit', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'AUTHORIZED', expiresAt: EXPIRED_AT }, all, NOW),
    ['view'],
  );
});

test('AUTHORIZED không có hạn → truck-visit được hiện (deadline null không phải quá hạn)', () => {
  assert.deepEqual(
    movementOrderActions({ status: 'AUTHORIZED', expiresAt: null }, all, NOW),
    ['truck-visit', 'view'],
  );
});

test('EXPIRED và CANCELLED → chỉ view', () => {
  assert.deepEqual(movementOrderActions({ status: 'EXPIRED', expiresAt: null }, all, NOW), ['view']);
  assert.deepEqual(movementOrderActions({ status: 'CANCELLED', expiresAt: null }, all, NOW), ['view']);
});

test('không có quyền nào → danh sách rỗng', () => {
  assert.deepEqual(movementOrderActions({ status: 'DRAFT', expiresAt: null }, {}), []);
  assert.deepEqual(movementOrderActions({ status: 'AUTHORIZED', expiresAt: FUTURE_AT }, {}), []);
});

test('nhãn hành động đầy đủ bằng tiếng Việt', () => {
  assert.deepEqual(MOVEMENT_ORDER_ACTION_LABELS, {
    authorize: 'Duyệt',
    cancel: 'Huỷ',
    'truck-visit': 'Tạo chuyến xe',
    view: 'Xem',
  });
});

test('MOVEMENT_ORDER_ACTIVE_STATUSES chứa DRAFT và AUTHORIZED', () => {
  assert.deepEqual([...MOVEMENT_ORDER_ACTIVE_STATUSES], ['DRAFT', 'AUTHORIZED']);
});
