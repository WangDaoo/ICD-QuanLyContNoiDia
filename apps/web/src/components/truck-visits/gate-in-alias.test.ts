// apps/web/src/components/truck-visits/gate-in-alias.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_IN_ALIAS_NOT_FOUND, gateInAliasTarget } from './gate-in-alias';

const containerVisit = { id: 'cv-1', container: { containerNumber: ' mscu1234567 ' } };

test('picks the arrived GATE_IN truck even when a GATE_OUT truck is listed first', () => {
  assert.deepEqual(
    gateInAliasTarget('cv-1', {
      containerVisit,
      eligibleTruckVisits: [
        { id: 'out', visitType: 'GATE_OUT', status: 'IN_PROGRESS' },
        { id: 'in', visitType: 'GATE_IN', status: 'ARRIVED' },
      ],
    }),
    { visitId: 'cv-1', containerNumber: 'MSCU1234567', status: 'ARRIVED', hasTruck: true },
  );
});

test('opens the IN_PROGRESS tab when the truck is already unloading', () => {
  assert.equal(
    gateInAliasTarget('cv-1', {
      containerVisit,
      eligibleTruckVisits: [{ id: 'in', visitType: 'GATE_IN', status: 'IN_PROGRESS' }],
    })?.status,
    'IN_PROGRESS',
  );
});

test('without an eligible truck it still filters the ARRIVED tab by the container', () => {
  assert.deepEqual(gateInAliasTarget('cv-1', { containerVisit, eligibleTruckVisits: [] }), {
    visitId: 'cv-1',
    containerNumber: 'MSCU1234567',
    status: 'ARRIVED',
    hasTruck: false,
  });
});

test('returns null when the context has no container number', () => {
  assert.equal(gateInAliasTarget('cv-1', { containerVisit: { id: 'cv-1' }, eligibleTruckVisits: [] }), null);
});

test('not-found message', () => {
  assert.equal(GATE_IN_ALIAS_NOT_FOUND, 'Container chưa gắn với chuyến xe đã đến cổng.');
});
