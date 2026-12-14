// apps/web/src/components/truck-visits/GateInDrawer.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';
import { formatVietnamDateTime } from '../../lib/time';
import type { CheckpointFailure } from '../../services/workflow';
import type { GateInBlockInfo, GateInDraft } from './gate-in-form';
import { toGateInPayload } from './gate-in-form';
import { GateInDrawer, GateInBlockView } from './GateInDrawer';
import type { GateInBlock } from './GateInDrawer';

const truck: TruckVisitRow = {
  id: 'tv-1',
  visitCode: 'TV-001',
  visitType: 'GATE_IN',
  status: 'ARRIVED',
  vehiclePlate: '51C-12345',
  trailerPlate: '51R-00001',
  driverName: 'Nguyễn Văn A',
  driverPhone: '0900000000',
  transporterId: '',
  transporterName: '',
  gateLane: 'L1',
  appointmentAt: null,
  arrivedAt: '2026-12-12T01:05:00.000Z',
  completedAt: null,
  containers: [
    { containerVisitId: 'cv-1', containerNumber: 'AAAU1111111', sequenceNo: 1 },
    { containerVisitId: 'cv-2', containerNumber: 'BBBU2222222', sequenceNo: 2 },
  ],
};

const context = {
  currentUser: { id: 'gate', name: 'Gate', role: 'GATE', permissionCodes: ['gate_in.create'] },
  gateInContainer: async () => ({ success: true, message: '' }),
} as unknown as AppContextType;

test('the drawer shows the truck and one loading block per container in sequence order', () => {
  const html = renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <GateInDrawer truckVisit={truck} onClose={() => {}} onReceived={() => {}} />
    </AppContext.Provider>,
  );
  assert.ok(html.includes('Gate-in chuyến TV-001'));
  assert.ok(html.includes('51C-12345'));
  assert.ok(html.includes('51R-00001'));
  const first = html.indexOf('Đang tải AAAU1111111…');
  const second = html.indexOf('Đang tải BBBU2222222…');
  assert.ok(first >= 0 && second > first, 'blocks follow sequenceNo order');
  assert.doesNotMatch(html, /Xếp vị trí bãi/);
});

// ---- GateInBlockView unit tests ----

const baseInfo: GateInBlockInfo = {
  containerVisitId: 'cv-1',
  containerNumber: 'AAAU1111111',
  sizeLabel: "40' DRY",
  consigneeName: 'Consignee A',
  hblNumber: 'HBL001',
  expectedSeal: 'SEAL123',
  declaredWeightKg: '5000',
  alreadyReceived: false,
  receivedAt: null,
};

const baseDraft: GateInDraft = { seal: 'SEAL123', weight: '5000', notes: '' };

const sampleFailure: CheckpointFailure = {
  stage: 'GATE_IN',
  message: 'Bị chặn tại chốt Vào cổng',
  failures: [
    { code: 'OPERATIONAL_HOLD', message: 'Container đang bị giữ (hold)', overridable: false, troubleCaseId: null },
  ],
};

test('GateInBlockView – error block: role=alert with containerNumber and message', () => {
  const block: GateInBlock = { kind: 'error', message: 'Không tìm thấy dữ liệu.' };
  const html = renderToStaticMarkup(
    <GateInBlockView
      containerNumber="AAAU1111111"
      block={block}
      showTroubleGateLink={false}
    />,
  );
  assert.ok(html.includes('role="alert"'), 'has role=alert');
  assert.ok(html.includes('AAAU1111111: Không tìm thấy dữ liệu.'), 'shows container number and message');
});

test('GateInBlockView – ready block: label htmlFor matches input ids', () => {
  const block: GateInBlock = {
    kind: 'ready',
    info: baseInfo,
    draft: baseDraft,
    error: '',
    failure: null,
    pending: false,
    lastPayload: null,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView
      containerNumber="AAAU1111111"
      block={block}
      showTroubleGateLink={false}
    />,
  );
  assert.ok(html.includes('for="gate-in-cv-1-seal"'), 'seal label htmlFor');
  assert.ok(html.includes('id="gate-in-cv-1-seal"'), 'seal input id');
  assert.ok(html.includes('for="gate-in-cv-1-weight"'), 'weight label htmlFor');
  assert.ok(html.includes('id="gate-in-cv-1-weight"'), 'weight input id');
  assert.ok(html.includes('for="gate-in-cv-1-notes"'), 'notes label htmlFor');
  assert.ok(html.includes('id="gate-in-cv-1-notes"'), 'notes textarea id');
  assert.ok(html.includes('Xác nhận'), 'submit button text');
});

