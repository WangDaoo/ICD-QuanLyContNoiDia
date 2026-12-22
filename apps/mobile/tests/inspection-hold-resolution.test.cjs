const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load, screenFixture, nodes, text } = require('./improvement-harness.cjs');
const record = { id: 'i1', containerVisitId: 'v1', status: 'COMPLETED', result: 'HOLD', inspectionType: 'CUSTOMS', notes: 'Original HOLD reason', containerVisit: { container: { containerNumber: 'CSQU3054383' } } };
const resolution = { resolvedAt: '2026-12-03T03:00:00Z', resolvedById: 'operator-1', reason: 'Documents checked' };
async function fixture(options = {}) {
  let current = { ...record, ...options.record }, reads = 0, readinessReads = 0; const writes = [];
  const f = screenFixture('src/features/yard/screens/YardOperationDetailScreen.tsx', {
    '@react-navigation/native': { useNavigation: () => ({ goBack() {} }), useRoute: () => ({ params: { operationId: 'i1', visitId: 'v1', operationType: 'INSPECTION' } }) },
    '../../auth/hooks/useAuth': { useAuth: () => ({ user: { id: 'operator-1', permissionCodes: options.permissions || ['yard.read', 'yard.inspect', 'container.read'] } }) },
    '../api/yard.api': { yardApi: { getOperation: async () => { reads++; return current; }, resolveInspectionHold: async (...args) => { writes.push(args); if (options.reject) { current = { ...current, holdResolution: resolution }; throw new Error('HOLD already resolved'); } current = { ...current, holdResolution: resolution }; return current; } } },
    '../../containers/api/container.api': { containerApi: { readiness: async () => { readinessReads++; return { ready: false, blockers: ['BILLING_UNPAID'] }; } } },
  }, 'YardOperationDetailScreen');
  const child = f.render().type; f.renderChild(child); await f.settleChild(child);
  return { render: () => f.renderChild(child), settle: () => f.settleChild(child), writes, get reads() { return reads; }, get readinessReads() { return readinessReads; } };
}
const resolveButton = tree => nodes(tree, n => n.type === 'PrimaryButton' && n.props.title === 'Giải tỏa HOLD')[0];
const dialog = tree => nodes(tree, n => n.type === 'ActionDialog')[0];

test('completed HOLD is resolved through a reason and explicit dialog then reloads authoritative state/readiness', async () => {
  const f = await fixture(); assert.ok(resolveButton(f.render()));
  resolveButton(f.render()).props.onPress();
  let tree = f.render(); assert.match(dialog(tree).props.message, /CSQU3054383/); assert.equal(f.writes.length, 0);
  dialog(tree).props.onConfirm(); await f.settle(); assert.equal(f.writes.length, 0); assert.match(text(f.render()), /lý do/i);
  nodes(f.render(), n => n.type === 'Field' && n.props.label === 'Lý do giải tỏa HOLD*')[0].props.onChangeText('  Documents checked  ');
  dialog(f.render()).props.onConfirm(); tree = await f.settle();
  assert.deepEqual(f.writes, [['i1', 'Documents checked']]); assert.ok(f.reads >= 2); assert.equal(f.readinessReads, 1);
  assert.ok(!resolveButton(tree)); assert.match(text(tree), /Đã giải tỏa/); assert.match(text(tree), /BILLING_UNPAID/);
  assert.ok(nodes(tree, n => n.type === 'DetailRow' && n.props.value === 'Documents checked').length);
});

for (const options of [{ permissions: ['yard.read'] }, { record: { result: 'PASS' } }, { record: { status: 'IN_PROGRESS' } }, { record: { holdResolution: resolution } }, { record: { id: 'another', containerVisitId: 'another-visit' } }]) test('no resolution action for unauthorized or ineligible inspection ' + JSON.stringify(options), async () => {
  const f = await fixture(options); assert.ok(!resolveButton(f.render()));
});

test('duplicate backend resolution reloads the record and prevents a second command', async () => {
  const f = await fixture({ reject: true }); assert.ok(resolveButton(f.render())); resolveButton(f.render()).props.onPress();
  nodes(f.render(), n => n.type === 'Field' && n.props.label === 'Lý do giải tỏa HOLD*')[0].props.onChangeText('Checked');
  dialog(f.render()).props.onConfirm(); const tree = await f.settle();
  assert.equal(f.writes.length, 1); assert.ok(f.reads >= 2); assert.match(text(tree), /HOLD already resolved/);
  assert.ok(!resolveButton(tree)); assert.ok(!dialog(tree)?.props.onConfirm);
});

test('mobile API uses the dedicated resolution command and preserves historical HOLD', async () => {
  const calls = [];
  const { yardApi } = load('src/features/yard/api/yard.api.ts', { '../../../services/api/api-client': { apiClient: { post: async (...args) => { calls.push(args); return { ...record, holdResolution: resolution }; } } } });
  assert.equal(typeof yardApi.resolveInspectionHold, 'function');
  const response = await yardApi.resolveInspectionHold('i1', 'Documents checked');
  assert.deepEqual(calls, [['/inspections/i1/resolve-hold', { reason: 'Documents checked' }]]); assert.equal(response.result, 'HOLD');
});

test('resolved HOLD display and map preserve history without claiming the container is currently blocked', () => {
  const { getInspectionDisplay } = load('src/features/yard/inspection-display.ts');
  const resolved = { ...record, holdResolution: resolution };
  const display = getInspectionDisplay(resolved);
  assert.match(display.resultLabel, /HOLD.*đã giải tỏa/i); assert.notEqual(display.variant, 'danger');
  const { getYardSlotAppearance } = load('src/features/yard/api/yard-map.ts');
  const appearance = getYardSlotAppearance({ id: 's1', status: 'OCCUPIED', yardBlock: { blockCode: 'A' }, currentContainer: { containerVisitId: 'v1' } }, [], [resolved]);
  assert.equal(appearance.key, 'occupied'); assert.equal(appearance.inspections[0].result, 'HOLD');
});

const resolverRow = tree => nodes(tree, n => n.type === 'DetailRow' && n.props.label === 'Người xử lý')[0];
test('resolved HOLD names the resolver instead of the raw user id', async () => {
  const f = await fixture({ record: { holdResolution: { ...resolution, resolvedById: '6bace353-173e-4366-bd19-1738062535e4', resolvedByName: 'Điều độ bãi' } } });
  const tree = f.render();
  assert.equal(resolverRow(tree).props.value, 'Điều độ bãi');
  assert.doesNotMatch(text(tree), /6bace353/);
});

test('resolved HOLD without a resolver name never falls back to the raw user id', async () => {
  const f = await fixture({ record: { holdResolution: { ...resolution, resolvedById: '6bace353-173e-4366-bd19-1738062535e4', resolvedByName: null } } });
  const tree = f.render();
  assert.equal(resolverRow(tree).props.value, 'Không rõ');
  assert.doesNotMatch(text(tree), /6bace353/);
});
