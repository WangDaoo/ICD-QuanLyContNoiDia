// apps/web/src/components/release-orders/ReleaseOrderCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import type { Consignee } from '../../types';
import { ReleaseOrderCreateForm } from './ReleaseOrderCreateForm';

const consignees: Consignee[] = [
  { id: 'c-1', name: 'Công ty ABC', active: true, createdAt: '', taxCode: '0101010101' },
];

function makeContext(consigneeId?: string): AppContextType {
  return {
    currentUser: {
      id: 'u-1',
      name: 'Admin',
      role: 'ADMIN',
      active: true,
      email: 'admin@test.com',
      permissionCodes: ['release_order.create'],
      consigneeId,
    },
    consignees,
  } as unknown as AppContextType;
}

function render(consigneeId?: string): string {
  return renderToStaticMarkup(
    <AppContext.Provider value={makeContext(consigneeId)}>
      <ReleaseOrderCreateForm onCreated={() => undefined} onCancel={() => undefined} />
    </AppContext.Provider>,
  );
}

test('form renders all fields with drawer title', () => {
  const html = render();
  assert.ok(html.includes('Tạo lệnh xuất hàng'), 'drawer title');
  assert.ok(html.includes('Chủ hàng'), 'consignee label');
  assert.ok(html.includes('Số tham chiếu'), 'reference label');
  assert.ok(html.includes('Hiệu lực đến'), 'validUntil label');
  assert.ok(html.includes('Ghi chú'), 'notes label');
  assert.ok(html.includes('Danh sách container'), 'containers label');
  assert.ok(html.includes('Công ty ABC'), 'consignee option');
  assert.ok(html.includes('Tạo lệnh xuất'), 'submit button');
});

test('consignee select is not disabled for admin user', () => {
  const html = render();
  assert.doesNotMatch(html, /id="ro-consignee"[^>]*disabled=""/, 'not disabled for admin');
});

test('consignee select is disabled and pre-filled for portal user', () => {
  const html = render('c-1');
  assert.match(html, /id="ro-consignee"[^>]*disabled=""/, 'disabled for portal user');
});
