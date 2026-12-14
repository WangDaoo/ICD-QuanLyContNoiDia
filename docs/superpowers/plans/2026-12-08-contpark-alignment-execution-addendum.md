# ContPark Alignment — Execution Addendum (overrides the plan where they conflict)

> Applies to `docs/superpowers/plans/2026-12-08-contpark-alignment.md` and
> `docs/superpowers/specs/2026-12-08-contpark-alignment-design.md`.
> Purpose: make Streams A–E truly independent when run in parallel on the same checkout.
> If this addendum and the plan disagree, **this addendum wins**.

## X-1. Git / environment rules (all steps)
- Branch `feat/logistics-interface-refresh` has ~220 uncommitted WIP files. **Never** run `git commit`, `git stash`,
  `git checkout`, `git reset`, `git clean`, `git restore`, or create worktrees. Never revert someone else's edits.
- Do not run `pnpm install` / add dependencies. Use only libraries already in each package.json.
- Database: MySQL dev DB on localhost:3306, URL in root `.env` (read by `apps/api/prisma.config.ts`).
  Only Step 0 touches migrations. Allowed: `prisma migrate dev --create-only --name contpark_alignment`, review/fix
  the SQL, then `prisma migrate deploy`, then `prisma generate`. **Never** run `prisma migrate reset`, `db push
  --force-reset`, or accept any prompt that drops data. If Prisma reports drift or wants a reset: do NOT apply;
  instead write the migration SQL with `prisma migrate diff` into a new migration folder, run `prisma generate`
  only, and report it.
- Streams must not edit `schema.prisma`. If a stream truly needs a schema change, it records it under
  "Schema requests" in its report instead.

## X-2. Role mapping (plan used non-existent role names)
Real roles (`apps/api/src/common/constants/role-codes.constants.ts`): ADMIN, MANAGER, OPERATOR, GATE_STAFF,
YARD_STAFF, AGENT, CONSIGNEE.

| Plan name | Real role |
|---|---|
| OPS_ADMIN | ADMIN (already gets `Object.values(PERMISSION_CODES)`) |
| YARD_SUPERVISOR | MANAGER |
| YARD_OPERATOR | YARD_STAFF |
| GATE_STAFF | GATE_STAFF |
| BILLING_STAFF | OPERATOR |
| CONSIGNEE / AGENT | CONSIGNEE / AGENT |

Mobile Repair tab visible to YARD_STAFF, MANAGER, ADMIN (via permission checks, not role names, where the app
already uses permission-based guards).

## X-3. Backend module ownership (no stream edits `app.module.ts`)
Step 0 creates a **skeleton module file** (`@Module({})`, empty) for every new module and registers it in
`app.module.ts` once. Each stream then fills its own module file (controllers/providers/imports). Streams never
touch `app.module.ts`.

| New module (skeleton by Step 0) | Owner |
|---|---|
| `modules/eir/eir.module.ts` | A |
| `modules/container-damages/container-damages.module.ts` | A |
| `modules/user-saved-filters/user-saved-filters.module.ts` | B |
| `modules/repair/repair.module.ts` | C |
| `modules/release-orders/release-orders.module.ts` | D |
| `modules/depot-orders/depot-orders.module.ts` | D |
| `modules/portal/portal.module.ts` (GET /portal/containers, /portal/invoices, GET+POST /portal/release-orders) | D |
| `modules/work-instructions/work-instructions.module.ts` | E |
| `modules/truck-appointments/truck-appointments.module.ts` | E |
| `modules/trouble-gate/trouble-gate.module.ts` (GET trouble-gate list + `PUT /containers/:visitId/clear-trouble-gate`) | E |

Existing modules edited by exactly one stream: `billing/billing.module.ts` → D (register InvoiceVoidService,
ProformaService); `edi/edi.module.ts` → E; `yard/yard.module.ts` → E; `gate-in/gate-in.module.ts` → A (if needed).

Route decisions (resolving spec/plan inconsistencies):
- Proforma: `GET /billing/proforma?containerVisitId=<id>` (estimate for a visit, no persistence) owned by D.
  Keep spec's `GET /billing/invoices/:id/proforma` too (proforma for the invoice's visit). Inspector (B) calls the
  `containerVisitId` variant.
