// apps/web/src/components/eir/eir-detail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EirDetailBody } from './EirDetailBody';
import { EIR_DETAIL_FIXTURE as detail } from './eir-fixtures';
import { EirPrintLayout } from './EirPrintLayout';

const count = (html: string, text: string) => html.split(text).length - 1;

test('detail body shows the EIR code, the new type label and a collapsed damage list', () => {
  const html = renderToStaticMarkup(<EirDetailBody detail={detail} />);
  for (const text of ['A1B2C3D4', 'MSCU1234567', 'Giám định', 'Hư nặng', 'Bị phá', 'SL-01', 'Móp vách trái']) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(html.includes('Xem tất cả 4 hư hỏng'));
  assert.equal(count(html, 'Vị trí: P'), 3);
  assert.ok(!html.includes('Khảo sát'));
  assert.ok(!html.includes('Xem tất cả biên bản của container này'));
});

test('detail body links to the container history only when asked to', () => {
  const html = renderToStaticMarkup(<EirDetailBody detail={detail} onShowContainerHistory={() => undefined} />);
  assert.ok(html.includes('Xem tất cả biên bản của container này'));
  const noNumber = renderToStaticMarkup(
    <EirDetailBody detail={{ ...detail, containerNumber: null }} onShowContainerHistory={() => undefined} />,
  );
  assert.ok(!noNumber.includes('Xem tất cả biên bản của container này'));
});

test('print layout titles a survey and lists every damage', () => {
  const html = renderToStaticMarkup(<EirPrintLayout detail={detail} />);
  assert.ok(html.includes('BIÊN BẢN GIÁM ĐỊNH CONTAINER'));
  assert.ok(html.includes('Mã biên bản:'));
  assert.ok(html.includes('A1B2C3D4'));
  assert.equal(count(html, '<tr'), 5);
  assert.ok(html.includes('Đại diện chủ hàng / hãng tàu'));
});

test('print layout keeps the EIR title for gate records', () => {
  const html = renderToStaticMarkup(<EirPrintLayout detail={{ ...detail, eirType: 'GATE_IN', damages: [] }} />);
  assert.ok(html.includes('BIÊN BẢN TIẾP NHẬN CONTAINER (EIR)'));
  assert.equal(count(html, '<tr'), 0);
});
