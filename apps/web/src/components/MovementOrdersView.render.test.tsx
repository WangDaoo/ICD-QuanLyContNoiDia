// apps/web/src/components/MovementOrdersView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { MovementOrdersView } from './MovementOrdersView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'usr-1', name: 'OPS', role: 'OPS', permissionCodes },
    containerVisits: [],
    movementOrders: [],
    authorizeMovementOrder: async () => ({ success: true, message: '' }),
    cancelMovementOrder: async () => ({ success: true, message: '' }),
    createMovementOrder: async () => ({ success: true, message: '' }),
    consignees: [],
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <MovementOrdersView onNavigate={() => undefined} />
    </AppContext.Provider>,
  );
}

test('trang Lệnh di chuyển có khung bảng chung', () => {
  const html = render(['movement_order.read', 'movement_order.create']);
  assert.ok(html.includes('Lệnh di chuyển'), 'tiêu đề');
  assert.ok(html.includes('Tạo lệnh</button>'), 'nút Tạo lệnh');
  assert.ok(!html.includes('+ Tạo lệnh'), 'không lặp dấu + cạnh icon');
  assert.ok(html.includes('Xuất CSV'), 'nút Xuất CSV');
  for (const tab of ['Nháp', 'Đã duyệt', 'Hết hạn', 'Đã huỷ', 'Tất cả']) {
    assert.ok(html.includes(tab), `tab trạng thái ${tab}`);
  }
  assert.ok(html.includes('Danh sách lệnh di chuyển'), 'caption bảng');
});

test('người dùng chỉ đọc không thấy nút Tạo lệnh', () => {
  const html = render(['movement_order.read']);
  assert.ok(!html.includes('Tạo lệnh</button>'), 'không có nút tạo');
  assert.ok(html.includes('Xuất CSV'), 'vẫn có xuất CSV');
});