- CEDEX lookup: `GET /master-data/cedex-codes` — implemented in **Step 0** (master-data controller/service +
  `prisma/seed/data/cedex-codes.data.ts`).
- All other routes: exactly as spec §7.1. Every route must use the repo's existing auth/permission decorators.

## X-4. Web ownership (no stream edits App.tsx / AppContext / navigation / types.ts)
- Step 0 creates **placeholder components** (real file, simple Vietnamese empty-state) for all 7 new views:
  `EirView.tsx` (A), `TroubleGateView.tsx` (E), `GateSchedulingView.tsx` (E), `RepairView.tsx` (C),
  `ReleaseOrdersView.tsx` (D), `DepotOrdersView.tsx` (D), `CustomerPortalView.tsx` (D), and wires them into
  `App.tsx` with real lazy imports. Streams overwrite their own placeholder files. Step 6 does not touch App.tsx
  unless integration fails.
- Step 0 fully implements `apps/web/src/components/ExportButton.tsx` (B and D both just import it).
- Data fetching: new views **fetch their own data** with `apiClient` from `services/api/client.ts` (pattern:
  `ReportsView.tsx`) plus a per-feature service file `apps/web/src/services/api/<feature>.service.ts` owned by
  the stream (eir/container-damages → A, saved-filters → B, repair → C, release-orders/depot-orders/portal/
  billing extras → D (billing extras in a NEW file `billing-extras.service.ts`; do not edit `billing.service.ts`),
  work-instructions/truck-appointments/edi-templates/yard-zones/trouble-gate → E (new files; do not edit
  existing `edi.service.ts`/`yard.service.ts` — create `edi-templates.service.ts`, `yard-zones.service.ts`).
  Use `useApp()` only for currentUser/permissions/existing collections. **Do not edit `AppContext.tsx`,
  `services/api/index.ts`, `packages/api-client`.**
- `apps/web/src/types.ts`: Step 0 adds all new view-layer types from spec §10. Streams may not edit it; if a
  type is missing, declare it locally in the stream's own service file.
- Permission/read-permission tables (`services/permissions.ts`, `read-permissions.ts`, `write-permissions.ts`)
  are Step 0 only. Tests for those (`*.test.ts`) must be updated by Step 0 if they enumerate tabs/routes.

## X-5. Mobile ownership
- Step 0: `navigation/types.ts` (all new param lists: Gate `DamageEntry`, Yard `YardWI`/`YardWIDetail`,
  `RepairStackParamList`, `RepairTab`), `features/auth/permissions.ts`, `types/api.types.ts` (all new mobile
  types), a **placeholder** `navigation/RepairNavigator.tsx` (named export `RepairNavigator`), and the
  `MainTabNavigator.tsx` wiring of RepairTab with permission guard. Stream C overwrites RepairNavigator.
- Streams create new API files in `apps/mobile/src/services/api/` (`eir.api.ts`/`damage.api.ts` → A,
  `repair.api.ts` → C, `work-instructions.api.ts` → E) following the existing mobile api pattern; they do not edit
  existing mobile api files or `api.types.ts`.

## X-6. UI fidelity rules (ContPark-equivalent, all streams)
- All user-facing text Vietnamese; identifiers English (RULES.md).
- Reuse existing design tokens/components in `apps/web/src/components/ui` (or equivalent) and spec §3 tokens added
  to `index.css` by Step 0. Dense, data-first tables, status chips with state colors, right slide-in inspector
  (Escape closes), filter bar on top of lists, primary action top-right, confirmation dialog for destructive or
  state-changing actions (authorize, approve, void, cancel), empty/loading/error/forbidden states.
- Each view honours permissions (hide or disable actions when the user lacks the permission code).

## X-7. Verification per stream
- API: write `*.spec.ts` unit tests next to new services (jest, existing mocking style); run
  `pnpm --filter @icd/api test -- --runInBand --testPathPattern="<pattern>"`.
- Typecheck: `pnpm --filter @icd/api typecheck`, `pnpm --filter @icd/web typecheck`,
  `pnpm --filter @icd/mobile typecheck`. Other streams edit concurrently — **only fix errors in files you own**;
  list foreign errors in the report.

## X-8. Step 6 (integration) — reduced scope
Full typecheck/test/build of all packages, fix cross-stream integration errors (any file, minimal edits),
`npx prisma validate`, web `vite build`, and a smoke check that all new tabs render.
