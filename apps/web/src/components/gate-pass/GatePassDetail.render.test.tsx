// apps/web/src/components/gate-pass/GatePassDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '@icd/api-client';
import { TABLE_FORBIDDEN, TABLE_LOAD_ERROR } from '../data-table/table-query';
import { gatePassStatusMessage } from '../../lib/gate-pass';
import { QR_TOKEN_MISSING } from '../../services/api/gate-pass-list.service';
import type { GatePassRow } from '../../services/mappers/gate-pass-row.mapper';
import { GatePassDetail, buildQrError } from './GatePassDetail';

const NOW = Date.parse('2026-12-12T10:00:00.000Z');
const row: GatePassRow = {
  id: 'gp-1',
  code: 'GP-2026-0001',
  status: 'ACTIVE',
  containerVisitId: 'visit-1',
  containerNumber: 'MSCU1234567',
  containerSize: 'SIZE_40',
  containerType: 'DRY',
  vehiclePlate: '51C-12345',
  receiverName: 'Nguyễn An',
  receiverIdNumber: '079000000001',
  issuedByName: 'Trần Gate',
  issuedAt: '2026-12-12T01:00:00.000Z',
  expiresAt: '2026-12-13T01:00:00.000Z',
  usedAt: '',
};

function render(props: Partial<React.ComponentProps<typeof GatePassDetail>> = {}): string {
  return renderToStaticMarkup(
    <GatePassDetail row={row} canViewQr now={NOW} onClose={() => undefined} {...props} />,
  );
}

test('the drawer shows every field of the pass and starts loading its QR', () => {
  const html = render();
  assert.ok(html.includes('Phiếu GP-2026-0001'), 'title');
  for (const text of [
    'Mã phiếu',
    'MSCU1234567',
    '40 DRY',
    '51C-12345',
    'Nguyễn An',
    '079000000001',
    'Trần Gate',
    '12/12/2026 08:00',
    '13/12/2026 08:00',
    'Còn hiệu lực',
    gatePassStatusMessage('ACTIVE'),
    'Đang tải mã QR…',
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.match(html, /<button[^>]*disabled=""[^>]*>In<\/button>/, 'print waits for the QR');
  assert.ok(!html.includes('Xác nhận ra cổng'), 'no gate-out without a scan');
});

test('without QR access the drawer explains why and offers no print button', () => {
  const html = render({ canViewQr: false });
  assert.ok(html.includes('QR chỉ hiển thị với phiếu còn hiệu lực và tài khoản có quyền phát hành.'));
  assert.ok(!html.includes('Đang tải mã QR…'));
  assert.ok(!/>In<\/button>/.test(html));
});

test('an ACTIVE pass past its expiry shows the expired status badge, not "Còn hiệu lực"', () => {
  const html = render({ row: { ...row, expiresAt: '2026-12-12T09:00:00.000Z' }, canViewQr: false });
  // The status badge renders in a rose-colored span; "Hết hạn" as a field *label* is coincidental.
  assert.match(html, /font-semibold text-rose-600[^>]*>Hết hạn/);
  assert.ok(html.includes(gatePassStatusMessage('EXPIRED')));
  assert.ok(!html.includes('Còn hiệu lực'));
});

test('the scanned pass gets a gate-out button in the drawer footer', () => {
  const html = render({ onGateOut: () => undefined });
  assert.ok(html.includes('Xác nhận ra cổng'));
});

// --- buildQrError unit tests ---

test('buildQrError: 409 ApiError is non-retryable and shows the server message', () => {
  const err = buildQrError(
    new ApiError('server', 409, { error: { message: 'Phiếu ra cổng không còn hiệu lực.' } }),
  );
  assert.equal(err.retryable, false);
  assert.equal(err.message, 'Phiếu ra cổng không còn hiệu lực.');
});

test('buildQrError: network error is retryable', () => {
  const err = buildQrError(new Error('Network Error'));
  assert.equal(err.retryable, true);
  assert.equal(err.message, TABLE_LOAD_ERROR);
});

test('buildQrError: 403 is retryable and shows the forbidden message', () => {
  const err = buildQrError(new ApiError('Forbidden', 403));
  assert.equal(err.retryable, true);
  assert.equal(err.message, TABLE_FORBIDDEN);
});

test('buildQrError: QR_TOKEN_MISSING is retryable and shows its own message', () => {
  const err = buildQrError(new Error(QR_TOKEN_MISSING));
  assert.equal(err.retryable, true);
  assert.equal(err.message, QR_TOKEN_MISSING);
});

test('an unscanned pass tells gate staff to scan it before the truck leaves', () => {
  const html = render({ needsScan: true });
  assert.ok(html.includes('Muốn cho xe ra: đóng ngăn này rồi quét mã QR của phiếu ở ô &quot;Tra cứu phiếu ra cổng&quot;.'), html);
});

test('the scan hint stays away once the pass is scanned, used or expired', () => {
  assert.ok(!render({ needsScan: true, onGateOut: () => undefined }).includes('quét mã QR của phiếu'), 'scanned');
  assert.ok(!render({ needsScan: true, row: { ...row, status: 'USED' } }).includes('quét mã QR của phiếu'), 'used');
  assert.ok(!render({ needsScan: true, now: Date.parse('2026-12-14T00:00:00.000Z') }).includes('quét mã QR của phiếu'), 'expired');
  assert.ok(!render().includes('quét mã QR của phiếu'), 'no permission to scan');
});
