// apps/web/src/components/truck-visits/gate-in-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GateInContextResponse } from '../../services/api/gate-in.service';
import {
  GATE_IN_MESSAGES,
  gateInBlockFromContext,
  initialDraft,
  isDraftDirty,
  sealDiffers,
  toGateInPayload,
  validateGateInDraft,
} from './gate-in-form';

function context(overrides: Partial<GateInContextResponse> = {}): GateInContextResponse {
  return {
    containerVisit: {
      id: 'cv-1',
      expectedSeal: 'SEAL001',
      grossWeight: '24500.5',
      container: { containerNumber: 'MSCU1234567', size: 'SIZE_40', type: 'DRY' },
      houseBl: { hblNumber: 'HBL-1', consignee: { name: 'Công ty A' } },
    },
    movementOrder: null,
    eligibleTruckVisits: [],
    alreadyReceived: false,
    reception: null,
    ...overrides,
  };
}

test('builds the block header and declared values from the gate-in context', () => {
  assert.deepEqual(gateInBlockFromContext('cv-1', 'FALLBACK', context()), {
    containerVisitId: 'cv-1',
    containerNumber: 'MSCU1234567',
    sizeLabel: "40' DRY",
    consigneeName: 'Công ty A',
    hblNumber: 'HBL-1',
    expectedSeal: 'SEAL001',
    declaredWeightKg: '24500.5',
    alreadyReceived: false,
    receivedAt: null,
  });
});

test('marks a received container and falls back to the row number', () => {
  const info = gateInBlockFromContext(
    'cv-2',
    'TGHU7654321',
    context({
      containerVisit: { id: 'cv-2', grossWeight: null },
      alreadyReceived: true,
      reception: { receivedAt: '2026-12-12T03:00:00.000Z' },
    }),
  );
  assert.equal(info.containerNumber, 'TGHU7654321');
  assert.equal(info.sizeLabel, '');
  assert.equal(info.declaredWeightKg, '');
  assert.equal(info.alreadyReceived, true);
  assert.equal(info.receivedAt, '2026-12-12T03:00:00.000Z');
});

test('the draft starts from the declared seal and weight', () => {
  const info = gateInBlockFromContext('cv-1', '', context());
  const draft = initialDraft(info);
  assert.deepEqual(draft, { seal: 'SEAL001', weight: '24500.5', notes: '' });
  assert.equal(isDraftDirty(info, draft), false);
  assert.equal(isDraftDirty(info, { ...draft, notes: 'Móp góc' }), true);
});

test('validation keeps the old gate-in rules', () => {
  const info = gateInBlockFromContext('cv-1', '', context());
  assert.equal(sealDiffers(' seal001 ', 'SEAL001'), false);
  assert.equal(sealDiffers('SEAL002', 'SEAL001'), true);
  assert.equal(validateGateInDraft(info, { seal: ' ', weight: '100', notes: '' }), GATE_IN_MESSAGES.sealWeight);
  assert.equal(validateGateInDraft(info, { seal: 'SEAL001', weight: '0', notes: '' }), GATE_IN_MESSAGES.sealWeight);
  assert.equal(validateGateInDraft(info, { seal: 'SEAL001', weight: 'abc', notes: '' }), GATE_IN_MESSAGES.sealWeight);
  assert.equal(validateGateInDraft(info, { seal: 'SEAL002', weight: '100', notes: ' ' }), GATE_IN_MESSAGES.sealNote);
  assert.equal(validateGateInDraft(info, { seal: 'SEAL002', weight: '100', notes: 'Seal thay tại cảng' }), null);
  assert.equal(validateGateInDraft(info, { seal: 'seal001 ', weight: '100', notes: '' }), null);
  assert.deepEqual(GATE_IN_MESSAGES, {
    sealWeight: 'Nhập seal thực tế và trọng lượng dương.',
    sealNote: 'Seal khác khai báo: cần ghi rõ lý do.',
  });
});

test('the payload matches what the old gate-in screen sent', () => {
  const info = gateInBlockFromContext('cv-1', '', context());
  const truck = { id: 'tv-1', vehiclePlate: '51C-12345', driverName: 'Nguyễn Văn A' };
  assert.deepEqual(toGateInPayload(info, truck, { seal: ' seal002 ', weight: '24500', notes: ' Thay seal ' }), {
    visitId: 'cv-1',
    truckVisitId: 'tv-1',
    actualSeal: 'SEAL002',
    actualWeightKg: 24500,
    vehiclePlate: '51C-12345',
    driverName: 'Nguyễn Văn A',
    conditionNotes: 'Thay seal',
  });
  assert.equal(toGateInPayload(info, truck, { seal: 'SEAL001', weight: '1', notes: '  ' }).conditionNotes, undefined);
});

test('size label carries the ISO type so a 40HC is not mistaken for a 40GP at the gate', () => {
  const info = gateInBlockFromContext('cv-1', 'UXTU7712012', {
    containerVisit: { container: { containerNumber: 'UXTU7712012', size: 'SIZE_40', type: 'DRY', isoCode: '45G1' } },
    reception: null,
    alreadyReceived: false,
  } as unknown as Parameters<typeof gateInBlockFromContext>[2]);
  assert.equal(info.sizeLabel, "40' DRY · 45G1");
});
