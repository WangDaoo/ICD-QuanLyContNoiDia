// apps/web/src/components/gate-pass/gate-pass-print.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatePassRow } from '../../services/mappers/gate-pass-row.mapper';
import { escapeHtml, gatePassPrintHtml, printGatePass } from './gate-pass-print';

const row: GatePassRow = {
  id: 'gp-1',
  code: 'GP-2026-0001',
  status: 'ACTIVE',
  containerVisitId: 'visit-1',
  containerNumber: 'MSCU1234567',
  containerSize: 'SIZE_40',
  containerType: 'DRY',
  vehiclePlate: '51C-12345',
  receiverName: 'Nguyễn <An> & "Bình"',
  receiverIdNumber: '079000000001',
  issuedByName: 'Trần Gate',
  issuedAt: '2026-12-12T01:00:00.000Z',
  expiresAt: '2026-12-13T01:00:00.000Z',
  usedAt: '',
};
const SVG = '<svg viewBox="0 0 21 21"><path d="M0 0h1v1H0z"/></svg>';
const XSS = '<img src=x onerror=1>';

test('escapeHtml escapes the five HTML special characters', () => {
  assert.equal(escapeHtml(`<b>"A" & 'B'</b>`), '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;');
});

test('the print page escapes every API value and embeds the QR SVG as is', () => {
  const html = gatePassPrintHtml(row, SVG);
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('<html lang="vi">'));
  assert.ok(html.includes('<title>Phiếu ra cổng GP-2026-0001</title>'));
  assert.ok(html.includes(SVG), 'qr svg');
  assert.ok(html.includes('Nguyễn &lt;An&gt; &amp; &quot;Bình&quot;'), 'escaped receiver');
  assert.ok(!html.includes('<An>'), 'raw receiver');
  for (const text of ['MSCU1234567', '40 DRY', '51C-12345', '079000000001', '12/12/2026 08:00', '13/12/2026 08:00']) {
    assert.ok(html.includes(text), text);
  }
});

test('the CSP meta is the first element in <head>', () => {
  const html = gatePassPrintHtml(row, SVG);
  assert.ok(html.includes("content=\"default-src 'none'; style-src 'unsafe-inline'\""), 'CSP present');
  const headPos = html.indexOf('<head>');
  const cspPos = html.indexOf('<meta http-equiv="Content-Security-Policy"');
  assert.ok(cspPos > headPos, 'CSP after head tag');
  const charsetPos = html.indexOf('<meta charset=');
  assert.ok(cspPos < charsetPos, 'CSP before charset');
});

test('every string field is XSS-escaped', () => {
  const xssRow: GatePassRow = {
    ...row,
    code: `CODE${XSS}`,
    containerNumber: `CN${XSS}`,
    vehiclePlate: `PLATE${XSS}`,
    receiverName: `NAME${XSS}`,
    receiverIdNumber: `ID${XSS}`,
  };
  const html = gatePassPrintHtml(xssRow, SVG);
  assert.ok(!html.includes('<img'), 'no raw <img> tag in output');
});

test('printing reports a blocked popup', () => {
  const holder = globalThis as { window?: unknown };
  const original = holder.window;
  holder.window = { open: () => null };
  try {
    assert.equal(printGatePass(row, SVG), false);
  } finally {
    holder.window = original;
  }
});

test('printing writes the page into the popup and opens the print dialog in order', () => {
  const holder = globalThis as { window?: unknown };
  const original = holder.window;
  const callLog: string[] = [];
  const popup = {
    closed: false,
    opener: {} as unknown,
    document: {
      open: () => callLog.push('open'),
      write: (html: string) => callLog.push(`write:${html.length}`),
      close: () => callLog.push('close'),
    },
    focus: () => callLog.push('focus'),
    print: () => callLog.push('print'),
    addEventListener: (_event: string, _handler: () => void) => undefined,
  };
  holder.window = { open: () => popup };
  try {
    assert.equal(printGatePass(row, SVG), true);
  } finally {
    holder.window = original;
  }
  assert.equal(popup.opener, null);
  assert.deepEqual(callLog, ['open', `write:${gatePassPrintHtml(row, SVG).length}`, 'close', 'focus', 'print']);
});
