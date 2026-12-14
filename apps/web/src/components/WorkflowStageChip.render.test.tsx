import React from 'react';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkflowStageChip } from './WorkflowStageChip';

test('renders label and stage attribute', () => {
  const html = renderToStaticMarkup(<WorkflowStageChip stage="DAMAGED" />);
  assert.match(html, /data-testid="workflow-stage-chip"/);
  assert.match(html, /data-stage="DAMAGED"/);
  assert.match(html, />Hỏng<\/span>/);
  assert.doesNotMatch(html, /workflow-stage-alert/);
});

test('renders open trouble dot with screen-reader text', () => {
  const html = renderToStaticMarkup(<WorkflowStageChip stage="UNDER_REPAIR" hasOpenTroubleCase />);
  assert.match(html, /data-testid="workflow-stage-alert"/);
  assert.match(html, /có sự cố mở/);
  assert.match(html, /Đang sửa/);
});

test('renders nothing for unknown or cancelled stage', () => {
  assert.equal(renderToStaticMarkup(<WorkflowStageChip stage="CANCELLED" />), '');
  assert.equal(renderToStaticMarkup(<WorkflowStageChip stage={null} hasOpenTroubleCase />), '');
});
