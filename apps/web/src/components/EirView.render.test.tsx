// apps/web/src/components/EirView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { EirView } from './EirView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'surveyor', name: 'Giám định', role: 'SURVEYOR', permissionCodes },
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <EirView />
    </AppContext.Provider>,
  );
}

test('EIR page has the shared table frame', () => {
  const html = render(['eir.read', 'eir.create', 'container.read']);
  for (const text of [
    'Biên bản EIR',
    'Xuất CSV',
    'Lập biên bản giám định',
    'Từ ngày',
    'Đến ngày',
    'Gate-in',
    'Gate-out',
    'Giám định',
    'Mã EIR',
    'Tình trạng',
    'Số hư hỏng',
    'Người lập',
    'Danh sách biên bản EIR',
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(html.split('type="date"').length - 1, 2);
  assert.ok(!html.includes('Biển số'));
});

test('the survey button needs both eir.create and container.read', () => {
  assert.ok(!render(['eir.read']).includes('Lập biên bản giám định'));
  assert.ok(!render(['eir.read', 'eir.create']).includes('Lập biên bản giám định'));
  assert.ok(render(['eir.read']).includes('Xuất CSV'));
});