test('GateInBlockView – ready block: notes label is "Ghi chú" when seal matches expected', () => {
  const block: GateInBlock = {
    kind: 'ready',
    info: baseInfo,
    draft: { ...baseDraft, seal: 'SEAL123' }, // matches expectedSeal
    error: '',
    failure: null,
    pending: false,
    lastPayload: null,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView containerNumber="AAAU1111111" block={block} showTroubleGateLink={false} />,
  );
  assert.ok(html.includes('Ghi chú'), 'notes label present');
  assert.doesNotMatch(html, /bắt buộc vì seal khác khai báo/, 'no required-seal wording');
});

test('GateInBlockView – ready block: notes label shows required wording when seal differs', () => {
  const block: GateInBlock = {
    kind: 'ready',
    info: baseInfo,
    draft: { ...baseDraft, seal: 'DIFFERENT' }, // differs from expectedSeal
    error: '',
    failure: null,
    pending: false,
    lastPayload: null,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView containerNumber="AAAU1111111" block={block} showTroubleGateLink={false} />,
  );
  assert.ok(html.includes('bắt buộc vì seal khác khai báo'), 'required-seal wording present');
});

test('GateInBlockView – ready + pending: fieldset is disabled and button reads "Đang gửi…"', () => {
  const block: GateInBlock = {
    kind: 'ready',
    info: baseInfo,
    draft: baseDraft,
    error: '',
    failure: null,
    pending: true,
    lastPayload: null,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView containerNumber="AAAU1111111" block={block} showTroubleGateLink={false} />,
  );
  assert.match(html, /<fieldset[^>]+disabled/, 'fieldset has disabled attribute');
  assert.ok(html.includes('Đang gửi…'), 'button shows pending text');
  assert.doesNotMatch(html, />Xác nhận</, 'confirm text not shown while pending');
});

test('GateInBlockView – ready + failure + onRetry: CheckpointFailureBanner renders with retry button', () => {
  const payload = toGateInPayload(baseInfo, { id: 'tv-1', vehiclePlate: '51C', driverName: 'A' }, baseDraft);
  const block: GateInBlock = {
    kind: 'ready',
    info: baseInfo,
    draft: baseDraft,
    error: '',
    failure: sampleFailure,
    pending: false,
    lastPayload: payload,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView
      containerNumber="AAAU1111111"
      block={block}
      showTroubleGateLink={false}
      onRetry={() => {}}
    />,
  );
  assert.ok(html.includes('data-testid="checkpoint-failure-banner"'), 'failure banner rendered');
  assert.ok(html.includes('Thử lại'), 'retry button visible when onRetry provided');
});

test('GateInBlockView – ready + failure + no onRetry: no retry button', () => {
  const block: GateInBlock = {
    kind: 'ready',
    info: baseInfo,
    draft: baseDraft,
    error: '',
    failure: sampleFailure,
    pending: false,
    lastPayload: null,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView
      containerNumber="AAAU1111111"
      block={block}
      showTroubleGateLink={false}
      // no onRetry
    />,
  );
  assert.ok(html.includes('data-testid="checkpoint-failure-banner"'), 'failure banner rendered');
  assert.doesNotMatch(html, /Thử lại/, 'no retry button when onRetry is absent');
});

test('GateInBlockView – received + justReceived=true + onOpenYard: shows gate-in confirmation and yard button', () => {
  const block: GateInBlock = {
    kind: 'received',
    info: baseInfo,
    justReceived: true,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView
      containerNumber="AAAU1111111"
      block={block}
      showTroubleGateLink={false}
      onOpenYard={() => {}}
    />,
  );
  assert.ok(html.includes('Đã gate-in AAAU1111111.'), 'shows gate-in confirmation text');
  assert.ok(html.includes('Xếp vị trí bãi'), 'yard button present');
});

test('GateInBlockView – received + justReceived=true + no onOpenYard: no yard button', () => {
  const block: GateInBlock = {
    kind: 'received',
    info: baseInfo,
    justReceived: true,
  };
  const html = renderToStaticMarkup(
    <GateInBlockView
      containerNumber="AAAU1111111"
      block={block}
      showTroubleGateLink={false}
      // no onOpenYard
    />,
  );
  assert.ok(html.includes('Đã gate-in AAAU1111111.'), 'gate-in text still shows');
  assert.doesNotMatch(html, /Xếp vị trí bãi/, 'no yard button without onOpenYard');
});

test('GateInBlockView – received + justReceived=false: shows "Đã nhận lúc <datetime>"', () => {
  const receivedAt = '2026-12-12T01:05:00.000Z';
  const block: GateInBlock = {
    kind: 'received',
    info: { ...baseInfo, receivedAt },
    justReceived: false,
  };
  const expected = `Đã nhận lúc ${formatVietnamDateTime(receivedAt)}.`;
  const html = renderToStaticMarkup(
    <GateInBlockView containerNumber="AAAU1111111" block={block} showTroubleGateLink={false} />,
  );
  assert.ok(html.includes(expected), `shows "${expected}"`);
  assert.doesNotMatch(html, /Đã gate-in/, 'no gate-in text');
});
