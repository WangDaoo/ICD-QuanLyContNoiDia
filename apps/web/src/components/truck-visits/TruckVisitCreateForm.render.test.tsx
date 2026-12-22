// apps/web/src/components/truck-visits/TruckVisitCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { TruckVisitCreateForm, createdTruckVisitMessage } from './TruckVisitCreateForm';

const context = {
  currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes: ['truck_visit.create'] },
  createTruckVisit: async () => ({ success: true, message: 'Đã tạo chuyến xe.' }),
  transporters: [
    { id: 't-1', name: 'Công ty Vận tải Hoàng Long', active: true, createdAt: '' },
    { id: 't-2', name: 'Hãng đã ngừng hợp tác', active: false, createdAt: '' },
  ],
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

test('transporter is picked from the active master list instead of typed free-form', () => {
  // A typed name only matched when it equalled the full company name, so anything else was dropped silently.
  const html = render();
  assert.match(html, /<select[^>]*id="truck-visits-transporter"/);
  assert.match(html, /<option value="t-1">Công ty Vận tải Hoàng Long<\/option>/);
  assert.ok(!html.includes('Hãng đã ngừng hợp tác'), 'inactive transporters are not offered');
});

test('success notice names the new trip code', () => {
  assert.equal(createdTruckVisitMessage({ visitCode: 'TV-20261222-50FDA6' }), 'Đã tạo chuyến xe TV-20261222-50FDA6.');
  assert.equal(createdTruckVisitMessage(undefined), 'Đã tạo chuyến xe.');
});
