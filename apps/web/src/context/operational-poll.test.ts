import assert from 'node:assert/strict';
import test from 'node:test';
import { pollAllowed, resourcesForPoll } from './operational-poll';

test('only visible online idle pages refresh and keep finance on its own cadence', () => {
  assert.equal(pollAllowed(true, true, false, false), true);
  for (const inputs of [
    [false, true, false, false],
    [true, false, false, false],
    [true, true, true, false],
    [true, true, false, true],
  ] as const)
    assert.equal(pollAllowed(inputs[0], inputs[1], inputs[2], inputs[3]), false);
  assert.deepEqual(resourcesForPoll('work-queue', true), ['notifications', 'workQueue']);
  assert.ok(resourcesForPoll('dashboard', false).includes('containerVisits'));
  assert.ok(!resourcesForPoll('dashboard', false).includes('invoices'));
  assert.ok(resourcesForPoll('dashboard', true).includes('invoices'));
  assert.ok(resourcesForPoll('handovers', false).includes('handovers'));
});
