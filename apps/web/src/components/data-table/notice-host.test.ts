// apps/web/src/components/data-table/notice-host.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noticeHost } from './notice-host';

const scope = (...dialogs: string[]) => ({
  querySelectorAll: (selector: string) => {
    assert.equal(selector, 'dialog[open]');
    return dialogs;
  },
});

test('a notice stays in the page while no dialog is open', () => {
  assert.equal(noticeHost(scope()), null);
});

// showModal() puts the dialog in the browser's top layer: no z-index outside it can rise above.
test('a notice moves into the open dialog, or it would be hidden behind it', () => {
  assert.equal(noticeHost(scope('drawer')), 'drawer');
});

test('with a confirm dialog over a drawer the notice goes to the one on top', () => {
  assert.equal(noticeHost(scope('drawer', 'confirm')), 'confirm');
});
