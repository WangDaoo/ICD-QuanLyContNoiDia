import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapTroubleGateRow } from './trouble-gate-row.mapper';

const openCase = {
  id: 'tc-1',
  containerVisitId: 'cv-1',
  stage: 'GATE_IN',
  checkpointCode: 'OPERATIONAL_HOLD',
  overridable: false,
  status: 'OPEN',
  openedAt: '2026-12-01T01:00:00.000Z',
};

test('maps a trouble-gate row from the API', () => {
  const row = mapTroubleGateRow({
    id: 'cv-1',
    container: { containerNumber: 'MSCU1234567' },
    priorityFlag: true,
    troubleGateAt: '2026-12-01T01:00:00.000Z',
    truckVisitLinks: [
      { truckVisit: { visitCode: 'TV-001', vehiclePlate: '51C-12345', transporter: { name: 'Vận tải B' } } },
      { truckVisit: { visitCode: 'TV-002', vehiclePlate: '51C-12345', transporter: { name: 'Vận tải B' } } },
    ],
    operationalHolds: [{ holdType: 'CUSTOMS' }, { holdType: 'CUSTOMS' }, { holdType: 'WEIRD' }],
    openCases: [openCase, { ...openCase, id: 'tc-2', status: 'RESOLVED' }],
  });
  assert.equal(row.containerNumber, 'MSCU1234567');
  assert.equal(row.priorityFlag, true);
  assert.equal(row.troubleGateAt, '2026-12-01T01:00:00.000Z');
  assert.deepEqual(row.truckVisitCodes, ['TV-001', 'TV-002']);
  assert.deepEqual(row.plates, ['51C-12345']);
  assert.deepEqual(row.transporterNames, ['Vận tải B']);
  assert.deepEqual(row.holds, ['CUSTOMS', 'OTHER']);
  assert.deepEqual(
    row.openCases.map((item) => [item.id, item.checkpointCode, item.overridable]),
    [['tc-1', 'OPERATIONAL_HOLD', false]],
  );
});

test('fills the gaps when the API leaves fields out', () => {
  const row = mapTroubleGateRow({ id: 'abcdef12-3456', troubleGateAt: '2026-12-01T01:00:00.000Z' });
  assert.equal(row.containerNumber, 'abcdef12');
  assert.equal(row.priorityFlag, false);
  assert.deepEqual([row.truckVisitCodes, row.plates, row.transporterNames, row.holds, row.openCases], [[], [], [], [], []]);
});
