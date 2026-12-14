import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateSurveyEirDrawer } from './CreateSurveyEirDrawer';

test('survey drawer asks for the container and its condition, not the damages', () => {
  const html = renderToStaticMarkup(<CreateSurveyEirDrawer onClose={() => undefined} onCreated={() => undefined} />);
  for (const text of [
    'Lập biên bản giám định',
    'Số container',
    'Tình trạng',
    'Trạng thái chì',
    'Số chì',
    'Ghi chú',
    'Không dùng được',
    'Nguyên vẹn',
    'Hư hỏng chi tiết được ghi từ ứng dụng di động khi giám định.',
    'Huỷ',
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(html.includes('id="survey-eir-form"'));
  assert.ok(html.includes('form="survey-eir-form"'));
});
