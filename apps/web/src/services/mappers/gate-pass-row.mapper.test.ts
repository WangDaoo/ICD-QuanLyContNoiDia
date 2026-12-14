// apps/web/src/services/mappers/gate-pass-row.mapper.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatePass } from '../../types';
import { containerSpecLabel, gatePassRowFromPass, isPastExpiry, mapGatePassRow } from './gate-pass-row.mapper';

test('maps a list record with its nested container and issuer', () => {
  assert.deepEqual(
    mapGatePassRow({
      id: 'gp-1',
      code: 'GP-2026-0001',
      status: 'ACTIVE',
      containerVisitId: 'visit-1',
      issuedAt: '2026-12-12T01:00:00.000Z',
      expiresAt: '2026-12-13T01:00:00.000Z',
      usedAt: null,
      vehiclePlate: '51C-12345',
      receiverName: 'Nguyễn An',
      receiverIdNumber: '079000000001',
      containerVisit: { id: 'visit-1', container: { containerNumber: 'MSCU1234567', size: 'SIZE_40', type: 'DRY' } },
      issuedByUser: { id: 'user-1', name: 'Trần Gate' },
    }),
    {
      id: 'gp-1',
      code: 'GP-2026-0001',
      status: 'ACTIVE',
      containerVisitId: 'visit-1',
      containerNumber: 'MSCU1234567',
      containerSize: 'SIZE_40',
      containerType: 'DRY',
      vehiclePlate: '51C-12345',
      receiverName: 'Nguyễn An',
      receiverIdNumber: '079000000001',
      issuedByName: 'Trần Gate',
      issuedAt: '2026-12-12T01:00:00.000Z',
      expiresAt: '2026-12-13T01:00:00.000Z',
      usedAt: '',
    },
  );
});

test('a sparse record falls back to empty strings and an unknown status to EXPIRED', () => {
  assert.deepEqual(mapGatePassRow({ id: 'gp-2', status: 'LOST', containerVisit: { id: 'visit-2' } }), {
    id: 'gp-2',
    code: '',
    status: 'EXPIRED',
    containerVisitId: 'visit-2',
    containerNumber: '',
    containerSize: '',
    containerType: '',
    vehiclePlate: '',
    receiverName: '',
    receiverIdNumber: '',
    issuedByName: '',
    issuedAt: '',
    expiresAt: '',
    usedAt: '',
  });
});

test('null containerVisit and issuedByUser map to empty strings', () => {
  const row = mapGatePassRow({ id: 'gp-6', status: 'ACTIVE', containerVisit: null, issuedByUser: null });
  assert.equal(row.containerNumber, '');
  assert.equal(row.containerSize, '');
  assert.equal(row.containerType, '');
  assert.equal(row.issuedByName, '');
  assert.equal(row.containerVisitId, '');
});

test('an unreadable expiresAt passes through as a string and counts as past expiry for ACTIVE', () => {
  const row = mapGatePassRow({
    id: 'gp-7',
    status: 'ACTIVE',
    expiresAt: 'garbage',
    containerVisit: { id: 'visit-7' },
  });
  assert.equal(row.expiresAt, 'garbage');
  assert.equal(isPastExpiry(row), true);
});

test('a pass from AppContext becomes a row without its QR token', () => {
  const pass: GatePass = {
    id: 'gp-3',
    code: 'GP-2026-0003',
    containerVisitId: 'visit-3',
    containerNumber: '-',
    consigneeName: 'Công ty A',
    issuedAt: '2026-12-12T01:00:00.000Z',
    expiresAt: '2026-12-13T01:00:00.000Z',
    status: 'UNKNOWN',
    vehiclePlate: '51C-99999',
    receiverName: 'Lê Bình',
    receiverIdNumber: '079000000003',
    qrToken: 'signed-token',
  };
  const row = gatePassRowFromPass(pass);
  assert.deepEqual(row, {
    id: 'gp-3',
    code: 'GP-2026-0003',
    status: 'EXPIRED',
    containerVisitId: 'visit-3',
    containerNumber: '',
    containerSize: '',
    containerType: '',
    vehiclePlate: '51C-99999',
    receiverName: 'Lê Bình',
    receiverIdNumber: '079000000003',
    issuedByName: '',
    issuedAt: '2026-12-12T01:00:00.000Z',
    expiresAt: '2026-12-13T01:00:00.000Z',
    usedAt: '',
  });
  assert.ok(!('qrToken' in row));
  assert.ok(!JSON.stringify(row).includes('signed-token'));
  const active = gatePassRowFromPass({ ...pass, status: 'ACTIVE', containerNumber: 'MSCU1234567' });
  assert.equal(active.containerNumber, 'MSCU1234567');
  assert.equal(active.status, 'ACTIVE');
});

test('gatePassRowFromPass preserves usedAt when present', () => {
  const pass: GatePass = {
    id: 'gp-4',
    code: 'GP-2026-0004',
    containerVisitId: 'visit-4',
    containerNumber: 'MSCU1234567',
    consigneeName: 'Công ty B',
    issuedAt: '2026-12-11T01:00:00.000Z',
    expiresAt: '2026-12-12T01:00:00.000Z',
    status: 'USED',
    vehiclePlate: '51C-11111',
    receiverName: 'Trần Bình',
    receiverIdNumber: '079000000004',
    qrToken: '',
    usedAt: '2026-12-11T08:00:00.000Z',
  };
  assert.deepEqual(gatePassRowFromPass(pass), {
    id: 'gp-4',
    code: 'GP-2026-0004',
    status: 'USED',
    containerVisitId: 'visit-4',
    containerNumber: 'MSCU1234567',
    containerSize: '',
    containerType: '',
    vehiclePlate: '51C-11111',
    receiverName: 'Trần Bình',
    receiverIdNumber: '079000000004',
    issuedByName: '',
    issuedAt: '2026-12-11T01:00:00.000Z',
    expiresAt: '2026-12-12T01:00:00.000Z',
    usedAt: '2026-12-11T08:00:00.000Z',
  });
});

test('only an ACTIVE pass at or after its expiry is past expiry', () => {
  const now = Date.parse('2026-12-12T10:00:00.000Z');
  assert.equal(isPastExpiry({ status: 'ACTIVE', expiresAt: '2026-12-12T09:59:59.000Z' }, now), true);
  assert.equal(isPastExpiry({ status: 'ACTIVE', expiresAt: '2026-12-12T10:00:00.000Z' }, now), true);
  assert.equal(isPastExpiry({ status: 'ACTIVE', expiresAt: '2026-12-12T10:00:01.000Z' }, now), false);
  assert.equal(isPastExpiry({ status: 'ACTIVE', expiresAt: '' }, now), true);
  assert.equal(isPastExpiry({ status: 'USED', expiresAt: '2026-12-12T09:00:00.000Z' }, now), false);
});

test('container spec label drops the SIZE_ prefix and empty parts', () => {
  assert.equal(containerSpecLabel('SIZE_20', 'DRY'), '20 DRY');
  assert.equal(containerSpecLabel('SIZE_45', ''), '45');
  assert.equal(containerSpecLabel('', ''), '');
});
