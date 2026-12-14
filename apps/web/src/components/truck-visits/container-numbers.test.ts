// apps/web/src/components/truck-visits/container-numbers.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTAINER_PREVIEW_LIMIT, containerNumbersLabel, resolveContainerIds } from './container-numbers';

test('shows at most two numbers, then a +n counter', () => {
  assert.equal(CONTAINER_PREVIEW_LIMIT, 2);
  assert.equal(containerNumbersLabel([]), '—');
  assert.equal(containerNumbersLabel(['A']), 'A');
  assert.equal(containerNumbersLabel(['A', 'B']), 'A, B');
  assert.equal(containerNumbersLabel(['A', 'B', 'C', 'D']), 'A, B +2');
  assert.equal(containerNumbersLabel(['A', 'B'], 1), 'A +1');
});

const visits = [
  { id: 'cv-1', containerNumber: 'MSCU1234567' },
  { id: 'cv-2', containerNumber: 'AAAU1111111' },
  { id: 'cv-3', containerNumber: 'BBBU2222222' },
];

test('resolveContainerIds: exact match returns ids and no missing', () => {
  const result = resolveContainerIds(['MSCU1234567', 'AAAU1111111'], visits);
  assert.deepEqual(result.ids, ['cv-1', 'cv-2']);
  assert.deepEqual(result.missing, []);
});

test('resolveContainerIds: case- and whitespace-insensitive match', () => {
  const result = resolveContainerIds(['  mscu1234567  ', 'aaau1111111'], visits);
  assert.deepEqual(result.ids, ['cv-1', 'cv-2']);
  assert.deepEqual(result.missing, []);
});

test('resolveContainerIds: missing numbers reported in input order', () => {
  const result = resolveContainerIds(['MSCU1234567', 'ZZZZ9999999', 'AAAU1111111', 'XXXX0000000'], visits);
  assert.deepEqual(result.ids, ['cv-1', 'cv-2']);
  assert.deepEqual(result.missing, ['ZZZZ9999999', 'XXXX0000000']);
});

test('resolveContainerIds: empty input returns empty ids and no missing', () => {
  const result = resolveContainerIds([], visits);
  assert.deepEqual(result.ids, []);
  assert.deepEqual(result.missing, []);
});
