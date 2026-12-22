// apps/web/src/components/manifests/ManifestCreateForm.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ManifestCreateForm, validateManifestCreateInput } from './ManifestCreateForm';

const noop = () => {};

const validInput = {
  vesselName: 'EVER GIVEN',
  voyageNo: '001W',
  shippingLine: 'sl-1',
  eta: '2026-12-15T08:00',
  portOfLoading: 'VNSGN (Cát Lái)',
  portOfDischarge: 'VNICD (ICD Hưng Yên)',
};

test('validateManifestCreateInput: dữ liệu hợp lệ không có lỗi', () => {
  assert.deepEqual(validateManifestCreateInput(validInput), {});
});

test('validateManifestCreateInput: cảng xếp/dỡ dưới 2 ký tự bị chặn như API (@MinLength(2))', () => {
  const errs = validateManifestCreateInput({ ...validInput, portOfLoading: ' A ', portOfDischarge: 'B' });
  assert.equal(errs.portOfLoading, 'Cảng xếp phải có ít nhất 2 ký tự.');
  assert.equal(errs.portOfDischarge, 'Cảng dỡ phải có ít nhất 2 ký tự.');
});

test('validateManifestCreateInput: trường bắt buộc để trống vẫn báo lỗi để trống', () => {
  const errs = validateManifestCreateInput({
    vesselName: ' ', voyageNo: '', shippingLine: '', eta: '', portOfLoading: '', portOfDischarge: '  ',
  });
  assert.deepEqual(Object.keys(errs).sort(), ['eta', 'portOfDischarge', 'portOfLoading', 'shippingLine', 'vesselName', 'voyageNo']);
  assert.equal(errs.portOfLoading, 'Cảng xếp không được để trống.');
  assert.equal(errs.portOfDischarge, 'Cảng dỡ không được để trống.');
});
const noopAsync = async () => ({ success: true as const, message: '' });

test('render không ném lỗi, hiện đủ trường', () => {
  const html = renderToStaticMarkup(
    <ManifestCreateForm
      shippingLines={[{ id: 'sl-1', name: 'Evergreen', active: true, createdAt: '' }]}
      addManifest={noopAsync}
      onSuccess={noop}
      onCancel={noop}
    />,
  );
  assert.ok(html.includes('Tàu'), 'missing Tàu label');
  assert.ok(html.includes('Chuyến'), 'missing Chuyến label');
  assert.ok(html.includes('VNSGN (Cát Lái)'), 'missing default POL');
  assert.ok(html.includes('VNICD (ICD Hưng Yên)'), 'missing default POD');
  assert.ok(html.includes('Evergreen'), 'missing Evergreen option');
});

test('nút Tạo manifest hiển thị', () => {
  const html = renderToStaticMarkup(
    <ManifestCreateForm
      shippingLines={[]}
      addManifest={noopAsync}
      onSuccess={noop}
      onCancel={noop}
    />,
  );
  assert.ok(html.includes('Tạo manifest'), 'missing Tạo manifest button');
});

test('form không tự lặp tiêu đề — RowDrawer đã hiện "Tạo Manifest mới"', () => {
  const html = renderToStaticMarkup(
    <ManifestCreateForm shippingLines={[]} addManifest={noopAsync} onSuccess={noop} onCancel={noop} />,
  );
  assert.ok(!html.includes('Tạo Manifest mới'), 'form repeats the drawer title');
});
