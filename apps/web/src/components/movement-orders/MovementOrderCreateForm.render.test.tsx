// apps/web/src/components/movement-orders/MovementOrderCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import type { ContainerVisit } from '../../types';
import type { MovementOrder } from '../../types';
import { eligibleMovementOrderVisits, MovementOrderCreateForm, MOVEMENT_ORDER_CREATE_EMPTY } from './MovementOrderCreateForm';

// --- Hàm thuần ---

const pendingVisit = (id: string, containerNumber: string, manifestNo = '', hblNumber = ''): ContainerVisit =>
  ({
    id,
    state: 'PENDING',
    containerNumber,
    manifestNo,
    hblNumber,
    consigneeName: 'Chủ hàng X',
  }) as ContainerVisit;

const draftOrder = (containerVisitId: string): MovementOrder =>
  ({ id: 'o-1', containerVisitId, status: 'DRAFT' }) as MovementOrder;

const cancelledOrder = (containerVisitId: string): MovementOrder =>
  ({ id: 'o-2', containerVisitId, status: 'CANCELLED' }) as MovementOrder;

test('eligibleMovementOrderVisits giữ visit PENDING không có lệnh', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const result = eligibleMovementOrderVisits(visits, [], '');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, 'v1');
});

test('eligibleMovementOrderVisits loại visit có lệnh DRAFT', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const orders = [draftOrder('v1')];
  const result = eligibleMovementOrderVisits(visits, orders, '');
  assert.strictEqual(result.length, 0);
});

test('eligibleMovementOrderVisits loại visit có lệnh AUTHORIZED', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const orders = [{ ...draftOrder('v1'), status: 'AUTHORIZED' as const }];
  const result = eligibleMovementOrderVisits(visits, orders, '');
  assert.strictEqual(result.length, 0);
});

test('eligibleMovementOrderVisits giữ visit có lệnh CANCELLED', () => {
  const visits = [pendingVisit('v1', 'MSCU0000001')];
  const orders = [cancelledOrder('v1')];
  const result = eligibleMovementOrderVisits(visits, orders, '');
  assert.strictEqual(result.length, 1);
});

test('eligibleMovementOrderVisits loại visit state khác PENDING', () => {
  const visits = [{ ...pendingVisit('v1', 'MSCU0000001'), state: 'IN_YARD' as const }];
  const result = eligibleMovementOrderVisits(visits, [], '');
  assert.strictEqual(result.length, 0);
});

test('eligibleMovementOrderVisits tìm theo HBL không phân biệt hoa thường', () => {
  const visits = [
    pendingVisit('v1', 'MSCU0000001', 'MF001', 'hbl-abc'),
    pendingVisit('v2', 'MSCU0000002', 'MF002', 'HBL-XYZ'),
  ];
  const result = eligibleMovementOrderVisits(visits, [], 'HBL-abc');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, 'v1');
});

test('eligibleMovementOrderVisits tìm theo containerNumber không phân biệt hoa thường', () => {
  const visits = [
    pendingVisit('v1', 'MSCU0000001'),
    pendingVisit('v2', 'TEMU1234567'),
  ];
  const result = eligibleMovementOrderVisits(visits, [], 'mscu');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, 'v1');
});

// --- Render ---

const makeContext = (
  containerVisits: ContainerVisit[],
  movementOrders: MovementOrder[] = [],
): AppContextType =>
  ({
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes: ['movement_order.create'] },
    containerVisits,
    movementOrders,
    createMovementOrder: async () => ({ success: true, message: 'OK' }),
    consignees: [],
  }) as unknown as AppContextType;

test('form hiển thị danh sách ứng viên', () => {
  const visits: ContainerVisit[] = [
    pendingVisit('v1', 'MSCU1234567', 'MF001', 'HBL001'),
    pendingVisit('v2', 'TEMU7654321', 'MF002', 'HBL002'),
  ];
  const html = renderToStaticMarkup(
    <AppContext.Provider value={makeContext(visits)}>
      <MovementOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
  assert.ok(html.includes('MSCU1234567'), 'visit 1');
  assert.ok(html.includes('TEMU7654321'), 'visit 2');
  assert.ok(html.includes('Tìm container, manifest, HBL'), 'label tìm kiếm');
  assert.ok(!html.includes(MOVEMENT_ORDER_CREATE_EMPTY), 'không có thông báo rỗng');
});

test('form hiển thị thông báo rỗng khi không có ứng viên', () => {
  const html = renderToStaticMarkup(
    <AppContext.Provider value={makeContext([])}>
      <MovementOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
  assert.ok(html.includes(MOVEMENT_ORDER_CREATE_EMPTY), 'thông báo rỗng');
});
