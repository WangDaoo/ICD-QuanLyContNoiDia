import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContainerState } from '../../types';
import { findIssuableVisit, issuableVisits } from './find-issuable-visit';

const visit = (id: string, containerNumber: string, state: ContainerState) => ({ id, containerNumber, state });
const visits = [
  visit('v-old', 'MSCU1234567', 'EXITED'),
  visit('v-now', 'MSCU1234567', 'IN_YARD'),
  visit('v-strip', 'TGHU7654321', 'IN_STRIPPING'),
  visit('v-auth', 'CAIU1111111', 'AUTHORIZED'),
  visit('v-insp', 'ABCU2222222', 'UNDER_INSPECTION'),
];

test('only containers the old view allowed are offered, sorted by number', () => {
  assert.deepEqual(
    issuableVisits(visits).map((item) => item.id),
    ['v-insp', 'v-now', 'v-strip'],
  );
});

test('the typed number is trimmed and upper-cased, and the eligible visit wins', () => {
  assert.deepEqual(findIssuableVisit(visits, '  mscu1234567 '), { visit: visits[1], message: '' });
});

test('spaces and hyphens inside the number are ignored', () => {
  assert.deepEqual(findIssuableVisit(visits, 'MSCU 123456-7'), { visit: visits[1], message: '' });
});

test('an empty input is not an error yet', () => {
  assert.deepEqual(findIssuableVisit(visits, '   '), { visit: null, message: '' });
});

test('an unknown number returns a not-found message', () => {
  assert.deepEqual(findIssuableVisit(visits, 'zzzu0000000'), {
    visit: null,
    message: 'Không tìm thấy container ZZZU0000000 trong bãi.',
  });
});

test('AUTHORIZED container: not yet in yard message', () => {
  assert.deepEqual(findIssuableVisit(visits, 'CAIU1111111'), {
    visit: null,
    message: 'Container CAIU1111111 chưa vào bãi.',
  });
});

test('PENDING container: not yet in yard message', () => {
  const withPending = [visit('v-pend', 'PENU0000001', 'PENDING')];
  assert.deepEqual(findIssuableVisit(withPending, 'PENU0000001'), {
    visit: null,
    message: 'Container PENU0000001 chưa vào bãi.',
  });
});

test('GATE_PASS_ISSUED container: already has a valid gate pass', () => {
  const withIssued = [visit('v-gpi', 'TRIU9999999', 'GATE_PASS_ISSUED')];
  assert.deepEqual(findIssuableVisit(withIssued, 'TRIU9999999'), {
    visit: null,
    message: 'Container TRIU9999999 đã có phiếu ra cổng còn hiệu lực.',
  });
});

test('EXITED container: already left the yard', () => {
  // v-old is EXITED but v-now is IN_YARD — eligible visit wins
  assert.deepEqual(findIssuableVisit(visits, 'MSCU1234567'), { visit: visits[1], message: '' });

  // standalone EXITED container with no eligible counterpart
  const withExited = [visit('v-exit', 'BMOU8888888', 'EXITED')];
  assert.deepEqual(findIssuableVisit(withExited, 'BMOU8888888'), {
    visit: null,
    message: 'Container BMOU8888888 đã ra khỏi bãi.',
  });
});

test('other non-issuable state falls back to generic message', () => {
  // CANCELLED is a valid ContainerState not covered by the specific cases
  const withCancelled = [visit('v-can', 'CANU0000001', 'CANCELLED')];
  assert.deepEqual(findIssuableVisit(withCancelled, 'CANU0000001'), {
    visit: null,
    message: 'Container CANU0000001 không ở trạng thái trong bãi nên chưa thể cấp phiếu ra cổng.',
  });
});
