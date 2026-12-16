import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { User } from '../types';
import { CustomerPortalView } from './CustomerPortalView';

function render(user: Partial<User>): string {
  const currentUser: User = {
    id: 'u-1',
    name: 'Người dùng',
    email: 'user@test.local',
    role: 'CONSIGNEE',
    active: true,
    permissionCodes: ['portal.read'],
    ...user,
  };
  return renderToStaticMarkup(
    <AppContext.Provider value={{ currentUser } as unknown as AppContextType}>
      <CustomerPortalView />
    </AppContext.Provider>,
  );
}

test('a linked customer sees their own data without typing a consignee id', () => {
  const html = render({ roleCodes: ['CONSIGNEE'], consigneeId: 'c-1' });
  assert.ok(!html.includes('Nhập mã chủ hàng'), 'no consignee search for customers');
  assert.ok(html.includes('Container'), 'portal tabs shown');
  assert.ok(html.includes('Hóa đơn'), 'invoices tab shown');
});

test('a customer account without a linked consignee is told to contact the administrator', () => {
  const html = render({ roleCodes: ['AGENT'] });
  assert.ok(html.includes('chưa được liên kết với chủ hàng'), 'unlinked message');
  assert.ok(!html.includes('Nhập mã chủ hàng'), 'no consignee search');
});

test('staff still look up a consignee by id', () => {
  const html = render({ role: 'OPERATOR', roleCodes: ['OPERATOR'] });
  assert.ok(html.includes('Nhập mã chủ hàng'), 'consignee search for staff');
});
