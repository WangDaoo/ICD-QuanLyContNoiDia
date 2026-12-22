import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapLiveCollections } from './live-view.mapper';

// GET /movement-orders has no order number column, so every screen derives the same short code from the id.
test('movement orders in the live view use the same short code as the movement order list', () => {
  const [order] = mapLiveCollections(
    {
      movementOrders: [
        {
          id: '873febfb-b078-4413-b06c-0b912d7fa6fb',
          containerVisitId: 'cv-1',
          status: 'AUTHORIZED',
          createdAt: '2026-12-22T00:00:00.000Z',
        },
      ],
    },
    'ADMIN',
  ).movementOrders;
  assert.equal(order?.orderCode, '873FEBFB');
});
