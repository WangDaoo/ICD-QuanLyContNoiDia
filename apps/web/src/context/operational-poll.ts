const routes: Record<string, string[]> = {
  dashboard: ['containerVisits', 'yardSlots', 'truckVisits', 'ediMessages'],
  containers: ['containerVisits'],
  manifests: ['manifests'],
  'movement-orders': ['movementOrders'],
  'truck-visits': ['truckVisits'],
  'gate-in': ['truckVisits', 'containerVisits'],
  yard: ['yardSlots', 'yardMovements', 'bookings', 'inspections'],
  'gate-pass': ['containerVisits'],
  billing: ['serviceOrders', 'invoices', 'payments'],
  handovers: ['handovers'],
  'partner-clients': ['partnerClients'],
  'partner-api-logs': ['partnerApiLogs'],
  activity: ['auditLogs'],
  edi: ['ediMessages', 'ediRoutes', 'ediAlerts'],
  'users-roles': ['managedUsers', 'roles'],
  'master-data': ['shippingLines', 'consignees', 'clearingAgents', 'transporters'],
};

export function resourcesForPoll(tab: string, financialDue: boolean): string[] {
  const keys = ['notifications', 'workQueue', ...(routes[tab] ?? [])];
  if (tab === 'dashboard' && financialDue) keys.push('invoices');
  return keys;
}
export function pollAllowed(
  visible: boolean,
  online: boolean,
  interacting: boolean,
  busy: boolean,
) {
  return visible && online && !interacting && !busy;
}
