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

// Pure customer accounts only see the customer-facing tabs, whatever permissions an admin granted.
const customer = {
  roleCodes: ['AGENT'],
  consigneeId: 'c-1',
  permissionCodes: ['container.read', 'manifest.read', 'gate_pass.create', 'handover.read', 'portal.read', 'release_order.read'],
};
assert.equal(canAccessWebTab(customer, 'customer-portal'), true);
assert.equal(canAccessWebTab(customer, 'release-orders'), true);
assert.equal(canAccessWebTab(customer, 'dashboard'), true);
assert.equal(canAccessWebTab(customer, 'containers'), false);
assert.equal(canAccessWebTab(customer, 'manifests'), false);
assert.equal(canAccessWebTab(customer, 'gate-pass'), false);
assert.equal(canAccessWebTab(customer, 'handovers'), false);
assert.equal(canAccessWebTab(customer, 'work-queue'), false);
// Customer tabs still need their permission.
assert.equal(canAccessWebTab({ ...customer, permissionCodes: [] }, 'customer-portal'), false);
// Mixed internal + customer accounts keep the staff tabs.
assert.equal(canAccessWebTab({ ...customer, roleCodes: ['AGENT', 'OPERATOR'] }, 'containers'), true);
// An unlinked customer only gets the portal (which explains how to get linked);
// release-orders would just fail with CUSTOMER_SCOPE_NOT_CONFIGURED.
const unlinkedCustomer = { ...customer, consigneeId: null };
assert.equal(canAccessWebTab(unlinkedCustomer, 'customer-portal'), true);
assert.equal(canAccessWebTab(unlinkedCustomer, 'dashboard'), true);
assert.equal(canAccessWebTab(unlinkedCustomer, 'release-orders'), false);
// Staff never need a consignee link.
assert.equal(canAccessWebTab({ roleCodes: ['OPERATOR'], permissionCodes: ['release_order.read'] }, 'release-orders'), true);
