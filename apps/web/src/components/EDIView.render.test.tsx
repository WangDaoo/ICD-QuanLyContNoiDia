import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { ViewQueryContext } from '../context/useViewQueryState';
import type { EdiAlert, User } from '../types';
import { EDIView } from './EDIView';

const alert: EdiAlert = {
  id: 'alert-1',
  outboxMessageId: 'out-1',
  containerNumber: 'MSCU6639870',
  shippingLine: 'MSC',
  message: 'Hãng tàu từ chối CODECO',
  status: 'OPEN',
  createdAt: '2026-12-18T03:30:00.000Z',
};

function resolveButton(permissionCodes: string[]): string {
  const currentUser = { id: 'u-1', name: 'EDI', permissionCodes } as User;
  const value = {
    currentUser,
    ediMessages: [],
    ediRoutes: [],
    ediAlerts: [alert],
    resourceStatus: {},
    isLoading: false,
  } as unknown as AppContextType;
  const html = renderToStaticMarkup(
    <ViewQueryContext.Provider value={{ view: 'edi', search: '?section=ALERTS', replaceSearch: () => {} }}>
      <AppContext.Provider value={value}>
        <EDIView />
      </AppContext.Provider>
    </ViewQueryContext.Provider>,
  );
  const button = html.match(/<button[^>]*>(?:(?!<\/button>).)*Đánh dấu đã xử lý(?:(?!<\/button>).)*<\/button>/s)?.[0];
  assert.ok(button, 'an open EDI alert offers to mark it resolved');
  return button;
}

test('marking an EDI alert resolved is locked without edi.alert.manage', () => {
  assert.match(resolveButton(['edi.read']), /disabled=""/);
});

test('marking an EDI alert resolved is available with edi.alert.manage', () => {
  assert.doesNotMatch(resolveButton(['edi.read', 'edi.alert.manage']), /disabled=""/);
});
