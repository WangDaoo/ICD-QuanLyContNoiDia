// apps/web/src/services/mappers/truck-visit-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapTruckVisitRow } from './truck-visit-row.mapper';

const link = (id: string, sequenceNo: number | null, containerNumber: string) => ({
  containerVisitId: id,
  sequenceNo,
  containerVisit: { id, container: { containerNumber } },
});

test('maps a list record into a row with containers ordered by sequence, nulls last', () => {
  const row = mapTruckVisitRow({
    id: 'tv-1',
    visitCode: 'TV-001',
    visitType: 'GATE_OUT',
    status: 'ARRIVED',
    vehiclePlate: '51C-12345',
    trailerPlate: null,
    driverName: 'Nguyễn Văn A',
    driverPhone: '0900000000',
    transporterId: 'tr-1',
    transporter: { id: 'tr-1', name: 'Vận tải B' },
    gateLane: 'L1',
    appointmentAt: '2026-12-12T01:00:00.000Z',
    arrivedAt: '2026-12-12T01:05:00.000Z',
    completedAt: null,
    containers: [link('cv-3', null, 'CCCU3333333'), link('cv-2', 2, 'BBBU2222222'), link('cv-1', 1, 'AAAU1111111')],
  });
  assert.deepEqual(row, {
    id: 'tv-1',
    visitCode: 'TV-001',
    visitType: 'GATE_OUT',
    status: 'ARRIVED',
    vehiclePlate: '51C-12345',
    trailerPlate: '',
    driverName: 'Nguyễn Văn A',
    driverPhone: '0900000000',
    transporterId: 'tr-1',
    transporterName: 'Vận tải B',
    gateLane: 'L1',
    appointmentAt: '2026-12-12T01:00:00.000Z',
    arrivedAt: '2026-12-12T01:05:00.000Z',
    completedAt: null,
    containers: [
      { containerVisitId: 'cv-1', containerNumber: 'AAAU1111111', sequenceNo: 1 },
      { containerVisitId: 'cv-2', containerNumber: 'BBBU2222222', sequenceNo: 2 },
      { containerVisitId: 'cv-3', containerNumber: 'CCCU3333333', sequenceNo: null },
    ],
  });
});

test('falls back for unknown enums and missing fields', () => {
  const row = mapTruckVisitRow({ id: 'tv-2', visitType: 'BOAT', status: 'LOST', transporter: null });
  assert.equal(row.visitType, 'GATE_IN');
  assert.equal(row.status, 'SCHEDULED');
  assert.equal(row.visitCode, '');
  assert.equal(row.transporterId, '');
  assert.equal(row.transporterName, '');
  assert.equal(row.appointmentAt, null);
  assert.deepEqual(row.containers, []);
});

test('drops containers whose containerVisitId resolves to an empty string', () => {
  const row = mapTruckVisitRow({
    id: 'tv-3',
    containers: [
      link('cv-1', 1, 'AAAU1111111'),
      // both item.containerVisitId and containerVisit.id are null → maps to '' → must be dropped
      { containerVisitId: null, sequenceNo: 2, containerVisit: { id: null, container: { containerNumber: 'BBBU2222222' } } },
      link('cv-3', 3, 'CCCU3333333'),
    ],
  });
  assert.deepEqual(
    row.containers.map((c) => c.containerVisitId),
    ['cv-1', 'cv-3'],
    'valid containers keep their order; the id-less one is gone',
  );
});
