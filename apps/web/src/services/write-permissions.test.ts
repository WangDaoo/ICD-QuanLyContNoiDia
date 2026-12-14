import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requiredWritePermission } from './write-permissions';

test('trouble-case write routes need the matching permission', () => {
  assert.equal(requiredWritePermission('/trouble-cases/case-1/override', 'POST'), 'trouble_gate.override');
  assert.equal(requiredWritePermission('/trouble-cases/case-1/recheck', 'POST'), 'container.update');
  assert.equal(requiredWritePermission('/truck-appointments', 'POST'), 'truck_appointment.manage');
});
