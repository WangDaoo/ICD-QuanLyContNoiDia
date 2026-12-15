// apps/web/src/components/manifests/manifests-table.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ManifestRow } from '../../services/mappers/manifest-row.mapper';
import {
  MANIFESTS_TABLE,
  MANIFEST_STATUS_OPTIONS,
  manifestColumns,
  manifestRowTone,
  normalizeManifestFilter,
} from './manifests-table';

const baseRow: ManifestRow = {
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
  masterBlCount: 3,
  createdByName: 'Admin',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const columns = manifestColumns([{ id: 'sl-1', name: 'Evergreen', active: true }]);

test('MANIFESTS_TABLE có 4 trạng thái + defaultStatus DRAFT', () => {
  assert.deepEqual([...MANIFESTS_TABLE.statuses], ['DRAFT', 'SUBMITTED', 'CANCELLED', '']);
  assert.equal(MANIFESTS_TABLE.defaultStatus, 'DRAFT');
  assert.equal(MANIFESTS_TABLE.view, 'manifests');
});

test('filterKeys đúng thứ tự', () => {
  assert.deepEqual([...MANIFESTS_TABLE.filterKeys], ['manifestNo', 'vessel', 'shippingLineId']);
});

test('sortKeys đúng thứ tự', () => {
  assert.deepEqual([...MANIFESTS_TABLE.sortKeys], ['manifestNo', 'eta', 'createdAt']);
});

test('cột Số manifest render manifestNo', () => {
  const col = columns.find((c) => c.key === 'manifestNo');
  assert.ok(col);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('MNF-001'), `expected MNF-001 in ${html}`);
});

test('cột Tàu / Chuyến key là vessel (filter gửi đúng param)', () => {
  const col = columns.find((c) => c.key === 'vessel');
  assert.ok(col, `expected column with key 'vessel', got keys: ${columns.map((c) => c.key).join(', ')}`);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('EVER GIVEN'), `expected EVER GIVEN in ${html}`);
  assert.ok(html.includes('001W'), `expected 001W in ${html}`);
});

test('cột Hãng tàu key là shippingLineId (filter gửi đúng param)', () => {
  const col = columns.find((c) => c.key === 'shippingLineId');
  assert.ok(col, `expected column with key 'shippingLineId', got keys: ${columns.map((c) => c.key).join(', ')}`);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('Evergreen'), `expected Evergreen in ${html}`);
});

test('cột Số MBL render masterBlCount', () => {
  const col = columns.find((c) => c.key === 'masterBlCount');
  assert.ok(col);
  const html = renderToStaticMarkup(col!.render(baseRow));
  assert.ok(html.includes('3'), `expected 3 in ${html}`);
});

test('MANIFEST_STATUS_OPTIONS chứa đủ 4 mục kể cả Tất cả', () => {
  assert.equal(MANIFEST_STATUS_OPTIONS.length, 4);
  const labels = MANIFEST_STATUS_OPTIONS.map((o) => o.label);
  assert.ok(labels.includes('Nháp'), `missing Nháp in ${labels}`);
  assert.ok(labels.includes('Đã nộp'), `missing Đã nộp in ${labels}`);
  assert.ok(labels.includes('Đã huỷ'), `missing Đã huỷ in ${labels}`);
  assert.ok(labels.includes('Tất cả'), `missing Tất cả in ${labels}`);
});

test('normalizeManifestFilter trim chuỗi', () => {
  assert.equal(normalizeManifestFilter('  MNF-001  '), 'MNF-001');
  assert.equal(normalizeManifestFilter(''), '');
});

test('manifestRowTone trả về RowTone đúng cho từng trạng thái', () => {
  assert.equal(manifestRowTone({ ...baseRow, status: 'DRAFT' }), 'neutral');
  assert.equal(manifestRowTone({ ...baseRow, status: 'SUBMITTED' }), 'done');
  assert.equal(manifestRowTone({ ...baseRow, status: 'CANCELLED' }), 'muted');
});
