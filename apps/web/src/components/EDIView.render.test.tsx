import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { ViewQueryContext } from '../context/useViewQueryState';
import type { EdiAlert, EdiOutboxMessage, User } from '../types';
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

function outboxHtml(status: EdiOutboxMessage['status']): string {
  const message: EdiOutboxMessage = {
    id: 'out-1',
    messageType: 'CODECO_GATE_IN',
    containerNumber: 'MSCU6639870',
    shippingLine: 'MSC',
    status,
    idempotencyKey: 'codeco-out-1',
    retryCount: 1,
    createdAt: '2026-12-18T03:30:00.000Z',
  };
  const currentUser = { id: 'u-1', name: 'EDI', permissionCodes: ['edi.read', 'edi.manage'] } as User;
  const value = {
    currentUser,
    ediMessages: [message],
    ediRoutes: [],
    ediAlerts: [],
    resourceStatus: {},
    isLoading: false,
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <ViewQueryContext.Provider
      value={{ view: 'edi', search: '?section=OUTBOX&selection=out-1', replaceSearch: () => {} }}
    >
      <AppContext.Provider value={value}>
        <EDIView />
      </AppContext.Provider>
    </ViewQueryContext.Provider>,
  );
}

// The API only retries FAILED or DEAD messages (EdiOutboxService.retryOutbox).
for (const status of ['FAILED', 'DEAD'] as const) {
  test(`a ${status} EDI message offers a manual retry`, () => {
    assert.match(outboxHtml(status), /<span>Gửi lại<\/span>/);
  });
}

for (const status of ['PENDING', 'PROCESSING', 'SENT'] as const) {
  test(`a ${status} EDI message does not offer a manual retry`, () => {
    const html = outboxHtml(status);
    assert.match(html, /MSCU6639870/, 'the message detail is rendered');
    assert.doesNotMatch(html, /<span>Gửi lại<\/span>/);
  });
}

test('the EDI message list and detail show the send status in Vietnamese', () => {
  const html = outboxHtml('SENT');
  assert.match(html, /Đã gửi/);
  assert.doesNotMatch(html, />SENT</);
});

test('an open EDI alert shows its status in Vietnamese', () => {
  const currentUser = { id: 'u-1', name: 'EDI', permissionCodes: ['edi.read'] } as User;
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
  assert.match(html, /Chưa xử lý/);
  assert.doesNotMatch(html, />OPEN</);
});

test('the EDI message detail names the message type in Vietnamese', () => {
  const html = outboxHtml('SENT');
  assert.match(html, /Điện tín CODECO vào cổng/);
  assert.doesNotMatch(html, />CODECO_GATE_IN</);
});
