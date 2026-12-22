// apps/web/src/components/truck-visits/follow-tab.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tabToFollow } from './follow-tab';

test('switches to the tab that now holds the trip', () => {
  assert.equal(tabToFollow('ARRIVED', 'SCHEDULED'), 'SCHEDULED');
  assert.equal(tabToFollow('SCHEDULED', 'ARRIVED'), 'ARRIVED');
});

test('stays put when the current tab already shows the trip', () => {
  assert.equal(tabToFollow('ARRIVED', 'ARRIVED'), null);
  assert.equal(tabToFollow('', 'ARRIVED'), null, '"Tất cả" shows every status');
});
