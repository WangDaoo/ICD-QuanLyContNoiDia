import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../../context/app-context.shared';
import type { AppContextType } from '../../context/AppContext';
import { YardView } from '../YardView';

function contextFor(permissionCodes: string[]) {
  return {
    currentUser: { id: 'viewer', name: 'Viewer', role: 'MANAGER', permissionCodes },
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
    holds: [],
    inspections: [],
    yardMovements: [],
    bookings: [],
    apiReady: true,
    isLoading: false,
  } as unknown as AppContextType;
}

type YardViewProps = React.ComponentProps<typeof YardView>;

function render(permissionCodes: string[], props: Partial<YardViewProps> = {}) {
  return renderToStaticMarkup(
    <AppContext.Provider value={contextFor(permissionCodes)}>
      <YardView onNavigate={() => {}} {...props} />
    </AppContext.Provider>,
  );
}

const pressedTab = (label: string) =>
  new RegExp(`aria-pressed="true"[^>]*>(?:(?!</button>)[\\s\\S])*${label}</button>`);

test('the yard page opens on the inventory grid with four tabs', () => {
  const html = render(['yard.read']);
  const nav = html.match(/<nav aria-label="Chế độ vận hành bãi"[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.equal((nav.match(/<button/g) ?? []).length, 4);
  for (const label of ['Tồn bãi', 'Sơ đồ bãi', 'Công việc trong bãi', 'Cấu hình bãi']) {
    assert.match(nav, new RegExp(`${label}</button>`));
  }
  assert.match(html, pressedTab('Tồn bãi'));
  assert.match(html, /aria-label="Tồn bãi"/);
  assert.match(html, /data-skeleton-row="true"/);
  assert.doesNotMatch(nav, /Sơ đồ 2D Bãi|Danh sách Vị trí|Xếp vị trí thủ công|Khu vực bãi/);
  assert.doesNotMatch(html, /ML Rerank|ML\/Rule ranking/);
});

test('manual placement is offered only to users who may update the yard', () => {
  assert.doesNotMatch(render(['yard.read']), />Xếp vị trí thủ công</);
  assert.match(render(['yard.read', 'yard.update']), />Xếp vị trí thủ công</);
});

test('a placement deep link opens the inventory tab with the placement dialog', () => {
  const html = render(['yard.read', 'yard.update'], { targetAssignVisitId: 'v1' });
  assert.match(html, pressedTab('Tồn bãi'));
  assert.match(html, /role="dialog" aria-modal="true" aria-label="Xếp vị trí container"/);
  assert.match(html, /aria-label="Đóng xếp vị trí"/);
});

test('an operation deep link opens the yard tasks tab', () => {
  const html = render(['yard.read'], { targetOperation: { type: 'YARD_MOVEMENT', id: 'm1' } });
  assert.match(html, pressedTab('Công việc trong bãi'));
  assert.doesNotMatch(html, /role="dialog" aria-modal="true" aria-label="Xếp vị trí container"/);
});
