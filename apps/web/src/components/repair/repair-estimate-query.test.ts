import assert from 'node:assert/strict';
import { test } from 'node:test';
import { repairEstimateQuery } from './repair-estimate-query';

test('the repair list asks only for the container visit the user came from', () => {
  assert.deepEqual(repairEstimateQuery({ page: 1, statusTab: 'ALL', visitId: 'cv-1' }), {
    page: 1,
    pageSize: 20,
    containerVisitId: 'cv-1',
  });
});

test('the repair list asks for every visit when no container is in focus', () => {
  assert.deepEqual(repairEstimateQuery({ page: 2, statusTab: 'SUBMITTED' }), {
    page: 2,
    pageSize: 20,
    status: 'SUBMITTED',
  });
});

test('the in-progress tab filters by work order status, not estimate status', () => {
  assert.deepEqual(repairEstimateQuery({ page: 1, statusTab: 'IN_PROGRESS', visitId: 'cv-1' }), {
    page: 1,
    pageSize: 20,
    workOrderStatus: 'IN_PROGRESS',
    containerVisitId: 'cv-1',
  });
});
