import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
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
