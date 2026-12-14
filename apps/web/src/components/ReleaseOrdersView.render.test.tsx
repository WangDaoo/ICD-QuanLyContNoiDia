// apps/web/src/components/ReleaseOrdersView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { Consignee } from '../types';
import { ReleaseOrdersView } from './ReleaseOrdersView';

const consignees: Consignee[] = [
  { id: 'c-1', name: 'Công ty ABC', active: true, createdAt: '', taxCode: '0101010101' },
];

function render(
  permissionCodes: string[],
  consigneeId?: string,
  contextConsignees: Consignee[] = [],
): string {
  const context: AppContextType = {
    currentUser: {
      id: 'u-1',
      name: 'Admin',
      role: 'ADMIN',
      active: true,
      email: 'admin@test.com',
      permissionCodes,
      consigneeId,
    },
    consignees: contextConsignees,
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <ReleaseOrdersView />
    </AppContext.Provider>,
  );
}

test('release orders page has the shared table frame', () => {
  const html = render(['release_order.read', 'release_order.create'], undefined, consignees);
  assert.ok(html.includes('Lệnh xuất hàng'), 'heading');
  assert.ok(html.includes('Tạo lệnh xuất</button>'), 'create button');
  assert.ok(!html.includes('+ Tạo lệnh xuất'), 'no duplicated plus next to the icon');
  assert.ok(html.includes('Xuất CSV'), 'export button');
  assert.ok(html.includes('Danh sách lệnh xuất hàng'), 'DenseTable caption');
  for (const tab of ['Chờ duyệt', 'Đã duyệt', 'Hoàn thành', 'Đã huỷ', 'Tất cả']) {
    assert.ok(html.includes(tab), `tab: ${tab}`);
  }
});

test('read-only user does not see the create button', () => {
  const html = render(['release_order.read'], undefined, consignees);
  assert.ok(!html.includes('Tạo lệnh xuất</button>'), 'no create button');
  assert.ok(html.includes('Xuất CSV'), 'export button still present');
});

test('portal user (consigneeId set) does not see the consignee column header', () => {
  const html = render(['release_order.read', 'release_order.create'], 'c-1', consignees);
  assert.ok(!html.includes('>Chủ hàng<'), 'no consignee column header for portal user');
});
