// apps/web/src/components/TroubleGateView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { TroubleGateView } from './TroubleGateView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes },
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <TroubleGateView targetVisitId="cv-1" />
    </AppContext.Provider>,
  );
}

test('trouble gate page has the shared table frame', () => {
  const html = render(['container.read', 'container.update']);
  for (const text of [
    'Cổng sự cố',
    'Xuất CSV',
    'Tải lại danh sách cổng sự cố',
    'Đang vướng',
    'Chờ giải phóng',
    'Ưu tiên',
    'Tất cả',
    'Chuyến xe/Biển số',
    'Hãng VC',
    'Lỗi kiểm tra',
    'Hold đang có',
    'Vào sự cố lúc',
    'Thời gian chờ',
    'Chưa có lịch hẹn xe',
    'Thao tác',
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes('type="checkbox"'));
  assert.ok(!html.includes('Điều phối cổng'));
});

test('read-only users get no action column', () => {
  assert.ok(!render(['container.read']).includes('Thao tác'));
});
