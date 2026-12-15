// apps/web/src/components/manifests/ManifestDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import { ManifestDetail } from './ManifestDetail';

const draftRow: ManifestRow = {
  id: 'abcd1234-5678-90ab-cdef-1234567890ab',
  code: 'ABCD1234',
  status: 'DRAFT',
  manifestNo: 'MNF-001',
  vesselName: 'EVER GIVEN',
  voyageNo: '001W',
  eta: '2026-12-15T00:00:00.000Z',
  portOfLoading: 'VNSGN (Cát Lái)',
  portOfDischarge: 'VNICD (ICD Hưng Yên)',
  shippingLineName: 'Evergreen',
  shippingLineId: 'sl-1',
  masterBlCount: 0,
  createdByName: 'Admin',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const submittedRow: ManifestRow = { ...draftRow, id: 'bbbb0000-0000-0000-0000-000000000000', status: 'SUBMITTED' };

const noop = () => {};

test('render không ném lỗi, hiện manifestNo và vesselName', () => {
  const html = renderToStaticMarkup(
    <ManifestDetail
      manifest={draftRow}
      user={{ permissionCodes: ['*'] }}
      shippingLines={[]}
      consignees={[]}
      clearingAgents={[]}
      addMasterBl={async () => ({ success: true })}
      addHouseBl={async () => ({ success: true })}
      onReload={noop}
      onClose={noop}
    />,
  );
  assert.ok(html.includes('MNF-001'), 'missing MNF-001');
  assert.ok(html.includes('EVER GIVEN'), 'missing EVER GIVEN');
});

test('DRAFT với manifest.update: hiện nút + Master BL', () => {
  const html = renderToStaticMarkup(
    <ManifestDetail
      manifest={draftRow}
      user={{ permissionCodes: ['manifest.update', 'manifest.read'] }}
      shippingLines={[]}
      consignees={[]}
      clearingAgents={[]}
      addMasterBl={async () => ({ success: true })}
      addHouseBl={async () => ({ success: true })}
      onReload={noop}
      onClose={noop}
    />,
  );
  assert.ok(html.includes('Master BL'), 'missing Master BL button');
});

test('SUBMITTED với manifest.update: không hiện nút + Master BL', () => {
  const html = renderToStaticMarkup(
    <ManifestDetail
      manifest={submittedRow}
      user={{ permissionCodes: ['manifest.update', 'manifest.read'] }}
      shippingLines={[]}
      consignees={[]}
      clearingAgents={[]}
      addMasterBl={async () => ({ success: true })}
      addHouseBl={async () => ({ success: true })}
      onReload={noop}
      onClose={noop}
    />,
  );
  assert.ok(!html.includes('Master BL'), 'unexpected Master BL button in SUBMITTED');
});
