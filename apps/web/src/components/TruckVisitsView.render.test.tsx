// apps/web/src/components/TruckVisitsView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { TruckVisitsView } from './TruckVisitsView';

function render(permissionCodes: string[], view: 'truck-visits' | 'gate-in' = 'truck-visits'): string {
  const context = {
    currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes },
    transporters: [{ id: 'tr-1', name: 'Vận tải B', active: true, createdAt: '' }],
    containerVisits: [],
    arriveTruckVisit: async () => ({ success: true, message: '' }),
    cancelTruckVisit: async () => ({ success: true, message: '' }),
    createTruckVisit: async () => ({ success: true, message: '' }),
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <TruckVisitsView view={view} onNavigate={() => undefined} gateInVisitId={view === 'gate-in' ? 'cv-1' : undefined} />
    </AppContext.Provider>,
  );
}

test('truck visits page has the shared table frame', () => {
  const html = render(['truck_visit.read', 'truck_visit.create']);
  assert.ok(html.includes('Chuyến xe ra/vào'), 'heading');
  assert.ok(html.includes('Tạo chuyến xe'), 'create button');
  assert.ok(html.includes('Xuất CSV'), 'export button');
  assert.ok(html.includes('Đã đến'), 'status tab');
  for (const header of ['Mã chuyến', 'Biển số', 'Tài xế', 'Hãng VC', 'Container', 'Giờ đến']) {
    assert.ok(html.includes(header), header);
  }
  assert.ok(html.includes('Vận tải B'), 'transporter filter option');
});

test('read-only users cannot create a truck visit', () => {
  const html = render(['truck_visit.read']);
  assert.ok(!html.includes('Tạo chuyến xe'));
  assert.ok(html.includes('Xuất CSV'));
});

test('the gate-in alias renders the same page', () => {
  const html = render(['truck_visit.read', 'gate_in.create'], 'gate-in');
  assert.ok(html.includes('Chuyến xe ra/vào'));
  assert.ok(html.includes('Danh sách chuyến xe'));
});
