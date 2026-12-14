import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import {
  GatePassIssueDrawer,
  GatePassReceiverFields,
  buildIssuePayload,
  issuedNotice,
} from './GatePassIssueDrawer';

const containerVisits = [
  { id: 'v-1', containerNumber: 'MSCU1234567', state: 'IN_YARD', consigneeName: 'Công ty A', currentLocation: 'A1-01-01' },
  { id: 'v-2', containerNumber: 'CAIU1111111', state: 'AUTHORIZED', consigneeName: 'Công ty B', currentLocation: '' },
];

function makeContext(userOverride: Partial<{ permissionCodes: string[] }> = {}): AppContextType {
  return {
    currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes: ['gate_pass.create'], ...userOverride },
    containerVisits,
    checkReadiness: async () => {
      throw new Error('not called during SSR');
    },
    createGatePass: async () => ({ success: false, message: 'not called during SSR' }),
  } as unknown as AppContextType;
}

function renderDrawer(
  props: Partial<React.ComponentProps<typeof GatePassIssueDrawer>> = {},
  userOverride: Partial<{ permissionCodes: string[] }> = {},
): string {
  return renderToStaticMarkup(
    <AppContext.Provider value={makeContext(userOverride)}>
      <GatePassIssueDrawer onClose={() => undefined} onIssued={() => undefined} {...props} />
    </AppContext.Provider>,
  );
}

test('the drawer asks for a container number and suggests only containers in the yard', () => {
  const html = renderDrawer();
  assert.ok(html.includes('Cấp phiếu ra cổng'), 'title');
  assert.ok(html.includes('Số container*'), 'container label');
  assert.match(html, /id="gate-pass-issue-container"[^>]*list="gate-pass-issuable-containers"|list="gate-pass-issuable-containers"[^>]*id="gate-pass-issue-container"/);
  assert.ok(html.includes('value="MSCU1234567"'), 'suggestion');
  assert.ok(!html.includes('value="CAIU1111111"'), 'not in yard');
  assert.ok(html.includes('Chưa có kết quả kiểm tra. Chọn container để kiểm tra điều kiện.'), 'readiness notice');
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""[^>]*>Phát hành &amp; Sinh mã QR<\/button>/);
  assert.ok(!html.includes('gate-pass-receiver-vehicle-plate'), 'receiver form waits for readiness');
});

test('a target visit pre-fills its container number and shows the derived checking label', () => {
  const html = renderDrawer({ initialVisitId: 'v-1' });
  assert.match(html, /id="gate-pass-issue-container"[^>]*value="MSCU1234567"|value="MSCU1234567"[^>]*id="gate-pass-issue-container"/);
  assert.ok(html.includes('Đang kiểm tra điều kiện ra cổng…'));
});

test('a container not yet in the yard (AUTHORIZED) shows the per-state reason', () => {
  const html = renderDrawer({ initialContainerNumber: 'caiu1111111' });
  assert.ok(html.includes('Container CAIU1111111 chưa vào bãi.'));
});

test('submit is disabled when the user lacks gate_pass.create', () => {
  const html = renderDrawer({}, { permissionCodes: [] });
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/);
});

test('receiver fields keep the old ids, labels and limits, and are all required', () => {
  const html = renderToStaticMarkup(
    <GatePassReceiverFields
      values={{ vehiclePlate: '51c-12345', receiverName: 'Nguyễn An', receiverIdNumber: '079000000001' }}
      onChange={() => undefined}
      fieldProps={() => ({ 'aria-invalid': false, 'aria-describedby': undefined })}
    />,
  );
  for (const [id, label, maxLength] of [
    ['gate-pass-receiver-vehicle-plate', 'Biển số xe nhận hàng', 50],
    ['gate-pass-receiver-name', 'Tên tài xế / Người nhận', 100],
    ['gate-pass-receiver-cccd', 'Số CMND / CCCD', 50],
  ] as const) {
    assert.ok(html.includes(`for="${id}"`), `${id} label`);
    assert.ok(html.includes(`${label}*`), label);
    const input = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0] ?? '';
    assert.ok(input.includes('required=""'), `${id} required`);
    assert.ok(input.includes(`maxLength="${maxLength}"`) || input.includes(`maxlength="${maxLength}"`), `${id} max`);
    assert.ok(input.includes(`aria-label="${label}"`), `${id} aria-label`);
  }
});

test('buildIssuePayload trims and upper-cases the plate', () => {
  const payload = buildIssuePayload('v-1', {
    vehiclePlate: '  51b-12345  ',
    receiverName: '  Nguyễn An  ',
    receiverIdNumber: '  079000000001  ',
  });
  assert.equal(payload.visitId, 'v-1');
  assert.equal(payload.vehiclePlate, '51B-12345');
  assert.equal(payload.receiverName, 'Nguyễn An');
  assert.equal(payload.receiverIdNumber, '079000000001');
});

test('issuedNotice uses gate pass code when present, appends refresh warning when needed', () => {
  const gatePass = { id: 'gp-1', code: 'GP-001', containerVisitId: 'v-1', containerNumber: 'MSCU1234567', consigneeName: '', issuedAt: '', expiresAt: '', status: 'ACTIVE' as const, vehiclePlate: '', receiverName: '', receiverIdNumber: '', qrToken: '' };

  assert.equal(
    issuedNotice({ gatePass, message: 'server msg', refreshStatus: 'refreshed' }, 'MSCU1234567'),
    'Đã cấp phiếu GP-001 cho container MSCU1234567.',
  );

  assert.equal(
    issuedNotice({ gatePass, message: 'refresh failed msg', refreshStatus: 'failed' }, 'MSCU1234567'),
    'Đã cấp phiếu GP-001 cho container MSCU1234567. refresh failed msg',
  );

  assert.equal(
    issuedNotice({ gatePass: undefined, message: 'fallback msg', refreshStatus: 'refreshed' }, 'MSCU1234567'),
    'fallback msg',
  );
});
