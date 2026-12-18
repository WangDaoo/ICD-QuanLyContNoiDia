import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearRepairVisitTarget, repairEstimateQuery } from './repair-estimate-query';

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

function viewQuery(view: string, search: string) {
  const replaced: string[] = [];
  return { replaced, value: { view, search, replaceSearch: (next: string) => replaced.push(next) } };
}

test('showing every estimate drops the container from the M&R address but keeps the estimate target', () => {
  const query = viewQuery('repair', '?visitId=cv-1&estimateId=est-1');
  clearRepairVisitTarget(query.value);
  assert.deepEqual(query.replaced, ['estimateId=est-1']);
});

test('the M&R address is left alone when it names no container', () => {
  const query = viewQuery('repair', '?estimateId=est-1');
  clearRepairVisitTarget(query.value);
  assert.deepEqual(query.replaced, []);
});

test('another screen\'s address is never rewritten from M&R', () => {
  const query = viewQuery('containers', '?visitId=cv-1');
  clearRepairVisitTarget(query.value);
  clearRepairVisitTarget(undefined);
  assert.deepEqual(query.replaced, []);
});
