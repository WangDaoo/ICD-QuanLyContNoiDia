import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ModuleBar } from './ModuleBar';

const admin = { permissionCodes: ['*'] };
const noPerms = { permissionCodes: [] };

test('renders all visible modules for admin', () => {
  const html = renderToStaticMarkup(
    <ModuleBar
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{}}
      user={admin}
      isMenuOpen={false}
      onMenuToggle={() => {}}
    />,
  );
  assert.ok(html.includes('Tổng quan'), 'overview module');
  assert.ok(html.includes('Lệnh'), 'orders module');
  assert.ok(html.includes('Cổng'), 'gate module');
  assert.ok(html.includes('Bãi'), 'yard module');
  assert.ok(html.includes('M&amp;R') || html.includes('M&R'), 'mnr module');
  assert.ok(html.includes('Tài chính'), 'finance module');
  assert.ok(html.includes('EDI'), 'edi-partners module');
  assert.ok(html.includes('Quản trị'), 'admin module');
});

test('marks active module with aria-current', () => {
  const html = renderToStaticMarkup(
    <ModuleBar
      activeTab="gate-in"
      setActiveTab={() => {}}
      badges={{}}
      user={admin}
      isMenuOpen={false}
      onMenuToggle={() => {}}
    />,
  );
  const buttonBlocks = html.match(/<button[\s\S]*?<\/button>/g) ?? [];
  const gateBtn = buttonBlocks.find((b) => b.includes('Cổng') && !b.includes('aria-label'));
  assert.ok(gateBtn, 'gate module button found');
  assert.ok(gateBtn!.includes('aria-current="true"'), 'gate module has aria-current=true');
});

test('shows aggregated badge count on module', () => {
  const html = renderToStaticMarkup(
    <ModuleBar
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{ 'work-queue': { count: 7, text: '7', className: 'bg-rose-700 text-white' } }}
      user={admin}
      isMenuOpen={false}
      onMenuToggle={() => {}}
    />,
  );
  assert.ok(html.includes('>7<'), 'badge count 7 visible on overview module');
});

test('hides restricted modules when user has no permissions', () => {
  const html = renderToStaticMarkup(
    <ModuleBar
      activeTab="dashboard"
      setActiveTab={() => {}}
      badges={{}}
      user={noPerms}
      isMenuOpen={false}
      onMenuToggle={() => {}}
    />,
  );
  // dashboard has no required perms, so overview module still visible
  assert.ok(html.includes('Tổng quan'), 'overview module still visible (dashboard is public)');
  // Finance module requires billing.read — should be hidden
  assert.ok(!html.includes('Tài chính'), 'finance module hidden');
  // Admin module requires audit/settings perms — should be hidden
  assert.ok(!html.includes('Quản trị'), 'admin module hidden');
  assert.ok(html.includes('aria-label="Mở menu"'), 'hamburger still rendered');
});

test('hamburger aria-expanded reflects isMenuOpen', () => {
  const openHtml = renderToStaticMarkup(
    <ModuleBar activeTab="dashboard" setActiveTab={() => {}} badges={{}} user={admin} isMenuOpen={true} onMenuToggle={() => {}} />,
  );
  const closedHtml = renderToStaticMarkup(
    <ModuleBar activeTab="dashboard" setActiveTab={() => {}} badges={{}} user={admin} isMenuOpen={false} onMenuToggle={() => {}} />,
  );
  assert.ok(openHtml.includes('aria-expanded="true"'), 'expanded when open');
  assert.ok(closedHtml.includes('aria-expanded="false"'), 'collapsed when closed');
});
