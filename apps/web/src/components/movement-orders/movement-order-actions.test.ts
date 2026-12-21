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

test('AUTHORIZED quá hạn, container chưa vào cổng → cancel (thu hồi) để tạo lệnh mới', () => {
  assert.deepEqual(
    movementOrderActions(
      { status: 'AUTHORIZED', expiresAt: EXPIRED_AT, containerVisitState: 'AUTHORIZED' },
      all,
      NOW,
    ),
    ['cancel', 'view'],
  );
});

test('AUTHORIZED còn hạn, container chưa vào cổng → truck-visit, cancel, view', () => {
  assert.deepEqual(
    movementOrderActions(
      { status: 'AUTHORIZED', expiresAt: FUTURE_AT, containerVisitState: 'AUTHORIZED' },
      all,
      NOW,
    ),
    ['truck-visit', 'cancel', 'view'],
  );
});

for (const visitState of ['CANCELLED', 'PENDING']) {
  test(`AUTHORIZED, Container Visit ${visitState} (chưa vào cổng) → cancel để dọn lệnh treo`, () => {
    assert.deepEqual(
      movementOrderActions(
        { status: 'AUTHORIZED', expiresAt: EXPIRED_AT, containerVisitState: visitState },
        all,
        NOW,
      ),
      ['cancel', 'view'],
    );
  });
}

for (const visitState of ['GATE_PASS_ISSUED', 'EXITED']) {
  test(`AUTHORIZED, Container Visit ${visitState} (đã vào cổng) → không cho huỷ`, () => {
    assert.deepEqual(
      movementOrderActions(
        { status: 'AUTHORIZED', expiresAt: EXPIRED_AT, containerVisitState: visitState },
        all,
        NOW,
      ),
      ['view'],
    );
  });
}

test('AUTHORIZED nhưng container đã vào cổng → không cho huỷ', () => {
  assert.deepEqual(
    movementOrderActions(
      { status: 'AUTHORIZED', expiresAt: EXPIRED_AT, containerVisitState: 'IN_YARD' },
      all,
      NOW,
    ),
    ['view'],
  );
});

test('AUTHORIZED chưa vào cổng nhưng thiếu quyền movement_order.cancel → không có cancel', () => {
  assert.deepEqual(
    movementOrderActions(
      { status: 'AUTHORIZED', expiresAt: EXPIRED_AT, containerVisitState: 'AUTHORIZED' },
      user('movement_order.read'),
      NOW,
    ),
    ['view'],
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
