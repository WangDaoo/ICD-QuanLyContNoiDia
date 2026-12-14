import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ModuleDrawer } from './ModuleDrawer';

const admin = { permissionCodes: ['*'] };

test('renders all tabs grouped by module when open', () => {
  const html = renderToStaticMarkup(
    <ModuleDrawer
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{}}
      user={admin}
      isOpen={true}
      onClose={() => {}}
    />,
  );
  assert.ok(html.includes('Tổng quan'), 'overview module group heading');
  assert.ok(html.includes('Tổng quan vận hành'), 'dashboard tab label');
  assert.ok(html.includes('Danh sách công việc'), 'work-queue tab label');
  assert.ok(html.includes('Cổng'), 'gate module group heading');
  assert.ok(html.includes('Chuyến xe ra/vào'), 'truck-visits tab label');
  assert.ok(!html.includes('Nhập cổng'), 'gate-in alias is hidden');
});

test('marks the active tab with aria-current="page"', () => {
  const html = renderToStaticMarkup(
    <ModuleDrawer
      activeTab="truck-visits"
      setActiveTab={() => {}}
      badges={{}}
      user={admin}
      isOpen={true}
      onClose={() => {}}
    />,
  );
  const buttonBlocks = html.match(/<button[\s\S]*?<\/button>/g) ?? [];
  const activeBtn = buttonBlocks.find((b) => b.includes('aria-current="page"'));
  assert.ok(activeBtn, 'some button has aria-current=page');
  assert.ok(activeBtn?.includes('Chuyến xe ra/vào'), 'active button is truck-visits');
});

test('shows badge on a tab', () => {
  const html = renderToStaticMarkup(
    <ModuleDrawer
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{ 'work-queue': { count: 4, text: '4', className: 'bg-rose-700 text-white' } }}
      user={admin}
      isOpen={true}
      onClose={() => {}}
    />,
  );
  assert.ok(html.includes('>4<'), 'badge text visible');
  assert.ok(html.includes('bg-rose-700'), 'badge colour class');
});

test('when closed the aside has aria-hidden=true', () => {
  const html = renderToStaticMarkup(
    <ModuleDrawer
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{}}
      user={admin}
      isOpen={false}
      onClose={() => {}}
    />,
  );
  assert.ok(html.includes('aria-hidden="true"'), 'drawer is hidden when closed');
});
