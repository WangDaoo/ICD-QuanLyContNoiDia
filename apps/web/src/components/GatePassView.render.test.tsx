// apps/web/src/components/GatePassView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { GatePassView } from './GatePassView';

function render(permissionCodes: string[]): string {
  const context = {
    currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes },
    containerVisits: [],
    scanGatePass: async () => ({ success: false, message: 'not called during SSR' }),
    scanAndGateOut: async () => ({ success: false, message: 'not called during SSR' }),
    cancelGatePass: async () => ({ success: false, message: 'not called during SSR' }),
    createGatePass: async () => ({ success: false, message: 'not called during SSR' }),
    checkReadiness: async () => {
      throw new Error('not called during SSR');
    },
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <GatePassView onNavigate={() => undefined} />
    </AppContext.Provider>,
  );
}

const scanInput = (html: string): string => html.match(/<input[^>]*id="gate-pass-scan-input"[^>]*>/)?.[0] ?? '';

/** Extract text content from the StatusTabs group (<div role="group">...</div>). */
const tabsGroup = (html: string): string => html.match(/<div[^>]*role="group"[^>]*>[\s\S]*?<\/div>/)?.[0] ?? '';

/** Collect the text of all <th ...> elements. */
const thText = (html: string): string => (html.match(/<th\b[^>]*>[\s\S]*?<\/th>/g) ?? []).join(' ');

test('gate pass page has the scan bar on top of the shared table frame', () => {
  const html = render(['container.read', 'gate_pass.create', 'gate_pass.use']);
  assert.ok(html.includes('Xuất cổng'), 'heading');
  assert.ok(html.includes('Xuất CSV'), 'export button');
  assert.ok(html.includes('Cấp phiếu</button>'), 'issue button');
  assert.ok(html.includes('Tra cứu phiếu ra cổng'), 'scan title');
  assert.ok(scanInput(html) !== '', 'scan input present');
  assert.ok(html.includes('aria-describedby='), 'scan input described');
  assert.ok(html.includes('type="submit"'), 'scan button submit type');
  assert.ok(html.includes('Quét mã'), 'scan button');
  assert.ok(html.indexOf('Tra cứu phiếu ra cổng') < html.indexOf('Danh sách phiếu ra cổng'), 'scan bar first');
  const tabs = tabsGroup(html);
  for (const tab of ['Còn hiệu lực', 'Đã dùng', 'Hết hạn', 'Đã huỷ', 'Tất cả']) {
    assert.ok(tabs.includes(tab), `tab: ${tab}`);
  }
  assert.ok(html.includes('Danh sách phiếu ra cổng'), 'table caption');
  const headers = thText(html);
  for (const header of ['Mã phiếu', 'Container', 'Biển số', 'Người nhận', 'Người cấp', 'Cấp lúc', 'Dùng lúc', 'Trạng thái']) {
    assert.ok(headers.includes(header), `header: ${header}`);
  }
  assert.ok(!scanInput(html).includes('disabled'), 'scan input enabled');
});

test('users without a gate pass permission see the forbidden message only', () => {
  const html = render(['container.read']);
  assert.ok(html.includes('Không có quyền truy cập.'));
  assert.ok(!html.includes('Danh sách phiếu ra cổng'));
});

test('gate staff with gate_pass.use only can scan but not issue', () => {
  const html = render(['container.read', 'gate_pass.use']);
  assert.ok(html.includes('Danh sách phiếu ra cổng'));
  assert.ok(!html.includes('Cấp phiếu</button>'), 'no issue button');
  assert.ok(scanInput(html) !== '', 'scan input present');
  assert.ok(!scanInput(html).includes('disabled'), 'scan input enabled');
});

test('issuers without gate_pass.use cannot scan', () => {
  const html = render(['container.read', 'gate_pass.create']);
  assert.ok(html.includes('Cấp phiếu</button>'));
  assert.ok(scanInput(html) !== '', 'scan input present');
  assert.ok(scanInput(html).includes('disabled=""'), 'scan input disabled');
  assert.ok(html.includes('Tài khoản chưa có quyền quét phiếu ra cổng.'));
});
