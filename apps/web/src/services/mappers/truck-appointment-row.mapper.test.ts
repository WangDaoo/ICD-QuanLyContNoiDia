// apps/web/src/services/mappers/truck-appointment-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapTruckAppointmentRow, releaseOrderLabel } from './truck-appointment-row.mapper';

test('maps an appointment with its transporter, release order, truck visit and creator', () => {
  const row = mapTruckAppointmentRow({
    id: 'ap-1',
    direction: 'OUT',
    status: 'CHECKED_IN',
    slotStart: '2026-12-12T01:00:00.000Z',
    slotEnd: '2026-12-12T03:00:00.000Z',
    plateNumber: '51C-12345',
    containerNumber: 'MSCU1234567',
    transporterId: 'tr-1',
    transporter: { id: 'tr-1', name: 'Vận tải B' },
    releaseOrderId: 'ro-1',
    releaseOrder: { id: 'ro-1', referenceNumber: 'RO-0001', status: 'AUTHORIZED' },
    truckVisitId: 'tv-1',
    truckVisit: { id: 'tv-1', visitCode: 'TV-0001' },
    createdBy: { id: 'u-1', name: 'Nguyễn Văn A', email: 'a@icd.local' },
    createdAt: '2026-12-11T09:00:00.000Z',
    notes: 'không hiển thị',
  });
  assert.deepEqual(row, {
    id: 'ap-1',
    direction: 'OUT',
    status: 'CHECKED_IN',
    slotStart: '2026-12-12T01:00:00.000Z',
    slotEnd: '2026-12-12T03:00:00.000Z',
    plateNumber: '51C-12345',
    containerNumber: 'MSCU1234567',
    transporterId: 'tr-1',
    transporterName: 'Vận tải B',
    releaseOrderId: 'ro-1',
    releaseOrderLabel: 'RO-0001',
    truckVisitId: 'tv-1',
    truckVisitCode: 'TV-0001',
    createdByName: 'Nguyễn Văn A',
    createdAt: '2026-12-11T09:00:00.000Z',
  });
});

test('sparse records fall back to safe defaults', () => {
  const row = mapTruckAppointmentRow({
    id: 'ap-2',
    direction: 'SIDEWAYS',
    status: 'LOST',
    releaseOrderId: 'a1b2c3d4-0000-0000-0000-000000000000',
    releaseOrder: { id: 'a1b2c3d4-0000-0000-0000-000000000000', referenceNumber: null },
    createdBy: { id: 'u-2', name: '', email: 'gate@icd.local' },
  });
  assert.equal(row.direction, 'IN');
  assert.equal(row.status, 'BOOKED');
  assert.equal(row.releaseOrderLabel, 'A1B2C3D4');
  assert.equal(row.createdByName, 'gate@icd.local');
  assert.equal(row.transporterName, '');
  assert.equal(row.truckVisitCode, '');
  assert.equal(row.plateNumber, '');
});

test('release order label: reference number, else the id prefix, else empty', () => {
  assert.equal(releaseOrderLabel('ro-1', 'RO-0001'), 'RO-0001');
  assert.equal(releaseOrderLabel('a1b2c3d4-9999', ''), 'A1B2C3D4');
  assert.equal(releaseOrderLabel('', 'RO-0001'), '');
});

test('nested-id fallbacks: ids from nested objects when top-level ids are absent', () => {
  const row = mapTruckAppointmentRow({
    id: 'ap-3',
    releaseOrder: { id: 'b2c3d4e5-0000-0000-0000-000000000000' },
    truckVisit: { id: 'tv-9', visitCode: 'TV-9' },
    transporter: { id: 'tr-9', name: 'X' },
  });
  assert.equal(row.releaseOrderId, 'b2c3d4e5-0000-0000-0000-000000000000');
  assert.equal(row.releaseOrderLabel, 'B2C3D4E5');
  assert.equal(row.truckVisitId, 'tv-9');
  assert.equal(row.transporterId, 'tr-9');
  assert.equal(row.createdByName, '');
});
