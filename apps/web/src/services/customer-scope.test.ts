import assert from 'node:assert/strict';
import { isExternalOnly, portalScope } from './customer-scope';

// Pure customer accounts: CONSIGNEE/AGENT without any internal role.
assert.equal(isExternalOnly({ roleCodes: ['CONSIGNEE'] }), true);
assert.equal(isExternalOnly({ roleCodes: ['AGENT'] }), true);
assert.equal(isExternalOnly({ roleCodes: ['AGENT', 'OPERATOR'] }), false);
assert.equal(isExternalOnly({ roleCodes: ['GATE_STAFF'] }), false);
assert.equal(isExternalOnly({}), false);
assert.equal(isExternalOnly(null), false);

// The customer portal is locked to the account's own consignee for any customer role.
assert.deepEqual(portalScope({ roleCodes: ['CONSIGNEE'], consigneeId: 'c-1' }), { kind: 'customer', consigneeId: 'c-1' });
assert.deepEqual(portalScope({ roleCodes: ['AGENT', 'OPERATOR'], consigneeId: 'c-2' }), { kind: 'customer', consigneeId: 'c-2' });
// A customer account without a linked consignee cannot use the portal at all.
assert.deepEqual(portalScope({ roleCodes: ['AGENT'] }), { kind: 'unlinked' });
assert.deepEqual(portalScope({ roleCodes: ['CONSIGNEE'], consigneeId: '' }), { kind: 'unlinked' });
// Staff look up any consignee.
assert.deepEqual(portalScope({ roleCodes: ['OPERATOR'] }), { kind: 'staff' });
assert.deepEqual(portalScope({ roleCodes: ['ADMIN'], consigneeId: 'c-3' }), { kind: 'staff' });
