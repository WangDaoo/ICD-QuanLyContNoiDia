import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ModuleTabs } from './ModuleTabs';
import { MODULES } from '../navigation-modules';

const overviewModule = MODULES.find((m) => m.id === 'overview')!;
const gateModule = MODULES.find((m) => m.id === 'gate')!;
const admin = { permissionCodes: ['*'] };
const noPerms = { permissionCodes: [] };

test('renders visible tabs for the active module', () => {
  const html = renderToStaticMarkup(
    <ModuleTabs
      activeModule={overviewModule}
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{}}
      user={admin}
    />,
  );
  assert.ok(html.includes('Tổng quan vận hành'), 'dashboard tab label');
  assert.ok(html.includes('Danh sách công việc'), 'work-queue tab label');
  assert.ok(html.includes('Báo cáo'), 'reports tab label');
});

test('marks the active tab with aria-current="page"', () => {
  const html = renderToStaticMarkup(
    <ModuleTabs
      activeModule={overviewModule}
      activeTab="work-queue"
      setActiveTab={() => {}}
      badges={{}}
      user={admin}
    />,
  );
  // Find the button that contains the work-queue label
  const buttonBlocks = html.match(/<button[\s\S]*?<\/button>/g) ?? [];
  const workQueueBtn = buttonBlocks.find((b) => b.includes('Danh sách công việc'));
  assert.ok(workQueueBtn, 'work-queue button found');
  assert.ok(workQueueBtn!.includes('aria-current="page"'), 'work-queue button has aria-current=page');
  // Dashboard button should NOT have aria-current
  const dashboardBtn = buttonBlocks.find((b) => b.includes('Tổng quan vận hành'));
  assert.ok(dashboardBtn, 'dashboard button found');
  assert.ok(!dashboardBtn!.includes('aria-current'), 'dashboard button has no aria-current');
});

test('shows badge on the tab', () => {
  const html = renderToStaticMarkup(
    <ModuleTabs
      activeModule={overviewModule}
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{ 'work-queue': { count: 5, text: '5', className: 'bg-rose-700 text-white' } }}
      user={admin}
    />,
  );
  assert.ok(html.includes('5'), 'badge text visible');
  assert.ok(html.includes('bg-rose-700'), 'badge colour class present');
});

test('renders nothing when user has no permissions', () => {
  const html = renderToStaticMarkup(
    <ModuleTabs
      activeModule={gateModule}
      activeTab="gate-in"
      setActiveTab={() => {}}
      badges={{}}
      user={noPerms}
    />,
  );
  assert.equal(html, '', 'empty when no visible tabs');
});
