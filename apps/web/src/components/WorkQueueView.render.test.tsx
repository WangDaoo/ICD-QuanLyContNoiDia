import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { User, WorkQueueTask } from '../types';
import { WorkQueueView } from './WorkQueueView';

const currentUser: User = {
  id: 'u-1',
  name: 'Điều độ',
  email: 'ops@test.local',
  role: 'OPERATOR',
  roleCodes: ['OPERATOR'],
  active: true,
  permissionCodes: ['work_queue.read'],
} as User;

const task: WorkQueueTask = {
  id: 't-1',
  taskType: 'GATE_IN',
  urgency: 'HIGH',
  title: 'Tiếp nhận container',
  subtitle: 'Xe 51C-12345',
  containerNumber: 'MSCU6639870',
  containerVisitId: 'visit-1',
  assignedRoles: ['OPERATOR'] as WorkQueueTask['assignedRoles'],
  deadline: '2026-12-18T03:30:00.000Z',
  timeRemainingText: 'Còn 2 giờ',
};

function exportButton(workQueue: WorkQueueTask[]): string {
  const html = renderToStaticMarkup(
    <AppContext.Provider value={{ currentUser, workQueue, resourceStatus: {}, isLoading: false } as unknown as AppContextType}>
      <WorkQueueView onNavigate={() => {}} />
    </AppContext.Provider>,
  );
  const button = html.match(/<button[^>]*>(?:(?!<\/button>).)*Xuất CSV(?:(?!<\/button>).)*<\/button>/s)?.[0];
  assert.ok(button, 'the work queue offers a CSV export');
  return button;
}

test('work queue CSV export is disabled when no task matches, since it exports the loaded list', () => {
  assert.match(exportButton([]), /disabled=""/);
});

test('work queue CSV export is enabled when tasks are listed', () => {
  assert.doesNotMatch(exportButton([task]), /disabled=""/);
});
