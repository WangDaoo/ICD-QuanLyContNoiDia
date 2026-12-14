import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeNavBadges, moduleBadgeCount } from './navigation-badges';
import { MODULES, type ModuleId } from './navigation-modules';

const input = {
  workQueue: [{}, {}, {}],
  handovers: [{ status: 'PARTNER_CONFIRMED' }, { status: 'PARTNER_CONFIRMED' }, { status: 'DRAFT' }],
  holds: [
    { status: 'ACTIVE', containerVisitId: 'v1' },
    { status: 'ACTIVE', containerVisitId: 'v2' },
    { status: 'RELEASED', containerVisitId: 'v3' },
  ],
  containerVisits: [
    { id: 'v1', state: 'IN_YARD' },
    { id: 'v2', state: 'GATED_OUT' },
    { id: 'v3', state: 'IN_YARD' },
  ],
};

const moduleById = (id: ModuleId) => {
  const navModule = MODULES.find((candidate) => candidate.id === id);
  assert.ok(navModule, id);
  return navModule;
};

test('tab badges keep the Sidebar texts and colours', () => {
  assert.deepEqual(computeNavBadges(input), {
    'work-queue': { count: 3, text: '3', className: 'bg-rose-700 text-white' },
    containers: { count: 1, text: '1 HOLD', className: 'bg-amber-600 text-white' },
    handovers: { count: 2, text: '2 chờ duyệt', className: 'bg-amber-500 text-white' },
  });
});

test('no badge when nothing is pending', () => {
  assert.deepEqual(computeNavBadges({ workQueue: [], handovers: [], holds: [], containerVisits: [] }), {});
});

test('a module badge adds up the badges of the tabs the user can see', () => {
  const badges = computeNavBadges(input);
  const everything = { permissionCodes: ['*'] };
  assert.equal(moduleBadgeCount(moduleById('overview'), badges, everything), 3);
  assert.equal(moduleBadgeCount(moduleById('yard'), badges, everything), 1);
  assert.equal(moduleBadgeCount(moduleById('edi-partners'), badges, everything), 2);
  assert.equal(moduleBadgeCount(moduleById('finance'), badges, everything), 0);
  assert.equal(moduleBadgeCount(moduleById('overview'), badges, { permissionCodes: [] }), 0);
});
