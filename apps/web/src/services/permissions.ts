import { isExternalOnly } from './customer-scope';

const TAB_PERMISSIONS: Record<string, string[]> = {
  dashboard: [],
  'work-queue': [
    'truck_visit.read',
    'yard.read',
    'gate_in.create',
    'gate_pass.use',
    'billing.read',
    'handover.read',
  ],
  manifests: ['manifest.read'],
  containers: ['container.read'],
  'movement-orders': ['movement_order.read'],
  'truck-visits': ['truck_visit.read'],
  yard: ['yard.read'],
  billing: ['billing.read'],
  'gate-pass': ['gate_pass.create', 'gate_pass.use'],
  edi: ['edi.read'],
  handovers: ['handover.read'],
  'partner-clients': ['partner_client.manage'],
  'partner-api-logs': ['partner_api_log.read'],
  'master-data': ['master_data.read'],
  'users-roles': ['users.read', 'roles.read'],
  admin: ['reports.read'],
  reports: ['reports.read'],
  settings: ['settings.read'],
  activity: ['audit.read'],
  // ContPark alignment — new tabs
  eir: ['eir.read'],
  'trouble-gate': ['container.read'],
  'gate-scheduling': ['truck_appointment.manage'],
  repair: ['repair.read'],
  'release-orders': ['release_order.read'],
  'depot-orders': ['depot_order.read'],
  'customer-portal': ['portal.read'],
};
/**
 * Tabs whose page needs EVERY listed permission (TAB_PERMISSIONS needs any one).
 * `/app/gate-in` renders TruckVisitsView: GET /gate/truck-visits needs truck_visit.read and
 * GET /containers/:id/gate-in-context needs gate_in.create.
 */
const TAB_PERMISSIONS_ALL_OF: Record<string, string[]> = {
  'gate-in': ['truck_visit.read', 'gate_in.create'],
};
export function hasWebPermission(user: { permissionCodes?: string[] }, permission: string): boolean {
  return user.permissionCodes?.some(code => code === '*' || code === permission) ?? false;
}
/**
 * Tabs a pure customer account (CONSIGNEE/AGENT without an internal role) may open. Their pages
 * only call @CustomerScoped() endpoints; the API guard rejects customers everywhere else, even when
 * an administrator granted extra permissions to the customer roles. A customer not yet linked to a
 * consignee only gets the portal, which tells them to ask an administrator for the link.
 */
const CUSTOMER_TABS: ReadonlySet<string> = new Set(['dashboard', 'release-orders', 'customer-portal']);
const UNLINKED_CUSTOMER_TABS: ReadonlySet<string> = new Set(['dashboard', 'customer-portal']);
export function canAccessWebTab(
  user: { permissionCodes?: string[]; role?: string; roleCodes?: string[]; consigneeId?: string | null },
  tab: string,
) {
  if (isExternalOnly(user) && !(user.consigneeId ? CUSTOMER_TABS : UNLINKED_CUSTOMER_TABS).has(tab)) return false;
  const allOf = TAB_PERMISSIONS_ALL_OF[tab];
  if (allOf) return allOf.every((permission) => hasWebPermission(user, permission));
  const required = TAB_PERMISSIONS[tab];
  if (!required) return false;
  return (
    required.length === 0 ||
    required.some((p) => user.permissionCodes?.includes(p)) ||
    !!user.permissionCodes?.includes('*')
  );
}

export const TROUBLE_GATE_OVERRIDE_PERMISSION = 'trouble_gate.override';

export function canOverrideTroubleCase(user: Parameters<typeof hasWebPermission>[0]): boolean {
  return hasWebPermission(user, TROUBLE_GATE_OVERRIDE_PERMISSION);
}
