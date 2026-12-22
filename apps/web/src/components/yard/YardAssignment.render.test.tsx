import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import type { YardSlot } from '../../types';
import { placementFeedback, YardAssignment } from './YardAssignment';

const at = (rowNo: string, bayNo: string, tierNo: string, taken = false): YardSlot => ({
  id: `A-${rowNo}-${bayNo}-${tierNo}`,
  blockCode: 'A',
  rowNo,
  bayNo,
  tierNo,
  slotCode: `A-${rowNo}-${bayNo}-${tierNo}`,
  operational: true,
  reeferPower: false,
  maxWeightKg: 30000,
  ...(taken ? { occupiedByContainerId: 'other', occupiedByContainerNumber: 'TCSU8849201' } : {}),
});

function render(props: React.ComponentProps<typeof YardAssignment> = {}, containerType = '20GP') {
  const context = {
    currentUser: { id: 'u', name: 'Operator', role: 'OPERATOR', permissionCodes: ['yard.update'] },
    containerVisits: [
      { id: 'v1', containerNumber: 'UXTU7712012', containerType, state: 'IN_YARD', grossWeightKg: 21500 },
    ],
    yardBlocks: [{ id: 'a', blockCode: 'A', name: 'Khu A', totalSlots: 4, occupiedSlots: 2, operational: true }],
    yardSlots: [
      at('01', '01', '1', true),
      at('01', '01', '2', true),
      at('01', '02', '1'),
      at('01', '02', '2'),
      at('01', '03', '1', true),
      at('02', '01', '1'),
      at('02', '02', '1'),
    ],
    assignYardSlot: async () => ({ success: true, message: '' }),
    isLoading: false,
    apiReady: true,
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={context}>
      <YardAssignment {...props} />
    </AppContext.Provider>,
  );
}

const shown = (html: string, label: string) =>
  html
    .match(new RegExp(`aria-label="${label} xếp vị trí"[\\s\\S]*?</select>`))?.[0]
    .match(/<option value="([^"]*)" selected="">/)?.[1];

test('placement opens on a free slot instead of a taken one', () => {
  const html = render({ targetVisitId: 'v1' });
  assert.deepEqual(['Block', 'Row', 'Bay', 'Tier'].map((l) => shown(html, l)), ['A', '01', '02', '1']);
  assert.doesNotMatch(html, /Vị trí đang có container\./);
});

test('a 40ft container opens on a free slot whose next bay is free too', () => {
  const html = render({ targetVisitId: 'v1' }, '40HC');
  assert.deepEqual(['Block', 'Row', 'Bay', 'Tier'].map((l) => shown(html, l)), ['A', '02', '01', '1']);
});

test('placement opens on the slot the user clicked on the map, even a taken one', () => {
  const html = render({ targetVisitId: 'v1', initialSlotCode: 'A-01-01-2' });
  assert.deepEqual(['Block', 'Row', 'Bay', 'Tier'].map((l) => shown(html, l)), ['A', '01', '01', '2']);
  assert.match(html, /Vị trí đang có container\./);
});

test('placement feedback says what went where, keeping the save note and any failure as is', () => {
  assert.deepEqual(placementFeedback({ success: true, message: 'Đã lưu trên hệ thống.' }, 'UXTU7712012', 'B-01-01-2'), {
    success: true,
    message: 'Đã xếp UXTU7712012 vào B-01-01-2. Đã lưu trên hệ thống.',
  });
  const failed = { success: false, message: 'Yard Slot đang có container.' };
  assert.equal(placementFeedback(failed, 'UXTU7712012', 'B-01-01-2'), failed);
});
