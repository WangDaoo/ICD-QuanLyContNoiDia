import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkQueueTask } from '../../types';
import { workQueueCsv, workQueueRoleNames } from './work-queue-csv';

const task = (overrides: Partial<WorkQueueTask>): WorkQueueTask => ({
  id: 't-1',
  taskType: 'GATE_IN',
  urgency: 'OVERDUE',
  title: 'Tiếp nhận container',
  subtitle: 'Xe 51C-12345',
  containerNumber: 'MSCU6639870',
  containerVisitId: 'visit-1',
  assignedRoles: ['GATE_OPERATOR', 'SUPERVISOR'] as WorkQueueTask['assignedRoles'],
  deadline: '2026-12-18T03:30:00.000Z',
  timeRemainingText: 'Quá hạn 2 giờ',
  ...overrides,
});

test('work queue CSV lists the given tasks with Vietnamese labels, Vietnam-time deadline and a BOM', () => {
  const csv = workQueueCsv([
    task({}),
    task({ id: 't-2', taskType: 'TROUBLE_CASE', urgency: 'NORMAL', containerNumber: 'TGHU1234567', title: 'Duyệt sự cố, chốt vào' }),
  ]);
  assert.ok(csv.startsWith('\uFEFF'), 'Excel needs the UTF-8 BOM');
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length, 3, 'header plus one line per task');
  assert.equal(lines[0], 'Mức độ,Loại nghiệp vụ,Container,Công việc,Chi tiết,Vai trò phụ trách,Hạn xử lý,Thời gian còn lại');
  assert.equal(lines[1], 'Quá hạn,Tiếp nhận vào cổng,MSCU6639870,Tiếp nhận container,Xe 51C-12345,"GATE_OPERATOR, SUPERVISOR",18/12/2026 10:30,Quá hạn 2 giờ');
  assert.match(lines[2], /^Bình thường,Duyệt sự cố chốt chặn,TGHU1234567,"Duyệt sự cố, chốt vào",/);
});

test('work queue CSV has a label for every task type and urgency', () => {
  const types: WorkQueueTask['taskType'][] = ['GATE_IN', 'YARD_ASSIGN', 'YARD_OPERATIONS', 'BILLING', 'GATE_OUT', 'HANDOVER_REVIEW', 'REPAIR', 'RELEASE_ORDER', 'TROUBLE_CASE'];
  const urgencies: WorkQueueTask['urgency'][] = ['OVERDUE', 'HIGH', 'MEDIUM', 'NORMAL'];
  const csv = workQueueCsv(types.flatMap((taskType) => urgencies.map((urgency) => task({ taskType, urgency }))));
  assert.doesNotMatch(csv, /undefined/);
  for (const raw of [...types, ...urgencies]) assert.doesNotMatch(csv, new RegExp(`(^|,)${raw}(,|$)`, 'm'), `${raw} must be labelled`);
});

test('work queue roles are shown by their Vietnamese names, unknown codes as they are', () => {
  assert.equal(workQueueRoleNames(['OPERATOR', 'GATE_STAFF']), 'Nhân viên vận hành, Nhân viên cổng');
  assert.equal(
    workQueueRoleNames(['ADMIN', 'MANAGER', 'YARD_STAFF', 'AGENT', 'CONSIGNEE']),
    'Quản trị viên, Quản lý, Nhân viên bãi, Đại lý, Chủ hàng',
  );
  assert.equal(workQueueRoleNames(['GATE_OPERATOR']), 'GATE_OPERATOR');
});

test('work queue CSV lists the responsible roles by their Vietnamese names', () => {
  const lines = workQueueCsv([task({ assignedRoles: ['OPERATOR', 'GATE_STAFF'] })]).slice(1).trimEnd().split('\r\n');
  assert.match(lines[1], /,"Nhân viên vận hành, Nhân viên cổng",/);
});
