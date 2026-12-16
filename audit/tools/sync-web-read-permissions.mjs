// Generates apps/web/src/services/read-permissions.ts from the NestJS controllers.
// Usage (from the repository root): node audit/tools/sync-web-read-permissions.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(resolve('audit/tools/runtime/package.json'));
const ts = require('typescript');

const constants = readFileSync('apps/api/src/common/constants/permission-codes.constants.ts', 'utf8');
const codes = Object.fromEntries([...constants.matchAll(/(\w+):\s*'([^']+)'/g)].map(match => [match[1], match[2]]));

const rows = [];
const customerScoped = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) { walk(file); continue; }
    if (!entry.name.endsWith('.controller.ts')) continue;
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    // Imported name by local name, e.g. `import { PERMISSION_CODES as P }` maps "P" to "PERMISSION_CODES",
    // so aliased decorators and permission constants are read like the plain ones.
    const importedNames = new Map(
      source.statements
        .filter(ts.isImportDeclaration)
        .flatMap(declaration => {
          const bindings = declaration.importClause?.namedBindings;
          return bindings && ts.isNamedImports(bindings) ? [...bindings.elements] : [];
        })
        .map(element => [element.name.text, (element.propertyName ?? element.name).text]),
    );
    const decorators = (node, name) =>
      (ts.getDecorators(node) || [])
        .map(d => d.expression)
        .filter(d => ts.isCallExpression(d) && ts.isIdentifier(d.expression))
        .filter(d => (importedNames.get(d.expression.text) ?? d.expression.text) === name);
    const permissionsOf = node => {
      const decorator = decorators(node, 'Permissions')[0];
      return decorator ? decorator.arguments.map(argument => {
        if (
          !ts.isPropertyAccessExpression(argument) ||
          !ts.isIdentifier(argument.expression) ||
          importedNames.get(argument.expression.text) !== 'PERMISSION_CODES'
        ) {
          throw new Error(`Unsupported @Permissions argument ${argument.getText(source)} in ${file}`);
        }
        return argument.name.text;
      }) : undefined;
    };
    const isPublic = node => decorators(node, 'Public').length > 0;
    const isCustomerScoped = node => decorators(node, 'CustomerScoped').length > 0;
    // Only plain string paths are understood; anything else would silently produce a wrong route.
    const pathOf = decorator => {
      const argument = decorator?.arguments[0];
      if (!argument) return '';
      if (!ts.isStringLiteralLike(argument)) {
        throw new Error(`Unsupported route argument ${argument.getText(source)} in ${file}`);
      }
      return argument.text;
    };
    for (const declaration of source.statements.filter(ts.isClassDeclaration)) {
      // Nest only registers routes on @Controller classes; helper classes in the same file are skipped.
      const controller = decorators(declaration, 'Controller')[0];
      if (!controller) continue;
      const prefix = pathOf(controller);
      const classPermissions = permissionsOf(declaration);
      for (const method of declaration.members.filter(ts.isMethodDeclaration)) {
        const route = decorators(method, 'Get')[0];
        if (!route) continue;
        const path = '/' + [prefix, pathOf(route)].filter(Boolean).join('/');
        if (path.startsWith('/v1/external') || path.startsWith('/partner')) continue;
        if (isPublic(method) || isPublic(declaration)) continue;
        const permissions = (permissionsOf(method) ?? classPermissions ?? []).map(name => {
          if (!codes[name]) throw new Error(`Unknown permission ${name} on GET ${path}`);
          return codes[name];
        });
        const normalized = path.replace(/\/+$/, '') || '/';
        rows.push([normalized, permissions]);
        // The guard reads the flag from the handler, then the class (Reflector.getAllAndOverride).
        if (isCustomerScoped(method) || isCustomerScoped(declaration)) customerScoped.push(normalized);
      }
    }
  }
}
walk(resolve('apps/api/src'));
rows.sort((a, b) => a[0].localeCompare(b[0]));
customerScoped.sort((a, b) => a.localeCompare(b));

// Login-only routes whose service still rejects external-only accounts (CUSTOMER_SCOPE_NOT_CONFIGURED).
// WorkQueueService.getWorkQueue enforces this without a @Permissions decorator; getStats delegates to it.
const internalOnly = ['/containers/work-queue', '/containers/work-queue/stats'];
for (const route of internalOnly) {
  if (!rows.some(([path]) => path === route)) throw new Error(`Internal-only route ${route} no longer exists`);
}
const workQueueService = readFileSync('apps/api/src/modules/work-queue/work-queue.service.ts', 'utf8');
if (!workQueueService.includes('CUSTOMER_SCOPE_NOT_CONFIGURED')) {
  throw new Error('WorkQueueService no longer rejects external-only accounts; update internalOnly');
}

// GET routes marked @CustomerScoped(): PermissionsGuard lets linked external-only accounts through
// because their services filter by the caller's consignee. canReadRoute below mirrors that check.
const permissionsGuard = readFileSync('apps/api/src/modules/auth/guards/permissions.guard.ts', 'utf8');
if (!permissionsGuard.includes('CUSTOMER_SCOPED_KEY')) {
  throw new Error('PermissionsGuard no longer reads @CustomerScoped(); update canReadRoute and customerScoped');
}
for (const route of customerScoped) {
  if (internalOnly.includes(route)) throw new Error(`Route ${route} is both customer-scoped and internal-only`);
}
const customerScopedList = customerScoped.length
  ? `[\n${customerScoped.map(route => `  ${JSON.stringify(route)},`).join('\n')}\n]`
  : '[]';

const content = `// Mirrors internal API GET controller permissions; the server remains authoritative.
// Regenerate with: node audit/tools/sync-web-read-permissions.mjs
// Every listed permission is required (PermissionsGuard uses "every"); [] means login only.
import { isExternalOnly } from './customer-scope';

const READ_ROUTES: ReadonlyArray<readonly [string, readonly string[]]> = ${JSON.stringify(rows, null, 2)};

// Login-only routes that the service still refuses to external-only accounts.
const INTERNAL_ONLY_ROUTES: ReadonlySet<string> = new Set(${JSON.stringify(internalOnly)});

// Routes whose API handler is @CustomerScoped(): the service filters them by the caller's consignee,
// so the PermissionsGuard lets linked external-only accounts through (still permission-checked).
const CUSTOMER_SCOPED_ROUTES: ReadonlySet<string> = new Set(${customerScopedList});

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
  const normalized = pathname.replace(/\\/+$/, '') || '/';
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
`;
writeFileSync('apps/web/src/services/read-permissions.ts', content);
console.log('Canonical internal read routes:', rows.length);
