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
export function canAccessWebTab(user: { permissionCodes?: string[]; role?: string }, tab: string) {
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
