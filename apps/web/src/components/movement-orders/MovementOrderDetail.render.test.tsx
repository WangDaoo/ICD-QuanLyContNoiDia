// apps/web/src/components/movement-orders/MovementOrderDetail.render.test.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MovementOrderRow } from '../../services/mappers/movement-order-row.mapper';
import { MovementOrderDetail } from './MovementOrderDetail';

const baseRow: MovementOrderRow = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  code: 'AAAAAAAA',
  status: 'DRAFT',
  containerVisitId: 'cv-1',
  containerVisitState: 'PENDING',
  containerNumber: 'MSCU1234567',
  manifestNo: 'MF001',
  mblNumber: 'MBL001',
  hblNumber: 'HBL001',
  consigneeName: 'Công ty ABC',
  createdAt: '2026-12-01T01:00:00.000Z',
  createdByName: 'Nguyễn Văn A',
  expiresAt: null,
  authorizedAt: null,
  authorizedByName: '',
  cancelReason: null,
};

test('detail hiển thị các trường cơ bản', () => {
  const html = renderToStaticMarkup(<MovementOrderDetail row={baseRow} />);
  assert.ok(html.includes('AAAAAAAA'), 'mã lệnh');
  assert.ok(html.includes('Nháp'), 'nhãn trạng thái DRAFT');
  assert.ok(html.includes('MSCU1234567'), 'số container');
  assert.ok(html.includes('MF001'), 'manifestNo');
  assert.ok(html.includes('MBL001'), 'mblNumber');
  assert.ok(html.includes('HBL001'), 'hblNumber');
  assert.ok(html.includes('Công ty ABC'), 'consigneeName');
  assert.ok(html.includes('Nguyễn Văn A'), 'createdByName');
  assert.ok(html.includes('01/12/2026 08:00'), 'createdAt Vietnam time UTC+7');
  assert.ok(!html.includes('Quá hạn'), 'không có badge quá hạn khi DRAFT không có hạn');
});

test('detail hiển thị badge Quá hạn khi AUTHORIZED và đã qua hạn', () => {
  const overdueRow: MovementOrderRow = {
    ...baseRow,
    status: 'AUTHORIZED',
    expiresAt: '2026-01-01T00:00:00.000Z',
    authorizedAt: '2026-01-01T01:30:00.000Z',
    authorizedByName: 'Trần Văn B',
  };
  // Date.now() tại thời điểm chạy test (2026-12-13) > 2026-01-01T00:00Z → overdue = true
  const html = renderToStaticMarkup(<MovementOrderDetail row={overdueRow} now={Date.now()} />);
  assert.ok(html.includes('Quá hạn'), 'badge quá hạn');
  assert.ok(html.includes('Đã duyệt'), 'nhãn AUTHORIZED');
  assert.ok(html.includes('Trần Văn B'), 'authorizedByName');
});

test('detail lệnh đã huỷ hiển thị lý do huỷ', () => {
  const html = renderToStaticMarkup(
    <MovementOrderDetail row={{ ...baseRow, status: 'CANCELLED', cancelReason: 'Sai số container' }} />,
  );
  assert.match(html, /<dt[^>]*>Lý do huỷ<\/dt><dd[^>]*>Sai số container<\/dd>/);
});

test('detail lệnh đã huỷ không ghi lý do hiển thị gạch ngang', () => {
  const html = renderToStaticMarkup(<MovementOrderDetail row={{ ...baseRow, status: 'CANCELLED' }} />);
  assert.match(html, /<dt[^>]*>Lý do huỷ<\/dt><dd[^>]*>—<\/dd>/);
});

test('detail lệnh chưa huỷ không có dòng lý do huỷ', () => {
  assert.doesNotMatch(renderToStaticMarkup(<MovementOrderDetail row={baseRow} />), /Lý do huỷ/);
});
