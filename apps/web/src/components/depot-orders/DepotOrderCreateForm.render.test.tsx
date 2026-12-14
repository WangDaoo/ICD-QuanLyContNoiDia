// apps/web/src/components/depot-orders/DepotOrderCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { validateDepotOrderForm, DepotOrderCreateForm } from './DepotOrderCreateForm';

// --- Hàm thuần validateDepotOrderForm ---

const now = new Date('2026-12-01T00:00:00.000Z').getTime();

test('validateDepotOrderForm: báo lỗi khi shippingLineId và orderType rỗng', () => {
  const errors = validateDepotOrderForm({ shippingLineId: '', orderType: '', quantity: '', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('shippingLineId' in errors, 'lỗi shippingLineId');
  assert.ok('orderType' in errors, 'lỗi orderType');
  assert.ok('quantity' in errors, 'lỗi quantity');
});

test('validateDepotOrderForm: báo lỗi quantity ngoài 1–10000', () => {
  const e0 = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '0', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in e0, 'quantity = 0 không hợp lệ');
  const e10001 = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '10001', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in e10001, 'quantity = 10001 không hợp lệ');
});

test('validateDepotOrderForm: báo lỗi quantity không phải số nguyên', () => {
  const eDecimal = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '1.5', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in eDecimal, 'quantity = 1.5 không hợp lệ');
  const eText = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '3a', referenceNumber: '', dueDate: '', notes: '' }, now);
  assert.ok('quantity' in eText, 'quantity = 3a không hợp lệ');
});

test('validateDepotOrderForm: báo lỗi dueDate không ở tương lai', () => {
  const errors = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '1', referenceNumber: '', dueDate: '2020-01-01T00:00', notes: '' }, now);
  assert.ok('dueDate' in errors, 'dueDate quá khứ bị từ chối');
});

test('validateDepotOrderForm: báo lỗi referenceNumber dài hơn 50 ký tự', () => {
  const errors = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'REPAIR', quantity: '1', referenceNumber: 'x'.repeat(51), dueDate: '', notes: '' }, now);
  assert.ok('referenceNumber' in errors, 'referenceNumber > 50 bị từ chối');
});

test('validateDepotOrderForm: trả {} khi tất cả hợp lệ', () => {
  const errors = validateDepotOrderForm({ shippingLineId: 'sl-1', orderType: 'WASH', quantity: '3', referenceNumber: 'REF', dueDate: '', notes: '' }, now);
  assert.deepEqual(errors, {});
});

// --- Render test ---

function makeCtx(shippingLines: Array<{ id: string; name: string; active: boolean; createdAt: string }> = []): AppContextType {
  return {
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes: ['depot_order.manage'] },
    shippingLines,
  } as unknown as AppContextType;
}

test('form tạo có các nhãn trường bắt buộc', () => {
  const html = renderToStaticMarkup(
    <AppContext.Provider value={makeCtx()}>
      <DepotOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
  assert.ok(html.includes('Hãng tàu'), 'label Hãng tàu');
  assert.ok(html.includes('Loại lệnh'), 'label Loại lệnh');
  assert.ok(html.includes('Số lượng'), 'label Số lượng');
  assert.ok(html.includes('Hạn hoàn thành'), 'label Hạn hoàn thành');
});
