import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ALL_TABS,
  HIDDEN_TABS,
  MODULES,
  TAB_LABELS,
  moduleOf,
  moduleTarget,
  visibleModules,
  visibleTabs,
  type NavTabId,
} from './navigation-modules';
import { isKnownAppPath } from './navigation';
import { canAccessWebTab } from './services/permissions';

const EXPECTED_TABS: NavTabId[] = [
  'dashboard',
  'work-queue',
  'manifests',
  'containers',
  'movement-orders',
  'truck-visits',
  'gate-in',
  'eir',
  'trouble-gate',
  'gate-scheduling',
  'yard',
  'repair',
  'billing',
  'release-orders',
  'depot-orders',
  'gate-pass',
  'edi',
  'handovers',
  'partner-clients',
  'partner-api-logs',
  'customer-portal',
  'master-data',
  'users-roles',
  'settings',
  'reports',
  'admin',
  'activity',
];

test('the 8 modules follow spec §13.1 in order', () => {
  assert.deepEqual(
    MODULES.map((navModule) => [navModule.id, navModule.label, [...navModule.tabs]]),
    [
      ['overview', 'Tổng quan', ['dashboard', 'work-queue', 'reports']],
      ['orders', 'Lệnh', ['manifests', 'release-orders', 'depot-orders', 'movement-orders']],
      ['gate', 'Cổng', ['gate-scheduling', 'truck-visits', 'gate-in', 'eir', 'trouble-gate', 'gate-pass']],
      ['yard', 'Bãi', ['yard', 'containers']],
      ['mnr', 'M&R', ['repair']],
      ['finance', 'Tài chính', ['billing']],
      ['edi-partners', 'EDI & Đối tác', ['edi', 'handovers', 'partner-clients', 'partner-api-logs', 'customer-portal']],
      ['admin', 'Quản trị', ['master-data', 'users-roles', 'settings', 'activity', 'admin']],
    ],
  );
});

test('each of the 27 tabs belongs to exactly one module', () => {
  assert.equal(EXPECTED_TABS.length, 27);
  assert.equal(ALL_TABS.length, 27);
  assert.deepEqual([...ALL_TABS].sort(), [...EXPECTED_TABS].sort());
  for (const tab of EXPECTED_TABS) {
    const owners = MODULES.filter((navModule) => navModule.tabs.includes(tab));
    assert.equal(owners.length, 1, `${tab} must belong to exactly one module`);
    assert.equal(moduleOf(tab).id, owners[0].id, `${tab} moduleOf`);
  }
});

test('every tab keeps a label, a URL and a permission rule', () => {
  for (const tab of ALL_TABS) {
    assert.ok(TAB_LABELS[tab].trim().length > 0, `${tab} label`);
    assert.equal(isKnownAppPath(`/app/${tab}`), true, `${tab} url`);
    assert.equal(canAccessWebTab({ permissionCodes: ['*'] }, tab), true, `${tab} permission rule`);
  }
  assert.equal(TAB_LABELS['work-queue'], 'Danh sách công việc');
  assert.equal(TAB_LABELS['gate-pass'], 'Xuất cổng');
  assert.equal(TAB_LABELS.handovers, 'Bàn giao vận chuyển');
  assert.equal(TAB_LABELS.activity, 'Nhật ký kiểm toán');
});

test('admin is a routable alias inside Quản trị that is never shown as a tab', () => {
  assert.equal(moduleOf('admin').id, 'admin');
  assert.equal(HIDDEN_TABS.has('admin'), true);
  const adminModule = MODULES.find((navModule) => navModule.id === 'admin');
  assert.ok(adminModule);
  assert.deepEqual(visibleTabs(adminModule, { permissionCodes: ['*'] }), [
    'master-data',
    'users-roles',
    'settings',
    'activity',
  ]);
});

test('modules without an accessible visible tab are hidden', () => {
  const gateUser = { permissionCodes: ['container.read', 'gate_in.create'] };
  assert.deepEqual(visibleModules(gateUser).map((navModule) => navModule.id), ['overview', 'gate', 'yard']);
  // reports.read opens `reports` (Tổng quan) and the hidden `admin` alias: Quản trị stays hidden.
  assert.deepEqual(visibleModules({ permissionCodes: ['reports.read'] }).map((navModule) => navModule.id), ['overview']);
  assert.deepEqual(
    visibleModules({ permissionCodes: ['*'] }).map((navModule) => navModule.id),
    MODULES.map((navModule) => navModule.id),
  );
});

test('picking a module opens its first accessible tab; picking the current module stays put', () => {
  const gateUser = { permissionCodes: ['container.read', 'gate_in.create', 'truck_visit.read'] };
  assert.equal(moduleTarget('gate', 'dashboard', gateUser), 'truck-visits');
  assert.equal(moduleTarget('yard', 'dashboard', gateUser), 'containers');
  assert.equal(moduleTarget('gate', 'trouble-gate', gateUser), null);
  assert.equal(moduleTarget('finance', 'dashboard', gateUser), null);
  assert.equal(moduleTarget('overview', 'containers', { permissionCodes: ['*'] }), 'dashboard');
});

test('gate-in is a routable alias inside Cổng that is never shown as a tab', () => {
  assert.ok(HIDDEN_TABS.has('gate-in'));
  assert.equal(moduleOf('gate-in').id, 'gate');
  const gate = MODULES.find((navModule) => navModule.id === 'gate');
  assert.ok(gate, 'gate module exists');
  assert.deepEqual(visibleTabs(gate, { permissionCodes: ['*'] }), [
    'gate-scheduling',
    'truck-visits',
    'eir',
    'trouble-gate',
    'gate-pass',
  ]);
});
