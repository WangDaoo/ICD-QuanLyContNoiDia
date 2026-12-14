import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eirApiParams, mapEirRow, normalizeContainerNumber } from './eir-row.mapper';

test('eirApiParams turns Vietnam business days into an inclusive UTC range', () => {
  assert.deepEqual(eirApiParams({ fromDate: '2026-12-01', toDate: '2026-12-01', eirType: 'SURVEY', page: 2 }), {
    eirType: 'SURVEY',
    page: 2,
    fromDate: '2026-11-30T17:00:00.000Z',
    toDate: '2026-12-01T16:59:59.999Z',
  });
});

test('eirApiParams drops values the API would reject', () => {
  assert.deepEqual(
    eirApiParams({ fromDate: '2026-13-45', toDate: 'hôm qua', conditionCode: 'BROKEN', containerNumber: '--', pageSize: 50 }),
    { pageSize: 50 },
  );
});

test('eirApiParams sends a cleaned upper-case container number and a known condition', () => {
  assert.deepEqual(eirApiParams({ containerNumber: ' mscu-12 ', conditionCode: 'MAJOR_DAMAGE' }), {
    containerNumber: 'MSCU12',
    conditionCode: 'MAJOR_DAMAGE',
  });
});

test('normalizeContainerNumber keeps at most 11 letters and digits', () => {
  assert.equal(normalizeContainerNumber('mscu 123-4567 89'), 'MSCU1234567');
  assert.equal(normalizeContainerNumber('  '), '');
});

test('mapEirRow reads a list item', () => {
  const record = {
    id: 'e-1',
    eirType: 'SURVEY',
    conditionCode: 'MINOR_DAMAGE',
    sealStatus: 'BROKEN',
    sealNumber: 'SL1',
    overallNotes: null,
    pdfUrl: null,
    createdAt: '2026-12-01T03:00:00.000Z',
    createdByName: 'An',
    damageCount: 2,
    containerVisitId: 'cv-1',
    containerNumber: 'MSCU1234567',
  };
  assert.deepEqual(mapEirRow(record), record);
});

test('mapEirRow falls back on unknown or missing values', () => {
  const row = mapEirRow({ id: 'e-2', eirType: 'X', conditionCode: 'Y', sealStatus: 'Z' });
  assert.equal(row.eirType, 'GATE_IN');
  assert.equal(row.conditionCode, 'SOUND');
  assert.equal(row.sealStatus, 'NOT_APPLICABLE');
  assert.equal(row.containerNumber, null);
  assert.equal(row.createdByName, null);
  assert.equal(row.damageCount, 0);
});
