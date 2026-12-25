// apps/web/src/components/HandoversView.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import { HandoversView } from './HandoversView';

const PARTNER_ID = '0b9c2f6e-1111-4222-8333-444455556666';
const handover = {
  id: 'ho-1',
  transportCode: 'VC-0001',
  containerVisitId: 'visit-1',
  containerNumber: 'MSCU1234565',
  containerType: '20DC',
  partnerClientId: PARTNER_ID,
  partnerCode: 'ABC-TRANS',
  partnerName: 'Vận tải ABC',
  warehouseId: 'wh-1',
  warehouseName: 'Kho 3',
  warehouseAddress: 'Thủ Đức',
  status: 'READY_FOR_HANDOVER',
  confirmations: [
    { id: 'c-1', handoverId: 'ho-1', confirmationType: 'PARTNER_ACCEPTED', confirmedAt: '2026-12-25T03:00:00.000Z', actor: 'ABC' },
  ],
};
const visits = [
  { id: 'visit-1', containerNumber: 'MSCU1234565', consigneeName: 'Cty A', state: 'EXITED' },
  { id: 'visit-2', containerNumber: 'TGHU7654321', consigneeName: 'Cty B', state: 'EXITED' },
  { id: 'visit-3', containerNumber: 'GLDU5739201', consigneeName: 'Cty C', state: 'IN_YARD' },
];

function render(
  props: Partial<React.ComponentProps<typeof HandoversView>> = {},
  permissionCodes = ['handover.read', 'handover.create'],
  handovers: unknown[] = [handover],
): string {
  const context = {
    currentUser: { id: 'u-1', name: 'Ops', role: 'ADMIN', permissionCodes },
    handovers,
    resourceStatus: { handovers: 'ready', containerVisits: 'ready', handoverPartnerOptions: 'ready' },
    detailStatus: { handovers: { 'ho-1': 'ready' } },
    isLoading: false,
    refreshData: async () => undefined,
    partnerClients: [],
    handoverPartnerOptions: [],
    warehouses: [{ id: 'wh-1', name: 'Kho 3' }],
    containerVisits: visits,
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <HandoversView onNavigate={() => undefined} {...props} />
    </AppContext.Provider>,
  );
}

test('the partner is identified by its code, never by the internal id', () => {
  const html = render();
  assert.ok(html.includes('ABC-TRANS'), 'partner code');
  assert.ok(!html.includes(PARTNER_ID), 'no internal id on screen');
});

test('confirmations and the next step are shown in Vietnamese', () => {
  const html = render();
  assert.doesNotMatch(html, />\s*PARTNER_ACCEPTED\s*</, 'no raw confirmation code');
  assert.ok(html.includes('Đối tác đã nhận lệnh'), 'confirmation label');
});

test('waiting for the partner is explained beside the status, not in the narrow button column', () => {
  const html = render();
  const bar = html.slice(html.indexOf('Trạng thái bàn giao:'), html.indexOf('Lịch sử bàn giao'));
  assert.match(bar, /^Trạng thái bàn giao:<\/div><div[^>]*>[^<]*&quot;Tải lại dữ liệu&quot;[^<]*<\/div>/);
  assert.doesNotMatch(bar, /<p[ >]/, 'no second sentence competes with the text for width');
});

test('arriving with a container opens the handover of that container', () => {
  const other = { ...handover, id: 'ho-0', transportCode: 'VC-0000', containerVisitId: 'visit-2', containerNumber: 'TGHU7654321' };
  const html = render({ targetVisitId: 'visit-1' }, undefined, [other, handover]);
  assert.match(html, /<h3[^>]*>VC-0001<\/h3>/);
});

test('a container without a handover offers to create one, never another container\'s handover', () => {
  const html = render({ targetVisitId: 'visit-2' });
  assert.doesNotMatch(html, /<h3[^>]*>VC-0001<\/h3>/);
  assert.ok(html.includes('Container TGHU7654321 chưa có lệnh bàn giao.'), 'says which container');
  assert.ok(html.includes('Tạo lệnh bàn giao cho container này'), 'offers to create it');
});

test('the offer to create is only for users who may create, and only once the container has left', () => {
  const offer = 'Tạo lệnh bàn giao cho container này';
  assert.ok(!render({ targetVisitId: 'visit-2' }, ['handover.read']).includes(offer), 'read-only user');
  const inYard = render({ targetVisitId: 'visit-3' });
  assert.ok(!inYard.includes(offer), 'still in the yard');
  assert.ok(inYard.includes('Container GLDU5739201 chưa ra cổng nên chưa thể bàn giao.'), 'says why');
});

test('a container that cannot be found is not reported as having no handover', () => {
  const html = render({ targetVisitId: 'visit-9' });
  assert.ok(!html.includes('chưa có lệnh bàn giao'), html);
  assert.ok(html.includes('Không tìm thấy container được yêu cầu.'));
});

test('the gate pass row takes its container along to the handover screen', () => {
  const view = readFileSync(new URL('./GatePassView.tsx', import.meta.url), 'utf8');
  assert.match(view, /onNavigate\('handovers', undefined, \{ visitId: row\.containerVisitId \}\)/);
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /<HandoversView [^>]*targetVisitId=\{target\.visitId\}/);
});

test('a container that cannot be handed over yet is information, not an alert', () => {
  const pane = (html: string, text: string) => html.slice(0, html.indexOf(text)).match(/role="(\w+)"(?!.*role=)/)?.[1];
  assert.equal(pane(render({ targetVisitId: 'visit-3' }), 'chưa ra cổng nên'), 'status');
  assert.equal(pane(render({ targetVisitId: 'visit-2' }, ['handover.read']), 'chưa có lệnh bàn giao'), 'status');
  assert.equal(pane(render({ targetVisitId: 'visit-9' }), 'Không tìm thấy container'), 'alert');
});
