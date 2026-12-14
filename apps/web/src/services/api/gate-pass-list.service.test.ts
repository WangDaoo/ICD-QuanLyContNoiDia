// apps/web/src/services/api/gate-pass-list.service.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QR_TOKEN_MISSING, fetchGatePassQrToken, qrTokenFrom } from './gate-pass-list.service';

test('reads the QR token from a bare or a wrapped body', () => {
  assert.equal(qrTokenFrom({ qrToken: 'signed.token' }), 'signed.token');
  assert.equal(qrTokenFrom({ data: { qrToken: 'signed.token' } }), 'signed.token');
});

test('a body without a token is an error, never an empty QR', () => {
  for (const body of [{}, { qrToken: '' }, { data: null }, null, 'oops', { qrToken: 123 }]) {
    assert.throws(() => qrTokenFrom(body), { message: QR_TOKEN_MISSING });
  }
});

test('fetchGatePassQrToken rejects (not throws) for a blank id', async () => {
  await assert.rejects(fetchGatePassQrToken('  '), { message: QR_TOKEN_MISSING });
});
