import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HandoverStatus } from '../types';
import {
  HANDOVER_STATUS_LABELS,
  handoverConfirmationLabel,
  handoverForVisit,
  handoverNextStep,
  handoverStatusLabel,
  visitToOpenAfterCreate,
} from './handover-status';

const STATUSES: HandoverStatus[] = [
  'DRAFT',
  'READY_FOR_HANDOVER',
  'PARTNER_ACCEPTED',
  'IN_TRANSIT',
  'PARTNER_CONFIRMED',
  'ICD_CONFIRMED',
  'COMPLETED',
  'PARTNER_REJECTED',
  'DELIVERY_FAILED',
  'DISPUTED',
  'CANCELLED',
];

test('every handover status has a Vietnamese label instead of the raw code', () => {
  for (const status of STATUSES) {
    const label = HANDOVER_STATUS_LABELS[status];
    assert.ok(label, status);
    assert.notEqual(label, status);
    assert.doesNotMatch(label, /^[A-Z_]+$/, `${status} → ${label}`);
  }
  assert.equal(handoverStatusLabel('IN_TRANSIT'), 'Đang vận chuyển');
  assert.equal(handoverStatusLabel('PARTNER_CONFIRMED'), 'Chờ duyệt POD');
});

test('an unknown status from the server is shown as is', () => {
  assert.equal(handoverStatusLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});

test('every confirmation type has a Vietnamese label', () => {
  for (const type of ['PARTNER_ACCEPTED', 'IN_TRANSIT', 'WAREHOUSE_RECEIVED', 'DELIVERY_FAILED', 'ICD_CONFIRMED', 'DISPUTE']) {
    assert.doesNotMatch(handoverConfirmationLabel(type), /[A-Z]{2,}_[A-Z]|^[A-Z]+$/, type);
  }
  assert.equal(handoverConfirmationLabel('WAREHOUSE_RECEIVED'), 'Kho đã nhận hàng');
  assert.equal(handoverConfirmationLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
});

test('every handover status explains the next step without codes', () => {
  for (const status of Object.keys(HANDOVER_STATUS_LABELS)) {
    const text = handoverNextStep(status);
    assert.ok(text.length > 0, `${status} has a next step`);
    assert.doesNotMatch(text, /[A-Z]+_[A-Z]+|token/, status);
  }
});

test('the steps that wait for the partner say how to refresh', () => {
  for (const status of ['READY_FOR_HANDOVER', 'PARTNER_ACCEPTED', 'IN_TRANSIT']) {
    assert.match(handoverNextStep(status), /"Tải lại dữ liệu"/, status);
  }
  assert.doesNotMatch(handoverNextStep('DRAFT'), /Tải lại dữ liệu/);
});

test('a container opens its running handover, not a cancelled one', () => {
  const list = [
    { id: 'h-1', containerVisitId: 'v-1', status: 'CANCELLED' },
    { id: 'h-2', containerVisitId: 'v-1', status: 'DRAFT' },
    { id: 'h-3', containerVisitId: 'v-2', status: 'CANCELLED' },
  ];
  assert.equal(handoverForVisit(list, 'v-1')?.id, 'h-2');
  assert.equal(handoverForVisit(list, 'v-2'), undefined, 'a cancelled handover may be replaced');
  assert.equal(handoverForVisit(list, 'v-3'), undefined);
});

test('a running handover wins over a completed one of the same container', () => {
  const list = [
    { id: 'h-1', containerVisitId: 'v-1', status: 'COMPLETED' },
    { id: 'h-2', containerVisitId: 'v-1', status: 'IN_TRANSIT' },
  ];
  assert.equal(handoverForVisit(list, 'v-1')?.id, 'h-2');
  assert.equal(handoverForVisit(list.slice(0, 1), 'v-1')?.id, 'h-1');
});

test('a handover created just now is shown even before the list is reloaded with it', () => {
  const done = { id: 'h-1', containerVisitId: 'v-1', status: 'COMPLETED' };
  const created = { id: 'h-2', containerVisitId: 'v-1', status: 'DRAFT' };
  assert.equal(handoverForVisit([done], 'v-1', created)?.id, 'h-2');
  assert.equal(handoverForVisit([], 'v-1', created)?.id, 'h-2');
  assert.equal(handoverForVisit([done], 'v-1', { ...created, containerVisitId: 'v-2' })?.id, 'h-1', 'another container');
  const reloaded = { ...created, status: 'READY_FOR_HANDOVER' };
  assert.equal(handoverForVisit([reloaded], 'v-1', created)?.status, 'READY_FOR_HANDOVER', 'the list copy is newer');
});

test('creating a handover for another container leaves the requested destination', () => {
  assert.equal(visitToOpenAfterCreate({}, 'v-1'), undefined, 'no destination to leave');
  assert.equal(visitToOpenAfterCreate({ visitId: 'v-1' }, 'v-1'), undefined, 'already there');
  assert.equal(visitToOpenAfterCreate({ visitId: 'v-2' }, 'v-1'), 'v-1');
  assert.equal(visitToOpenAfterCreate({ handoverId: 'h-9' }, 'v-1'), 'v-1');
});
