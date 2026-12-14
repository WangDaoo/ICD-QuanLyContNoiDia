import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeDestination, parseDestination, isKnownAppPath } from './navigation';
test('destinations preserve distinct business entity ids and valid tab', () => {
  assert.equal(makeDestination('handovers', 'handover-1'), '/app/handovers?handoverId=handover-1');
  assert.equal(makeDestination('truck-visits', 'visit-1'), '/app/truck-visits?visitId=visit-1&action=create');
  assert.equal(makeDestination('gate-pass', undefined, { gatePassId: 'pass-1' }), '/app/gate-pass?gatePassId=pass-1');
  assert.deepEqual(parseDestination('/app/gate-pass', '?gatePassId=pass-1'), { tab: 'gate-pass', context: { gatePassId: 'pass-1' } });
  assert.equal(parseDestination('/app/unknown', '').tab, 'dashboard');
});
test('unsafe context and unrecognized query are not accepted', () => {
  assert.equal(parseDestination('/app/containers', '?visitId=' + 'a'.repeat(129) + '&jwt=secret').context.visitId, undefined);
  assert.equal(makeDestination('containers', 'visit?x=1'), '/app/containers?visitId=visit%3Fx%3D1');
});
test('isKnownAppPath recognises root and all known app tabs, rejects unknown paths', () => {
  assert.equal(isKnownAppPath('/'), true, 'root');
  assert.equal(isKnownAppPath('/app/dashboard'), true, 'dashboard');
  assert.equal(isKnownAppPath('/app/billing'), true, 'billing');
  assert.equal(isKnownAppPath('/app/users-roles'), true, 'users-roles');
  assert.equal(isKnownAppPath('/app/gate-pass'), true, 'gate-pass');
  assert.equal(isKnownAppPath('/app/khong-ton-tai'), false, 'unknown segment');
  assert.equal(isKnownAppPath('/foo'), false, 'unknown root path');
  assert.equal(isKnownAppPath('/app/unknown'), false, 'unknown app segment');
  assert.equal(isKnownAppPath('/app/'), false, 'trailing slash only');
  assert.equal(isKnownAppPath('/foo/billing'), false, 'known tab under a foreign prefix');
  assert.equal(isKnownAppPath('/app/billing/extra'), false, 'unsupported nested path');
  assert.equal(isKnownAppPath('/app/billing/'), true, 'trailing slash on a known tab');
});

import { taskDestination } from './navigation';
import type { WorkQueueTask } from './types';
import { mapLiveCollections } from './services/mappers/live-view.mapper';

test('yard queue rows preserve operation and responsibility across the URL', () => {
  for (const entityType of ['IN_YARD_BOOKING', 'YARD_MOVEMENT', 'CONTAINER_INSPECTION']) {
    const task = mapLiveCollections({ workQueue: [{ id: 'q', type: 'YARD_OPERATIONS', entityType, entityId: 'op1', metadata: {containerVisitId: 'v1'} }] }, 'ADMIN').workQueue[0]!;
    assert.deepEqual(task.assignedRoles, ['OPERATOR', 'YARD_STAFF']);
    const dest = taskDestination(task);
    const url = new URL(makeDestination(dest.tab, undefined, dest.context), 'http://test');
    assert.deepEqual(parseDestination(url.pathname, url.search), {tab: 'yard', context: {visitId: 'v1', operationId: 'op1', operationType: entityType}});
  }
  const assign = taskDestination({taskType: 'YARD_ASSIGN', containerVisitId:'v1'} as WorkQueueTask);
  assert.deepEqual(assign.context, {visitId:'v1'});
});

test('web urgency filters preserve the four ordered API bands', () => {
  const workQueue = ['OVERDUE','CRITICAL','HIGH','NORMAL'].map((urgency,id)=>({id:String(id),type:'YARD_ASSIGN',urgency}));
  assert.deepEqual(mapLiveCollections({workQueue},'ADMIN').workQueue.map(row=>row.urgency),['OVERDUE','HIGH','MEDIUM','NORMAL']);
});

test('gate-out hands the container number to the gate-pass table filter', () => {
  assert.equal(
    makeDestination('gate-pass', undefined, { containerNumber: 'MSCU1234567' }),
    '/app/gate-pass?containerNumber=MSCU1234567',
  );
  assert.deepEqual(parseDestination('/app/gate-pass', '?containerNumber=MSCU1234567').context, {});
});

test('opening a truck visit from an appointment filters by visit code on every status', () => {
  assert.equal(
    makeDestination('truck-visits', undefined, { visitCode: 'TV-0001', status: 'ALL' }),
    '/app/truck-visits?visitCode=TV-0001&status=ALL',
  );
  assert.deepEqual(parseDestination('/app/truck-visits', '?visitCode=TV-0001&status=ALL').context, {});
});

test('EIR links carry the container number as the table filter (spec §2.3)', () => {
  assert.equal(makeDestination('eir', 'MSCU1234567'), '/app/eir?containerNumber=MSCU1234567');
  // The EIR table reads the filter from the URL itself; the shell context stays empty.
  assert.deepEqual(parseDestination('/app/eir', '?containerNumber=MSCU1234567'), { tab: 'eir', context: {} });
  assert.equal(makeDestination('trouble-gate', 'cv-1'), '/app/trouble-gate?visitId=cv-1');
});
