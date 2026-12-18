import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContainerState, ContainerVisit } from '../../types';
import { CONTAINER_STATE_LABELS, containerVisitsCsv } from './container-csv';

const visit: ContainerVisit = {
  id: 'visit-1',
  containerId: 'container-1',
  containerNumber: 'MSCU6639870',
  containerType: '40HC',
  state: 'IN_YARD',
  consigneeId: 'consignee-1',
  consigneeName: 'Công ty Minh Long, chi nhánh 2',
  shippingLine: 'MSC',
  manifestNo: 'MNF-001',
  mblNumber: 'MBL-01',
  hblNumber: 'HBL-01',
  manifestSeal: 'SEAL-1',
  grossWeightKg: 21000,
  currentLocation: 'A-02-03-1',
  gateInAt: '2026-12-18T03:30:00.000Z',
  workflowStage: 'IN_YARD',
};

test('container CSV lists the loaded visits with Vietnamese headers and labels', () => {
  const csv = containerVisitsCsv([visit]);
  const [header, row] = csv.replace(/^\uFEFF/, '').split('\r\n');
  assert.ok(csv.startsWith('\uFEFF'), 'Excel needs the UTF-8 BOM to read Vietnamese text');
  assert.equal(
    header,
    'Số container,Loại,Chủ hàng,Hãng tàu,Manifest,MBL,HBL,Vị trí bãi,Trạng thái,Giai đoạn luồng,Vào cổng,Ra cổng',
  );
  assert.equal(
    row,
    'MSCU6639870,40HC,"Công ty Minh Long, chi nhánh 2",MSC,MNF-001,MBL-01,HBL-01,A-02-03-1,Đang ở bãi,Đã vào,18/12/2026 10:30,—',
  );
});

test('container CSV leaves empty location and stage cells blank instead of printing undefined', () => {
  const row = containerVisitsCsv([{ ...visit, currentLocation: undefined, workflowStage: null }])
    .replace(/^\uFEFF/, '')
    .split('\r\n')[1];
  assert.doesNotMatch(row, /undefined|null/);
  assert.match(row, /,HBL-01,,Đang ở bãi,,18\/12\/2026 10:30,—$/);
});

test('every container state has a Vietnamese label', () => {
  const states: ContainerState[] = [
    'PENDING', 'AUTHORIZED', 'IN_YARD', 'IN_STRIPPING', 'STRIPPED',
    'UNDER_INSPECTION', 'GATE_PASS_ISSUED', 'EXITED', 'CANCELLED',
  ];
  for (const state of states) assert.ok(CONTAINER_STATE_LABELS[state], `${state} needs a label`);
});
