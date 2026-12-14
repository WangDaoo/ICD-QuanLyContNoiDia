// apps/web/src/components/truck-visits/TruckVisitCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { TruckVisitCreateForm } from './TruckVisitCreateForm';

const context = {
  currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes: ['truck_visit.create'] },
  createTruckVisit: async () => ({ success: true, message: 'Đã tạo chuyến xe.' }),
} as unknown as AppContextType;

function render(initialContainerNumber?: string): string {
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <TruckVisitCreateForm
        initialContainerNumber={initialContainerNumber}
        onClose={() => undefined}
        onCreated={() => undefined}
      />
    </AppContext.Provider>,
  );
}

test('create form opens in a drawer with the container prefilled and Gate-in selected', () => {
  const html = render('MSCU1234567');
  assert.ok(html.includes('Tạo Lịch hẹn Chuyến xe (Truck Visit)'));
  assert.match(html, /id="truck-visits-selected-conts"[^>]*value="MSCU1234567"/);
  assert.match(html, /aria-pressed="true"[^>]*>Vào cổng \(Gate-in\)/);
  assert.match(html, /aria-pressed="false"[^>]*>Ra cổng \(Gate-out\)/);
  assert.ok(html.includes('Lưu Chuyến Xe'));
});

test('create form keeps the required fields of the old modal', () => {
  const html = render();
  for (const id of [
    'truck-visits-plate',
    'truck-visits-driver',
    'truck-visits-phone',
    'truck-visits-selected-conts',
  ]) {
    assert.match(html, new RegExp(`id="${id}"[^>]*required=""`), id);
  }
  assert.doesNotMatch(html, /id="truck-visits-transporter"[^>]*required/);
  assert.match(html, /id="truck-visits-selected-conts"[^>]*value=""/);
});
