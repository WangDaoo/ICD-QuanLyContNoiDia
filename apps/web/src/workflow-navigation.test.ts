import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeDestination, taskDestination } from './navigation';
import { mapContainerVisitDto } from './services/mappers/icd-view.mapper';
import { mapLiveCollections } from './services/mappers/live-view.mapper';

test('stage and visitId context keys are serialized into the URL', () => {
  assert.equal(makeDestination('containers', undefined, { stage: 'DAMAGED' }), '/app/containers?stage=DAMAGED');
  assert.equal(makeDestination('trouble-gate', undefined, { visitId: 'v1' }), '/app/trouble-gate?visitId=v1');
});

test('TROUBLE_CASE task opens the trouble gate for its visit', () => {
  const destination = taskDestination({
    id: 't1',
    taskType: 'TROUBLE_CASE',
    containerVisitId: 'v1',
  } as unknown as Parameters<typeof taskDestination>[0]);
  assert.equal(destination.tab, 'trouble-gate');
  assert.equal(destination.context?.visitId, 'v1');
});

test('live work queue keeps TROUBLE_CASE tasks for managers', () => {
  const collections = mapLiveCollections(
    {
      workQueue: [
        {
          id: 't1',
          type: 'TROUBLE_CASE',
          entityType: 'TROUBLE_CASE',
          entityId: 'case-1',
          metadata: { containerVisitId: 'v1' },
        },
      ],
    } as unknown as Parameters<typeof mapLiveCollections>[0],
    'ADMIN',
  );
  const task = collections.workQueue[0];
  assert.ok(task);
  assert.equal(task.taskType, 'TROUBLE_CASE');
  assert.equal(task.containerVisitId, 'v1');
  assert.deepEqual(task.assignedRoles, ['MANAGER', 'ADMIN']);
});

test('container list rows carry workflow stage and open trouble flag', () => {
  const visit = mapContainerVisitDto({ freeDays: 0, workflowStage: 'UNDER_REPAIR', hasOpenTroubleCase: true });
  assert.equal(visit.workflowStage, 'UNDER_REPAIR');
  assert.equal(visit.hasOpenTroubleCase, true);
  const cancelled = mapContainerVisitDto({ freeDays: 0, workflowStage: 'CANCELLED' });
  assert.equal(cancelled.workflowStage, null);
  assert.equal(cancelled.hasOpenTroubleCase, false);
});
