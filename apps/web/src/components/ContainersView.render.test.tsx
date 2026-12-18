import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppContext } from '../context/app-context.shared';
import type { AppContextType } from '../context/AppContext';
import type { ContainerState, ContainerVisit, User } from '../types';
import { ContainersView } from './ContainersView';
import { CONTAINER_STATE_LABELS } from './containers/container-csv';

const currentUser: User = {
  id: 'u-1',
  name: 'Điều độ',
  email: 'ops@test.local',
  role: 'OPERATOR',
  roleCodes: ['OPERATOR'],
  active: true,
  permissionCodes: ['container.read'],
} as User;

const visit = {
  id: 'visit-1',
  containerId: 'container-1',
  containerNumber: 'MSCU6639870',
  containerType: '40HC',
  state: 'IN_YARD',
  consigneeId: 'consignee-1',
  consigneeName: 'Minh Long',
  shippingLine: 'MSC',
  manifestNo: 'MNF-001',
  mblNumber: 'MBL-01',
  hblNumber: 'HBL-01',
  manifestSeal: 'SEAL-1',
  grossWeightKg: 21000,
} as ContainerVisit;

function renderContainers(containerVisits: ContainerVisit[]): string {
  const value = {
    currentUser,
    containerVisits,
    manifests: [],
    consignees: [],
    holds: [],
    invoices: [],
    gatePasses: [],
    handovers: [],
    movementOrders: [],
    resourceStatus: {},
    isLoading: false,
  } as unknown as AppContextType;
  return renderToStaticMarkup(
    <AppContext.Provider value={value}>
      <ContainersView onNavigate={() => {}} />
    </AppContext.Provider>,
  );
}

function exportButton(containerVisits: ContainerVisit[]): string {
  const html = renderContainers(containerVisits);
  const button = html.match(/<button[^>]*>(?:(?!<\/button>).)*Xuất CSV(?:(?!<\/button>).)*<\/button>/s)?.[0];
  assert.ok(button, 'the container list offers a CSV export');
  return button;
}

test('container CSV export is disabled when no container is listed, since it exports the loaded list', () => {
  assert.match(exportButton([]), /disabled=""/);
});

test('container CSV export is enabled when containers are listed', () => {
  assert.doesNotMatch(exportButton([visit]), /disabled=""/);
});

const ALL_STATES = Object.keys(CONTAINER_STATE_LABELS) as ContainerState[];

test('every container state shows its Vietnamese badge, never the raw state code', () => {
  const visits = ALL_STATES.map((state, index) => ({ ...visit, id: `visit-${index}`, containerNumber: `MSCU000000${index}`, state }));
  const badges = [...renderContainers(visits).matchAll(/class="container-state-badge[^"]*">([^<]*)<\/span>/g)].map((match) => match[1]);
  assert.deepEqual([...badges].sort(), ALL_STATES.map((state) => CONTAINER_STATE_LABELS[state]).sort());
});

test('the container state filter offers every state, including stripping and cancelled', () => {
  const select = renderContainers([visit]).match(/<select aria-label="Lọc trạng thái container"[\s\S]*?<\/select>/)?.[0];
  assert.ok(select, 'the container list has a state filter');
  const values = [...select.matchAll(/<option value="([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(values, ['ALL', ...ALL_STATES]);
});
