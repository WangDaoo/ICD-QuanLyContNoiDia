import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movementOrderSummary } from './movement-orders-table';

test('the container detail badge shows the order code and a Vietnamese status', () => {
  assert.equal(movementOrderSummary({ orderCode: '873FEBFB', status: 'AUTHORIZED' }), '873FEBFB · Đã duyệt');
  assert.equal(movementOrderSummary({ orderCode: 'ABCD1234', status: 'DRAFT' }), 'ABCD1234 · Nháp');
});
