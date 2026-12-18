import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requiredWritePermission } from './write-permissions';

test('trouble-case write routes need the matching permission', () => {
  assert.equal(requiredWritePermission('/trouble-cases/case-1/override', 'POST'), 'trouble_gate.override');
  assert.equal(requiredWritePermission('/trouble-cases/case-1/recheck', 'POST'), 'container.update');
  assert.equal(requiredWritePermission('/truck-appointments', 'POST'), 'truck_appointment.manage');
});

test('order and work-instruction transitions use the PUT method and permission the API declares', () => {
  assert.equal(requiredWritePermission('/release-orders/ro-1/authorize', 'PUT'), 'release_order.authorize');
  assert.equal(requiredWritePermission('/release-orders/ro-1/cancel', 'PUT'), 'release_order.authorize');
  assert.equal(requiredWritePermission('/depot-orders/do-1/activate', 'PUT'), 'depot_order.manage');
  assert.equal(requiredWritePermission('/truck-appointments/ta-1/confirm', 'PUT'), 'truck_appointment.manage');
  assert.equal(requiredWritePermission('/work-instructions/wi-1/start', 'PUT'), 'work_instruction.execute');
  assert.equal(requiredWritePermission('/work-instructions/wi-1/complete', 'PUT'), 'work_instruction.execute');
});

test('the same transitions sent as POST are not known write routes', () => {
  for (const path of [
    '/release-orders/ro-1/authorize',
    '/release-orders/ro-1/cancel',
    '/depot-orders/do-1/activate',
    '/truck-appointments/ta-1/confirm',
    '/work-instructions/wi-1/start',
    '/work-instructions/wi-1/complete',
  ]) {
    assert.equal(requiredWritePermission(path, 'POST'), undefined, path);
  }
});

test('routes the API does not expose are not known write routes', () => {
  const missing: Array<[string, string]> = [
    ['PATCH', '/eir/eir-1'],
    ['POST', '/eir/eir-1/damages'],
    ['PATCH', '/repair-estimates/re-1'],
    ['PATCH', '/release-orders/ro-1'],
    ['PATCH', '/depot-orders/do-1'],
    ['PATCH', '/truck-appointments/ta-1'],
    ['POST', '/truck-appointments/ta-1/cancel'],
    ['PATCH', '/edi-templates/tpl-1'],
    ['PATCH', '/work-instructions/wi-1'],
    ['POST', '/admin/master-data/vessels'],
    ['PATCH', '/admin/master-data/vessels/v-1'],
  ];
  for (const [method, path] of missing) {
    assert.equal(requiredWritePermission(path, method), undefined, `${method} ${path}`);
  }
});

test('master-data entities keep their explicit write routes', () => {
  for (const entity of ['shipping-lines', 'consignees', 'clearing-agents', 'transporters']) {
    assert.equal(requiredWritePermission(`/admin/master-data/${entity}`, 'POST'), 'master_data.manage', entity);
    assert.equal(requiredWritePermission(`/admin/master-data/${entity}/id-1`, 'PATCH'), 'master_data.manage', entity);
    assert.equal(requiredWritePermission(`/admin/master-data/${entity}/id-1/activate`, 'POST'), 'master_data.manage', entity);
    assert.equal(requiredWritePermission(`/admin/master-data/${entity}/id-1/deactivate`, 'POST'), 'master_data.manage', entity);
  }
});
