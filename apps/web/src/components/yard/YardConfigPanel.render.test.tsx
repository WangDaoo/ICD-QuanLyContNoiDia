import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { YardConfigPanel } from './YardConfigPanel';

function contextFor(permissionCodes: string[]) {
  return {
    currentUser: { id: 'u1', name: 'User', role: 'MANAGER', permissionCodes },
    yardBlocks: [{ id: 'a', blockCode: 'A', name: 'Khu A', totalSlots: 1, occupiedSlots: 0, operational: true }],
    yardSlots: [
      {
        id: 's',
        blockCode: 'A',
        rowNo: '01',
        bayNo: '03',
        tierNo: '2',
        slotCode: 'A-01-03-2',
        operational: true,
        reeferPower: false,
        maxWeightKg: 30000,
      },
    ],
    containerVisits: [],
    apiReady: true,
    isLoading: false,
  } as unknown as AppContextType;
}

function render(permissionCodes: string[]) {
  return renderToStaticMarkup(
    <AppContext.Provider value={contextFor(permissionCodes)}>
      <YardConfigPanel onNavigate={() => {}} />
    </AppContext.Provider>,
  );
}

test('config tab shows blocks/slots and zones together for readers, without create buttons', () => {
  const html = render(['yard.read']);
  assert.match(html, /Block &amp; vị trí/);
  assert.match(html, /aria-label="Khu vực bãi"/);
  assert.match(html, /Khu vực bãi \(/);
  assert.match(html, /A-01-03-2/);
  assert.doesNotMatch(html, /\+ Block bãi/);
  assert.doesNotMatch(html, /\+ Thêm khu vực mới/);
});

test('users with yard.configure get the block, slot and zone create controls', () => {
  const html = render(['yard.read', 'yard.configure']);
  assert.match(html, /\+ Block bãi/);
  assert.match(html, /\+ Vị trí \(Slot\)/);
  assert.match(html, /\+ Thêm khu vực mới/);
});
