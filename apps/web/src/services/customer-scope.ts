/**
 * Customer (CONSIGNEE/AGENT) account scope, mirroring the API PermissionsGuard and portal checks.
 * Role codes come from /auth/me (AuthenticatedUser.roleCodes).
 */
type ScopeUser = { roleCodes?: string[]; consigneeId?: string | null } | null | undefined;

const CUSTOMER_ROLES = ['CONSIGNEE', 'AGENT'];
const INTERNAL_ROLES = ['ADMIN', 'MANAGER', 'OPERATOR', 'GATE_STAFF', 'YARD_STAFF'];

function hasCustomerRole(user: ScopeUser): boolean {
  return user?.roleCodes?.some((role) => CUSTOMER_ROLES.includes(role)) ?? false;
}

/** CONSIGNEE/AGENT without any internal role: the API only lets them call @CustomerScoped() endpoints. */
export function isExternalOnly(user: ScopeUser): boolean {
  return hasCustomerRole(user) && !(user?.roleCodes?.some((role) => INTERNAL_ROLES.includes(role)) ?? false);
}

export type PortalScope =
  | { kind: 'staff' }
  | { kind: 'customer'; consigneeId: string }
  | { kind: 'unlinked' };

/**
 * Whose data the customer portal may show. Any account with a customer role (even mixed with an
 * internal role) is locked to its own consignee, matching the API portal consignee check.
 */
export function portalScope(user: ScopeUser): PortalScope {
  if (!hasCustomerRole(user)) return { kind: 'staff' };
  return user?.consigneeId ? { kind: 'customer', consigneeId: user.consigneeId } : { kind: 'unlinked' };
}
