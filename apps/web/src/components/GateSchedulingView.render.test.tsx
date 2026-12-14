// apps/web/src/components/GateSchedulingView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { GateSchedulingView } from './GateSchedulingView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes },
    transporters: [{ id: 'tr-1', name: 'Vận tải B', active: true, createdAt: '' }],
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <GateSchedulingView onNavigate={() => undefined} />
    </AppContext.Provider>,
  );
}

test('gate scheduling page has the shared table frame with date filters', () => {
  const html = render(['truck_appointment.manage', 'truck_visit.read']);
  assert.ok(html.includes('Lịch hẹn cổng'), 'heading');
  assert.ok(html.includes('Đặt lịch'), 'create button');
  assert.ok(html.includes('Xuất CSV'), 'export button');
  assert.ok(html.includes('Từ ngày') && html.includes('Đến ngày'), 'date labels');
  assert.match(html, /id="gate-scheduling-date-from"[^>]*type="date"|type="date"[^>]*id="gate-scheduling-date-from"/);
  assert.match(html, /id="gate-scheduling-date-to"[^>]*type="date"|type="date"[^>]*id="gate-scheduling-date-to"/);
  for (const tab of ['Chờ xác nhận', 'Đã xác nhận', 'Đã vào cổng', 'Hoàn tất', 'Đã huỷ', 'Tất cả']) {
    assert.ok(html.includes(tab), tab);
  }
  assert.ok(html.includes('Danh sách lịch hẹn'), 'table caption');
  for (const header of ['Giờ hẹn', 'Chiều', 'Biển số', 'Container', 'Hãng VC', 'Lệnh giao', 'Chuyến xe', 'Người tạo']) {
    assert.ok(html.includes(header), header);
  }
  assert.ok(html.includes('Vận tải B'), 'transporter filter option');
  assert.ok(html.includes('aria-label="Tải lại"'), 'refresh button');
});

test('users without truck_appointment.manage see the forbidden message only', () => {
  const html = render(['truck_visit.read']);
  assert.ok(html.includes('Không có quyền truy cập.'));
  assert.ok(!html.includes('Danh sách lịch hẹn'));
});
