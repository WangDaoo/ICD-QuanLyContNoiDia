const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load } = require('./improvement-harness.cjs');

function storage(memory = new Map()) {
  return { getItem: async key => memory.get(key) ?? null, setItem: async (key, value) => { memory.set(key, value); }, removeItem: async key => { memory.delete(key); }, getAllKeys: async () => [...memory.keys()], multiRemove: async keys => { keys.forEach(key => memory.delete(key)); } };
}
function fixture() {
  const shared = storage();
  const tab = () => {
    const session = storage();
    const profiles = load('src/storage/read-cache-store.ts', {
      '@react-native-async-storage/async-storage': { __esModule: true, default: shared },
      './profile-marker': { profileMarkerStorage: session, profileSessionScope: user => user.sessionId },
    });
    return { ...profiles, session };
  };
  return { tab, shared };
}
const user = (id, icdId = 'site-1', sessionId = 'session-' + id) => ({ id, icdId, sessionId, roleCodes: ['GATE_STAFF'], permissionCodes: ['container.read'] });

for (const site of ['site-1', 'site-2']) test(`Expo Web tabs restore their own profile when the other tab uses ${site}`, async () => {
  const { tab } = fixture(); const a = tab(), b = tab();
  await a.rememberProfile(user('A')); await b.rememberProfile(user('B', site));
  assert.equal((await a.restoreCachedProfile())?.id, 'A');
  assert.equal((await b.restoreCachedProfile())?.id, 'B');
  await a.clearCachedSession(user('A'));
  assert.equal(await a.restoreCachedProfile(), null);
  assert.equal((await b.restoreCachedProfile())?.id, 'B');
});

test('same-account tabs bind cached profile and cleanup to their own session', async () => {
  const { tab } = fixture(); const a = tab(), b = tab();
  const first = user('A', 'site-1', 'session-1'), second = user('A', 'site-1', 'session-2');
  await a.rememberProfile(first); await b.rememberProfile(second);
  assert.equal((await a.restoreCachedProfile())?.sessionId, 'session-1');
  await a.clearCachedSession(first);
  assert.equal((await b.restoreCachedProfile())?.sessionId, 'session-2');
});

test('a new tab cannot adopt the origin-wide active profile without a tab identity marker', async () => {
  const { tab } = fixture(); const a = tab();
  await a.rememberProfile(user('A'));
  assert.equal(await tab().restoreCachedProfile(), null);
});

test('the real Web marker restores only the identity bound to the tokens still held by this tab', async () => {
  const previous = globalThis.sessionStorage;
  const values = new Map();
  globalThis.sessionStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  const token = (sub, sid) => 'fixture.' + Buffer.from(JSON.stringify({ sub, sid })).toString('base64url') + '.signature';
  try {
    const { authStorage } = load('src/storage/auth.storage.web.ts');
    const profiles = load('src/storage/read-cache-store.ts', {
      '@react-native-async-storage/async-storage': { __esModule: true, default: storage() },
      './profile-marker': load('src/storage/profile-marker.web.ts'),
    });
    await authStorage.setTokens(token('A', 'session-A'), token('A', 'session-A'));
    await profiles.rememberProfile(user('A'));
    assert.equal((await profiles.restoreCachedProfile())?.id, 'A');
    await authStorage.setTokens(token('B', 'session-B'), token('B', 'session-B'));
    assert.equal(await profiles.restoreCachedProfile(), null, 'old marker cannot survive credential replacement');
    await authStorage.setTokens(token('A', 'another-session'), token('A', 'another-session'));
    assert.equal(await profiles.restoreCachedProfile(), null, 'same-account tokens from another session cannot adopt old cache');
    await authStorage.setTokens('', token('A', 'session-A'));
    assert.equal((await profiles.restoreCachedProfile())?.id, 'A', 'refresh-only restore keeps the correct identity');
    await authStorage.clear();
    assert.equal(await profiles.restoreCachedProfile(), null, 'no credentials cannot adopt a previous cached identity');
  } finally {
    if (previous === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = previous;
  }
});
