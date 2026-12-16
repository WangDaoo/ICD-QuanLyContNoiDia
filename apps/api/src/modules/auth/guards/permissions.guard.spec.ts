import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import {
  CUSTOMER_SCOPED_KEY,
  IS_PUBLIC_KEY,
  REQUIRED_PERMISSIONS_KEY,
} from '../../../common/constants/auth-metadata.constants';

interface GuardOptions {
  permissionCodes?: string[];
  consigneeId?: string | null;
  required?: string[];
  customerScoped?: boolean;
}

function guardFor(roleCodes: string[], options: GuardOptions = {}) {
  const {
    permissionCodes = ['container.read'],
    consigneeId = null,
    required = ['container.read'],
    customerScoped = false,
  } = options;
  const metadata: Record<string, unknown> = {
    [IS_PUBLIC_KEY]: false,
    [REQUIRED_PERMISSIONS_KEY]: required,
    [CUSTOMER_SCOPED_KEY]: customerScoped,
  };
  const reflector = { getAllAndOverride: jest.fn((key: string) => metadata[key]) };
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ user: { roleCodes, permissionCodes, consigneeId } }),
    }),
  } as unknown as ExecutionContext;
  return { guard: new PermissionsGuard(reflector as unknown as Reflector), context };
}

function errorCodeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ForbiddenException);
    return ((error as ForbiddenException).getResponse() as { code?: string }).code;
  }
  throw new Error('expected guard to throw');
}

describe('customer scope safeguard', () => {
  it.each(['CONSIGNEE', 'AGENT'])('does not expose all ICD containers to an unbound %s account', role => {
    const { guard, context } = guardFor([role]);
    expect(errorCodeOf(() => guard.canActivate(context))).toBe('CUSTOMER_SCOPE_NOT_CONFIGURED');
  });

  it.each(['CONSIGNEE', 'AGENT'])('still blocks an unbound %s account on a customer-scoped endpoint', role => {
    const { guard, context } = guardFor([role], { customerScoped: true });
    expect(errorCodeOf(() => guard.canActivate(context))).toBe('CUSTOMER_SCOPE_NOT_CONFIGURED');
  });

  it.each(['CONSIGNEE', 'AGENT'])(
    'blocks a linked %s account on an endpoint that does not filter by consignee',
    role => {
      const { guard, context } = guardFor([role], { consigneeId: 'cons-001', customerScoped: false });
      expect(errorCodeOf(() => guard.canActivate(context))).toBe('AUTH_PERMISSION_DENIED');
    },
  );

  it('blocks a linked customer on an unscoped endpoint even when an admin granted the permission', () => {
    const { guard, context } = guardFor(['CONSIGNEE'], {
      consigneeId: 'cons-001',
      permissionCodes: ['container.read', 'gate_pass.create'],
      required: ['gate_pass.create'],
    });
    expect(errorCodeOf(() => guard.canActivate(context))).toBe('AUTH_PERMISSION_DENIED');
  });

  it.each(['CONSIGNEE', 'AGENT'])('allows a linked %s account on a customer-scoped endpoint it has permission for', role => {
    const { guard, context } = guardFor([role], { consigneeId: 'cons-001', customerScoped: true });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('still enforces permissions for a linked customer on a customer-scoped endpoint', () => {
    const { guard, context } = guardFor(['CONSIGNEE'], {
      consigneeId: 'cons-001',
      customerScoped: true,
      permissionCodes: [],
    });
    expect(errorCodeOf(() => guard.canActivate(context))).toBe('AUTH_PERMISSION_DENIED');
  });

  it('lets a linked customer reach login-only endpoints (no permission required)', () => {
    const { guard, context } = guardFor(['CONSIGNEE'], { consigneeId: 'cons-001', required: [] });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('keeps internal staff access permission-controlled', () => {
    const allowed = guardFor(['GATE_STAFF']);
    expect(allowed.guard.canActivate(allowed.context)).toBe(true);
    const denied = guardFor(['GATE_STAFF'], { permissionCodes: [] });
    expect(errorCodeOf(() => denied.guard.canActivate(denied.context))).toBe('AUTH_PERMISSION_DENIED');
  });

  it('treats mixed internal + customer accounts as internal staff', () => {
    const { guard, context } = guardFor(['OPERATOR', 'CONSIGNEE'], { consigneeId: null, customerScoped: false });
    expect(guard.canActivate(context)).toBe(true);
  });
});
