import 'reflect-metadata';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { Reflector } from '@nestjs/core';

import { CUSTOMER_SCOPED_KEY } from './common/constants/auth-metadata.constants';
import { PortalController } from './modules/portal/portal.controller';
import { ReleaseOrdersController } from './modules/release-orders/release-orders.controller';

/**
 * @CustomerScoped() lets pure customer accounts (CONSIGNEE/AGENT) past the
 * global PermissionsGuard. Only endpoints whose service filters by
 * actor.consigneeId may carry it — every other endpoint filters by ICD only and
 * would expose other consignees' data. Adding an endpoint here needs a
 * consignee-scoping test in its service first.
 */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

type Controller = { new (...args: never[]): object; prototype: object };

const reflector = new Reflector();

/** Resolves the flag the same way PermissionsGuard does: handler first, then class. */
function scopedHandlers(controller: Controller): string[] {
  const proto = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto)
    .filter(name => name !== 'constructor' && typeof proto[name] === 'function')
    .filter(
      name =>
        reflector.getAllAndOverride<boolean>(CUSTOMER_SCOPED_KEY, [
          proto[name] as () => unknown,
          controller,
        ]) === true,
    )
    .sort();
}

describe('customer-scoped endpoint allowlist', () => {
  it('is only used by the portal and release-order controllers', () => {
    const users = sourceFiles(__dirname)
      .filter(file => /^\s*@CustomerScoped\(/m.test(readFileSync(file, 'utf8')))
      .map(file => relative(__dirname, file).replace(/\\/g, '/'))
      .sort();

    expect(users).toEqual([
      'modules/portal/portal.controller.ts',
      'modules/release-orders/release-orders.controller.ts',
    ]);
  });

  it('is never applied to a whole controller class', () => {
    expect(Reflect.getMetadata(CUSTOMER_SCOPED_KEY, PortalController)).toBeUndefined();
    expect(Reflect.getMetadata(CUSTOMER_SCOPED_KEY, ReleaseOrdersController)).toBeUndefined();
  });

  it('opens every portal endpoint to customers', () => {
    expect(scopedHandlers(PortalController)).toEqual([
      'createReleaseOrder',
      'getContainers',
      'getInvoices',
      'getReleaseOrders',
    ]);
  });

  it('opens release-order list, detail and create, but not authorize or cancel', () => {
    expect(scopedHandlers(ReleaseOrdersController)).toEqual(['create', 'findById', 'findMany']);
  });
});
