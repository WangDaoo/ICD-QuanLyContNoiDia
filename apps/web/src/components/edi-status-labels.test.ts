import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EDI_MESSAGE_TYPES,
  ediAckStatusLabel,
  ediAlertStatusLabel,
  ediMessageTypeLabel,
  ediOutboxStatusLabel,
} from './edi-status-labels';

test('EDI send statuses read in Vietnamese', () => {
  assert.equal(ediOutboxStatusLabel('PENDING'), 'Chờ gửi');
  assert.equal(ediOutboxStatusLabel('PROCESSING'), 'Đang gửi');
  assert.equal(ediOutboxStatusLabel('SENT'), 'Đã gửi');
  assert.equal(ediOutboxStatusLabel('FAILED'), 'Gửi lỗi');
  assert.equal(ediOutboxStatusLabel('DEAD'), 'Ngừng gửi lại');
});

test('shipping line replies read in Vietnamese', () => {
  assert.equal(ediAckStatusLabel('ACCEPTED'), 'Hãng tàu đã nhận');
  assert.equal(ediAckStatusLabel('REJECTED'), 'Hãng tàu từ chối');
  assert.equal(ediAckStatusLabel('ERROR'), 'Phản hồi lỗi');
  assert.equal(ediAckStatusLabel('UNMATCHED'), 'Không khớp tin gửi');
});

test('EDI alert statuses read in Vietnamese', () => {
  assert.equal(ediAlertStatusLabel('OPEN'), 'Chưa xử lý');
  assert.equal(ediAlertStatusLabel('ACKNOWLEDGED'), 'Đã ghi nhận');
  assert.equal(ediAlertStatusLabel('RESOLVED'), 'Đã xử lý');
});

test('an unknown EDI status is shown as it came from the system', () => {
  assert.equal(ediOutboxStatusLabel('QUEUED'), 'QUEUED');
  assert.equal(ediAckStatusLabel('LATE'), 'LATE');
  assert.equal(ediAlertStatusLabel('MUTED'), 'MUTED');
});

test('EDI message types read in Vietnamese and keep the EDIFACT name', () => {
  assert.equal(ediMessageTypeLabel('CODECO_GATE_IN'), 'CODECO vào cổng');
  assert.equal(ediMessageTypeLabel('CODECO_GATE_OUT'), 'CODECO ra cổng');
  assert.equal(ediMessageTypeLabel('COREOR'), 'COREOR lệnh xuất hàng');
  assert.equal(ediMessageTypeLabel('IFTMIN'), 'IFTMIN');
  assert.deepEqual(EDI_MESSAGE_TYPES, ['CODECO_GATE_IN', 'CODECO_GATE_OUT', 'COREOR']);
});
