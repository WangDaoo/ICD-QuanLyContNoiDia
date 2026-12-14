// apps/web/src/components/truck-visits/TruckVisitDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';
import { TruckVisitDetail } from './TruckVisitDetail';

const row: TruckVisitRow = {
  id: 'tv-1',
  visitCode: 'TV-0001',
  visitType: 'GATE_IN',
  status: 'ARRIVED',
  vehiclePlate: '51C-12345',
  trailerPlate: '',
  driverName: 'Nguyễn Văn A',
  driverPhone: '0900000000',
  transporterId: '',
  transporterName: '',
  gateLane: 'L1',
  appointmentAt: null,
  arrivedAt: '2026-12-12T01:05:00.000Z',
  completedAt: null,
  containers: [{ containerVisitId: 'cv-1', containerNumber: 'MSCU1234567', sequenceNo: 1 }],
};

test('detail drawer lists the visit in Vietnam time', () => {
  const html = renderToStaticMarkup(<TruckVisitDetail row={row} onClose={() => undefined} />);
  for (const text of ['Chuyến TV-0001', 'Đã đến', '51C-12345', '12/12/2026 08:05', 'MSCU1234567']) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes('Mở EIR'), 'no EIR button without onOpenEir');
});

test('EIR buttons appear only when the parent can open the EIR tab', () => {
  const html = renderToStaticMarkup(
    <TruckVisitDetail row={row} onClose={() => undefined} onOpenEir={() => undefined} />,
  );
  assert.ok(html.includes('aria-label="Mở EIR MSCU1234567"'));
});

test('a visit without containers says so', () => {
  const html = renderToStaticMarkup(
    <TruckVisitDetail row={{ ...row, containers: [] }} onClose={() => undefined} />,
  );
  assert.ok(html.includes('Chưa gắn container.'));
});

test('empty trailerPlate and transporterName each show em-dash in their dt/dd row', () => {
  const html = renderToStaticMarkup(<TruckVisitDetail row={row} onClose={() => undefined} />);
  // The fixture has trailerPlate: '' and transporterName: ''
  assert.match(html, /Rơ-moóc<\/dt><dd[^>]*>—<\/dd>/);
  assert.match(html, /Hãng VC<\/dt><dd[^>]*>—<\/dd>/);
});
