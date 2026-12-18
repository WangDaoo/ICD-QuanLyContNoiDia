import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { ContainerVisit, User } from '../types';
import { RepairView } from './RepairView';

function renderRepair(targetVisitId?: string): string {
  const value = {
    currentUser: { id: 'u-1', name: 'M&R', permissionCodes: ['repair.read'] } as User,
    containerVisits: [{ id: 'cv-1', containerNumber: 'MSCU6639870' } as ContainerVisit],
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={value}>
      <RepairView targetVisitId={targetVisitId} />
    </AppContext.Provider>,
  );
}

test('opening M&R for a container says the list is narrowed to that container', () => {
  const html = renderRepair('cv-1');
  assert.match(html, /Đang lọc theo container <strong[^>]*>MSCU6639870<\/strong>/);
  assert.match(html, /Xem tất cả phiếu/);
});

test('opening M&R without a container shows no container filter', () => {
  assert.doesNotMatch(renderRepair(), /Đang lọc theo container|Xem tất cả phiếu/);
});

test('"Xem tất cả phiếu" also clears the container from the address, so the same task re-applies it', () => {
  const source = readFileSync(new URL('./RepairView.tsx', import.meta.url), 'utf8');
  const button = source.match(/<button\b[^>]*onClick=\{(\w+)\}[^>]*>\s*Xem tất cả phiếu/);
  assert.ok(button, 'the button should call a named handler');
  const handler = source.match(new RegExp(`const ${button[1]} = \\(\\) => \\{[\\s\\S]*?\\n  \\};`));
  assert.ok(handler, `handler ${button[1]} should be defined in RepairView`);
  assert.match(handler[0], /clearRepairVisitTarget\(viewQuery\)/);
});
