import { ALL_TABS, type NavTabId } from './navigation-modules';
import type { WorkQueueTask } from './types';
const operationTypes = ['IN_YARD_BOOKING', 'YARD_MOVEMENT', 'CONTAINER_INSPECTION'] as const;
export type OperationType = typeof operationTypes[number];
export interface NavigationContext {
  operationType?: OperationType;
  operationId?: string;
  visitId?: string;
  handoverId?: string;
  gatePassId?: string;
  truckVisitId?: string;
  action?: 'create';
  estimateId?: string;
  workOrderId?: string;
  releaseOrderId?: string;
  depotOrderId?: string;
  workInstructionId?: string;
  stage?: string;
  /** Table filters handed to the target view's URL; read back by `useTableQuery`, not parsed into context. */
  containerNumber?: string;
  visitCode?: string;
  /** Status tab of the target table; `ALL` opens "Tất cả". */
  status?: string;
}
/** Which query key a bare id means on each tab. */
function idKey(tab: NavTabId): 'handoverId' | 'containerNumber' | 'visitId' {
  if (tab === 'handovers') return 'handoverId';
  if (tab === 'eir') return 'containerNumber';
  return 'visitId';
}
export function makeDestination(tab: NavTabId, id?: string, explicit: NavigationContext = {}): string {
  const context: NavigationContext = { ...explicit };
  if (id) context[idKey(tab)] = id;
  if (tab === 'truck-visits' && context.visitId) context.action = 'create';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(context)) if (value) params.set(key, value);
  return '/app/' + tab + (params.size ? '?' + params.toString() : '');
}
export function parseDestination(pathname: string, search: string): { tab: NavTabId; context: NavigationContext } {
  const candidate = pathname.split('/')[2];
  const tab = ALL_TABS.find(value => value === candidate) ?? 'dashboard';
  const params = new URLSearchParams(search);
  const context: NavigationContext = {};
  for (const key of [
    'visitId',
    'handoverId',
    'gatePassId',
    'truckVisitId',
    'operationId',
    'estimateId',
    'workOrderId',
    'releaseOrderId',
    'depotOrderId',
    'workInstructionId',
  ] as const) {
    const value = params.get(key);
    if (value && value.length <= 128 && !Array.from(value).some(character => character.charCodeAt(0) < 32)) context[key] = value;
  }
  const operationType = operationTypes.find(value => value === params.get('operationType'));
  if (operationType && context.operationId) context.operationType = operationType;
  else delete context.operationId;
  if (params.get('action') === 'create') context.action = 'create';
  return { tab, context };
}
export function isKnownAppPath(pathname: string): boolean {
  if (pathname === '/') return true;
  const [empty, prefix, segment, ...rest] = pathname.replace(/\/+$/, '').split('/');
  return empty === '' && prefix === 'app' && rest.length === 0 && ALL_TABS.some(t => t === segment);
}
export function taskDestination(task: WorkQueueTask): { tab: NavTabId; context: NavigationContext } {
  if (task.taskType === 'REPAIR') {
    return {
      tab: 'repair',
      context: {
        visitId: task.containerVisitId || undefined,
        estimateId: task.entityType === 'REPAIR_ESTIMATE' ? task.entityId : undefined,
        workOrderId: task.entityType === 'REPAIR_WORK_ORDER' ? task.entityId : undefined,
      },
    };
  }
  if (task.taskType === 'RELEASE_ORDER') {
    return {
      tab: 'release-orders',
      context: {
        releaseOrderId: task.entityType === 'RELEASE_ORDER' ? task.entityId : undefined,
      },
    };
  }
  if (task.taskType === 'TROUBLE_CASE') return { tab: 'trouble-gate', context: { visitId: task.containerVisitId || undefined } };
  if (task.taskType === 'HANDOVER_REVIEW') return { tab: 'handovers', context: { handoverId: task.entityType === 'TRANSPORT_HANDOVER' || task.entityType === 'HANDOVER' ? task.entityId : undefined } };
  if (task.taskType === 'GATE_OUT') return { tab: 'gate-pass', context: { gatePassId: task.entityType === 'GATE_PASS' ? task.entityId : undefined, visitId: task.containerVisitId || undefined } };
  if (task.taskType === 'YARD_OPERATIONS') {
    const operationType = operationTypes.find(value => value === task.entityType);
    return operationType && task.entityId
      ? { tab: 'yard', context: { operationType, operationId: task.entityId, visitId: task.containerVisitId || undefined } }
      : { tab: 'containers', context: { visitId: task.containerVisitId || undefined } };
  }
  const tab = task.taskType === 'GATE_IN' ? 'gate-in' : task.taskType === 'YARD_ASSIGN' ? 'yard' : task.taskType === 'BILLING' ? 'billing' : 'containers';
  return { tab, context: { visitId: task.containerVisitId || (task.entityType === 'CONTAINER_VISIT' ? task.entityId : undefined) } };
}
