// apps/web/src/components/DepotOrdersView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { DepotOrdersView } from './DepotOrdersView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes },
    shippingLines: [],
    containerVisits: [],
    movementOrders: [],
    consignees: [],
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <DepotOrdersView />
    </AppContext.Provider>,
  );
}

test('trang Lệnh kho depot có khung bảng chung và loading skeleton', () => {
  const html = render(['depot_order.manage', 'depot_order.read']);
  assert.ok(html.includes('Lệnh kho depot'), 'tiêu đề');
  assert.ok(html.includes('+ Tạo lệnh depot'), 'nút Tạo lệnh depot');
  assert.ok(html.includes('Xuất CSV'), 'nút Xuất CSV');
  for (const tab of ['Nháp', 'Đang thực hiện', 'Hoàn thành', 'Đã huỷ', 'Tất cả']) {
    assert.ok(html.includes(tab), `tab trạng thái: ${tab}`);
  }
  assert.ok(html.includes('Danh sách lệnh kho depot'), 'caption bảng');
  assert.ok(html.includes('data-skeleton-row'), 'skeleton row khi loading=true');
});

test('người dùng chỉ đọc không thấy nút Tạo lệnh depot', () => {
  const html = render(['depot_order.read']);
  assert.ok(!html.includes('+ Tạo lệnh depot'), 'không có nút tạo');
  assert.ok(html.includes('Xuất CSV'), 'vẫn có xuất CSV');
});
