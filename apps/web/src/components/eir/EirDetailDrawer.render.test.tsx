// apps/web/src/components/eir/EirDetailDrawer.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EirDetailDrawer } from './EirDetailDrawer';
import { EIR_DETAIL_FIXTURE as detail } from './eir-fixtures';

const noop = () => undefined;

test('drawer shows a record it was handed and offers printing', () => {
  const html = renderToStaticMarkup(
    <EirDetailDrawer eirId={detail.id} initialDetail={detail} onClose={noop} onPrint={noop} onShowContainerHistory={noop} />,
  );
  assert.ok(html.includes('Biên bản A1B2C3D4'));
  assert.ok(html.includes('MSCU1234567'));
  assert.ok(html.includes('In biên bản'));
  assert.ok(html.includes('Xem tất cả biên bản của container này'));
});

test('drawer shows a loading line until the record arrives', () => {
  const html = renderToStaticMarkup(<EirDetailDrawer eirId="e-1" onClose={noop} onPrint={noop} />);
  assert.ok(html.includes('Biên bản EIR'));
  assert.ok(html.includes('Đang tải…'));
  assert.ok(!html.includes('In biên bản'));
});
