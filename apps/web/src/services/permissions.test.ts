import assert from 'node:assert/strict';
import { canAccessWebTab, canOverrideTroubleCase } from './permissions';
assert.equal(canAccessWebTab({ permissionCodes: ['container.read'] }, 'containers'), true);
assert.equal(canAccessWebTab({ permissionCodes: ['container.read'] }, 'users-roles'), false);
assert.equal(canAccessWebTab({ permissionCodes: [], role: 'ADMIN' }, 'yard'), false);
assert.equal(canAccessWebTab({ permissionCodes: ['gate_pass.use'] }, 'gate-pass'), true);

// `/app/gate-in` lists truck visits (truck_visit.read) and loads the gate-in context (gate_in.create).
assert.equal(canAccessWebTab({ permissionCodes: ['gate_in.create'] }, 'gate-in'), false);
assert.equal(canAccessWebTab({ permissionCodes: ['truck_visit.read'] }, 'gate-in'), false);
assert.equal(canAccessWebTab({ permissionCodes: ['gate_in.create', 'truck_visit.read'] }, 'gate-in'), true);
assert.equal(canAccessWebTab({ permissionCodes: ['*'] }, 'gate-in'), true);

assert.equal(canOverrideTroubleCase({ permissionCodes: ['trouble_gate.override'] }), true);
assert.equal(canOverrideTroubleCase({ permissionCodes: ['container.update'] }), false);
assert.equal(canOverrideTroubleCase({ permissionCodes: ['*'] }), true);
assert.equal(canOverrideTroubleCase({}), false);
