import React from 'react';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { CheckpointFailureBanner } from './CheckpointFailureBanner';
import type { CheckpointFailure } from '../services/workflow';

const failure: CheckpointFailure = {
  stage: 'GATE_IN',
  message: 'Container chưa đạt chốt vào cổng.',
  failures: [
    { code: 'APPOINTMENT_MISSING', message: 'Chưa có lịch hẹn xe vào.', overridable: true, troubleCaseId: 'case-1' },
    { code: 'OPERATIONAL_HOLD', message: 'Container đang bị giữ.', overridable: false, troubleCaseId: null },
  ],
};

test('renders stage title, reasons, badges and trouble gate link', () => {
  const html = renderToStaticMarkup(<CheckpointFailureBanner failure={failure} visitId="v1" />);
  assert.match(html, /role="alert"/);
  assert.match(html, /Bị chặn tại chốt Vào cổng/);
  assert.match(html, /Chưa có lịch hẹn xe vào\./);
  assert.match(html, /Chờ quản lý duyệt vượt/);
  assert.match(html, /Cần xử lý gốc/);
  assert.match(html, /href="\/app\/trouble-gate\?visitId=v1"/);
  assert.match(html, /target="_blank"/);
  assert.doesNotMatch(html, /Thử lại/);
});

test('renders retry button with onRetry and hides link when disabled', () => {
  const html = renderToStaticMarkup(
    <CheckpointFailureBanner failure={failure} visitId="v1" onRetry={() => undefined} showTroubleGateLink={false} />,
  );
  assert.match(html, /Thử lại/);
  assert.doesNotMatch(html, /trouble-gate/);
});

test('hides link when visit id is unknown', () => {
  const html = renderToStaticMarkup(<CheckpointFailureBanner failure={failure} />);
  assert.doesNotMatch(html, /Mở Cổng sự cố/);
});
