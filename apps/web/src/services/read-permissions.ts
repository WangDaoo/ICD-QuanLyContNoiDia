// Mirrors internal API GET controller permissions; the server remains authoritative.
// Regenerate with: node audit/tools/sync-web-read-permissions.mjs
// Every listed permission is required (PermissionsGuard uses "every"); [] means login only.
import { isExternalOnly } from './customer-scope';

const READ_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    "/admin/master-data",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/clearing-agents",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/clearing-agents/:id",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/consignees",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/consignees/:id",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/shipping-lines",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/shipping-lines/:id",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/transporters",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/master-data/transporters/:id",
    [
      "master_data.read"
    ]
  ],
  [
    "/admin/partner-api-logs",
    [
      "partner_api_log.read"
    ]
  ],
  [
    "/admin/partner-api-logs/:id",
    [
      "partner_api_log.read"
    ]
  ],
  [
    "/admin/partner-clients",
    [
      "partner_client.manage"
    ]
  ],
  [
    "/admin/partner-clients/:id",
    [
      "partner_client.manage"
    ]
  ],
  [
    "/admin/permissions",
    [
      "roles.read"
    ]
  ],
  [
    "/admin/roles",
    [
      "roles.read"
    ]
  ],
  [
    "/admin/roles/:roleId",
    [
      "roles.read"
    ]
  ],
  [
    "/admin/service-types",
    [
      "billing.read"
    ]
  ],
  [
    "/admin/settings",
    [
      "settings.read"
    ]
  ],
  [
    "/admin/tariffs",
    [
      "billing.read"
    ]
  ],
  [
    "/admin/tariffs/:id",
    [
      "billing.read"
    ]
  ],
  [
    "/admin/users",
    [
      "users.read"
    ]
  ],
  [
    "/admin/users/:userId",
    [
      "users.read"
    ]
  ],
  [
    "/audit-logs",
    [
      "audit.read"
    ]
  ],
  [
    "/audit-logs/entity/:entityType/:entityId",
    [
      "audit.read"
    ]
  ],
  [
    "/audit-logs/request/:requestId",
    [
      "audit.read"
    ]
  ],
  [
    "/auth/me",
    []
  ],
  [
    "/containers",
    [
      "container.read"
    ]
  ],
  [
    "/containers/:containerVisitId/billing",
    [
      "billing.read"
    ]
  ],
  [
    "/containers/:visitId",
    [
      "container.read"
    ]
  ],
  [
    "/containers/:visitId/events",
    [
      "container.read"
    ]
  ],
  [
    "/containers/:visitId/gate-in-context",
    [
      "gate_in.create"
    ]
  ],
  [
    "/containers/:visitId/gate-pass",
    [
      "container.read"
    ]
  ],
  [
    "/containers/:visitId/gate-pass/readiness",
    [
      "container.read"
    ]
  ],
  [
    "/containers/:visitId/gate-passes",
    [
      "container.read"
    ]
  ],
  [
    "/containers/:visitId/handover-summary",
    [
      "handover.read"
    ]
  ],
  [
    "/containers/:visitId/holds",
    [
      "operational_hold.read"
    ]
  ],
  [
    "/containers/:visitId/reception",
    [
      "container.read"
    ]
  ],
  [
    "/containers/:visitId/yard/location",
    [
      "yard.read"
    ]
  ],
  [
    "/containers/:visitId/yard/operations/active-summary",
    [
      "yard.read"
    ]
  ],
  [
    "/containers/:visitId/yard/recommendations",
    [
      "yard.read"
    ]
  ],
  [
    "/containers/work-queue",
    []
  ],
  [
    "/containers/work-queue/stats",
    []
  ],
  [
    "/customer-warehouses",
    [
      "master_data.read"
    ]
  ],
  [
    "/customer-warehouses/:id",
    [
      "master_data.read"
    ]
  ],
  [
    "/gate-passes",
    [
      "container.read"
    ]
  ],
  [
    "/gate-passes/:gatePassId/qr",
    [
      "gate_pass.create"
    ]
  ],
  [
    "/gate/truck-visits",
    [
      "truck_visit.read"
    ]
  ],
  [
    "/gate/truck-visits/:visitId",
    [
      "truck_visit.read"
    ]
  ],
  [
    "/handovers",
    [
      "handover.read"
    ]
  ],
  [
    "/handovers/:id",
    [
      "handover.read"
    ]
  ],
  [
    "/handovers/partner-clients",
    [
      "handover.create"
    ]
  ],
  [
    "/integrations/edi/acks",
    [
      "edi.read"
    ]
  ],
  [
    "/integrations/edi/acks/:id",
    [
      "edi.read"
    ]
  ],
  [
    "/integrations/edi/alerts",
    [
      "edi.read"
    ]
  ],
  [
    "/integrations/edi/alerts/:id",
    [
      "edi.read"
    ]
  ],
  [
    "/integrations/edi/outbox",
    [
      "edi.read"
    ]
  ],
  [
    "/integrations/edi/outbox/:id",
    [
      "edi.read"
    ]
  ],
  [
    "/integrations/edi/routes",
    [
      "edi.read"
    ]
  ],
  [
    "/invoices",
    [
      "billing.read"
    ]
  ],
  [
    "/invoices/:id",
    [
      "billing.read"
    ]
  ],
  [
    "/manifests",
    [
      "manifest.read"
    ]
  ],
  [
    "/manifests/:manifestId",
    [
      "manifest.read"
    ]
  ],
  [
    "/manifests/:manifestId/master-bls",
    [
      "manifest.read"
    ]
  ],
  [
    "/manifests/:manifestId/master-bls/:mblId/house-bls",
    [
      "manifest.read"
    ]
  ],
  [
    "/movement-orders",
    [
      "movement_order.read"
    ]
  ],
  [
    "/movement-orders/:orderId",
    [
      "movement_order.read"
    ]
  ],
  [
    "/notifications/history",
    []
  ],
  [
    "/operational-holds/:holdId",
    [
      "operational_hold.read"
    ]
  ],
  [
    "/payments",
    [
      "billing.read"
    ]
  ],
  [
    "/payments/:id",
    [
      "billing.read"
    ]
  ],
  [
    "/reports/container-turnover",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/export.xlsx",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/gate-activity",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/handovers",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/outstanding-debt",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/revenue",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/summary",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/yard-inventory/current",
    [
      "reports.read"
    ]
  ],
  [
    "/reports/yard-inventory/eod",
    [
      "reports.read"
    ]
  ],
  [
    "/service-orders",
    [
      "billing.read"
    ]
  ],
  [
    "/service-orders/:id",
    [
      "billing.read"
    ]
  ],
  [
    "/yard/blocks",
    [
      "yard.read"
    ]
  ],
  [
    "/yard/bookings",
    [
      "yard.read"
    ]
  ],
  [
    "/yard/bookings/:id",
    [
      "yard.read"
    ]
  ],
  [
    "/yard/inspections",
    [
      "yard.read"
    ]
  ],
  [
    "/yard/inspections/:id",
    [
      "yard.read"
    ]
  ],
  [
    "/yard/movements",
    [
      "yard.read"
    ]
  ],
  [
    "/yard/movements/:id",
    [
      "yard.read"
    ]
  ],
  [
    "/yard/slots",
    [
      "yard.read"
    ]
  ],
  // ContPark alignment — new GET endpoints
  ["/admin/master-data/cedex-codes", ["master_data.read"]],
  ["/eir", ["eir.read"]],
  ["/eir/:id", ["eir.read"]],
  ["/eir/:id/damages", ["eir.read"]],
  ["/containers/:visitId/eir", ["eir.read"]],
  ["/repair-estimates", ["repair.read"]],
  ["/repair-estimates/:id", ["repair.read"]],
  ["/repair-work-orders", ["repair.read"]],
  ["/repair-work-orders/:id", ["repair.read"]],
  ["/release-orders", ["release_order.read"]],
  ["/release-orders/:id", ["release_order.read"]],
  ["/depot-orders", ["depot_order.read"]],
  ["/depot-orders/:id", ["depot_order.read"]],
  ["/portal/containers", ["portal.read"]],
  ["/portal/containers/:visitId", ["portal.read"]],
  ["/portal/invoices", ["portal.read"]],
  ["/portal/release-orders", ["portal.read"]],
  ["/truck-appointments", ["truck_appointment.manage"]],
  ["/truck-appointments/:id", ["truck_appointment.manage"]],
  ["/edi-templates", ["edi_template.manage"]],
  ["/edi-templates/:id", ["edi_template.manage"]],
  ["/yard-zones", ["yard.configure"]],
  ["/yard-zones/:id", ["yard.configure"]],
  ["/work-instructions", ["work_instruction.execute"]],
  ["/work-instructions/:id", ["work_instruction.execute"]]
];

