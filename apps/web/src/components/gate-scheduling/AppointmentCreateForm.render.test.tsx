// apps/web/src/components/gate-scheduling/AppointmentCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { AppointmentCreateForm } from './AppointmentCreateForm';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes },
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <AppointmentCreateForm onClose={() => undefined} onCreated={() => undefined} />
    </AppContext.Provider>,
  );
}

test('the create drawer opens on an inbound appointment with the old fields', () => {
  const html = render(['truck_appointment.manage', 'release_order.read']);
  assert.ok(html.includes('Đặt lịch mới'));
  assert.match(html, /aria-pressed="true"[^>]*>Xe vào/);
  assert.match(html, /aria-pressed="false"[^>]*>Xe ra/);
  assert.match(html, /id="appointment-slot-start"[^>]*required=""/);
  assert.match(html, /id="appointment-slot-end"[^>]*required=""/);
  assert.match(html, /id="appointment-plate"[^>]*maxlength="20"/i);
  assert.match(html, /id="appointment-container"[^>]*maxlength="15"/i);
  assert.match(html, /id="appointment-notes"[^>]*maxlength="1000"/i);
  assert.ok(html.includes('Tạo lịch hẹn'));
});

test('the release order select is hidden for inbound appointments (default)', () => {
  const html = render(['truck_appointment.manage', 'release_order.read']);
  assert.ok(!html.includes('appointment-release-order'));
});
