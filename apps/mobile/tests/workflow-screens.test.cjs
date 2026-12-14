/* global require, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports -- Node regression harness uses CommonJS. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

function read(relative) {
  const filename = path.resolve(__dirname, '..', relative);
  assert.ok(fs.existsSync(filename), relative + ' must exist');
  return fs.readFileSync(filename, 'utf8');
}

test('gate-in receipt routes checkpoint failures to the blocked screen', () => {
  const receipt = read('src/features/gate-in/components/GateInReceipt.tsx');
  assert.match(receipt, /parseCheckpointFailure\(err\)/);
  assert.match(receipt, /navigation\.navigate\('GateInBlocked'/);
  const navigator = read('src/navigation/GateNavigator.tsx');
  assert.match(navigator, /name="GateInBlocked" component=\{GateInBlockedScreen\}/);
  const types = read('src/navigation/types.ts');
  assert.match(types, /GateInBlocked:\s*\{/);
  const screen = read('src/features/gate-in/screens/GateInBlockedScreen.tsx');
  assert.match(screen, /QUAY LẠI BIỂU MẪU/);
  assert.match(screen, /VỀ MÀN QUÉT/);
});

test('container detail loads the workflow section but never caches it', () => {
  const screen = read('src/features/containers/screens/ContainerDetailScreen.tsx');
  assert.match(screen, /key: 'workflow', label: 'Chốt chặn'/);
  assert.equal((screen.match(/workflow: _workflow/g) || []).length, 2);
  assert.match(screen, /<WorkflowChecklistCard workflow=\{sections\.workflow\} \/>/);
  const card = read('src/features/workflow/WorkflowChecklistCard.tsx');
  assert.match(card, /Chỉ xem\. Duyệt vượt và kiểm tra lại thực hiện trên web tại Cổng sự cố\./);
});