// Login-only routes that the service still refuses to external-only accounts.
const INTERNAL_ONLY_ROUTES: ReadonlySet<string> = new Set(["/containers/work-queue","/containers/work-queue/stats"]);

// Routes whose API handler is @CustomerScoped(): the service filters them by the caller's consignee,
// so the PermissionsGuard lets linked external-only accounts through (still permission-checked).
const CUSTOMER_SCOPED_ROUTES: ReadonlySet<string> = new Set([
  "/portal/containers",
  "/portal/invoices",
  "/portal/release-orders",
  "/release-orders",
  "/release-orders/:id",
]);

const rules = READ_ROUTES.map(([route, permissions]) => {
  const segments = route.split('/').filter(Boolean);
  return {
    route,
    permissions,
    params: segments.filter(segment => segment.startsWith(':')).length,
    literals: segments.filter(segment => !segment.startsWith(':')).length,
    pattern: new RegExp('^' + route.replace(/:[^/]+/g, '[^/]+') + '$'),
  };
}).sort((a, b) => a.params - b.params || b.literals - a.literals);

function matchRule(path: string) {
  const [pathname = ''] = path.split('?');
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return rules.find(rule => rule.pattern.test(normalized));
}

/** Permissions required to GET an API path (without query); undefined when the route is unknown. */
export function requiredReadPermissions(path: string): readonly string[] | undefined {
  return matchRule(path)?.permissions;
}

/**
 * False only when the route is known and the actor definitely lacks one of its permissions,
 * so the UI can skip a request the API would reject with 403. Unknown routes stay allowed.
 *
 * External-only accounts (CONSIGNEE or AGENT without any internal role) mirror the API
 * PermissionsGuard: permissioned routes are denied unless the account is linked to a consignee
 * and the route is customer-scoped; then the normal permission check applies.
 * The external check runs before the wildcard check (matching API guard order).
 */
export function canReadRoute(
  user: { permissionCodes?: string[]; roleCodes?: string[]; consigneeId?: string | null } | null | undefined,
  path: string,
): boolean {
  const rule = matchRule(path);
  if (!rule) return true;
  const externalOnly = isExternalOnly(user);
  if (externalOnly && INTERNAL_ONLY_ROUTES.has(rule.route)) return false;
  const required = rule.permissions;
  if (required.length === 0) return true;
  if (externalOnly && !(user?.consigneeId && CUSTOMER_SCOPED_ROUTES.has(rule.route))) return false;
  const granted = user?.permissionCodes ?? [];
  if (granted.includes('*')) return true;
  return required.every(permission => granted.includes(permission));
}
