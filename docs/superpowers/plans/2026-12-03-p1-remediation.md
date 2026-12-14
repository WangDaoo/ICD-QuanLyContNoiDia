# ICD P1 remediation implementation plan

> **For agentic workers:** Use subagent-driven-development for independent implementation and review. The user's request authorizes implementation of the existing audit recommendations. Keep changes in the primary icd-management working tree; do not modify alternate projects or reset existing data.

**Goal:** Correct every P1 finding in the 2026-12-03 audit, beginning with billing, payment consistency and data scope, and report fresh verification evidence.

**Architecture:** Preserve module ownership and existing contracts unless a corrective action requires a documented additive endpoint. Load and assert state inside transactions, use stable row-lock ordering, fail closed on missing financial configuration, and preserve replay outcomes. Tests first for each defect, then focused changes, integration review and full regression.

**Tech Stack:** NestJS, Prisma/MySQL, React/Vite, React Native/Expo, Jest, Node test/tsx.

## Scope and ownership

- [x] Billing owner: F01/B02/B03, C02 and C03. Own billing calculator/policy/calculation/readiness/service-order/invoice files and their tests. Root owns payment service/tests; coordinate interfaces. Verify five working free days and payment cutoff against specification, configure existing settings, reject missing tariffs, propagate transaction clients, serialize SO transitions with core visit locks.
- [x] Root: F02/F03/F04 and related scope paths. Own PaymentService, payment tests and Container services/tests. Lock visits then invoice rows in stable order, re-read balances, enforce site scope on reads; validate document chain in the same transaction; rejected duplicate visits must not alter master data.
- [x] Partner/integration owner: F10/F11/F14 and C04. Own partner external command/query/idempotency and EDI dispatcher/tests. DRAFT must remain private. Serialize successful canonical response/status and business writes atomically; preserve failed response outcomes and races; retry due FAILED messages using CAS.
- [x] Frontend owner: F07/F08/F09/F12/F13. Own relevant Web components/context and Mobile auth/cache. Correct partner scopes; scan raw signed QR before confirmation independent of creation rights; allow ARRIVED/IN_PROGRESS; require loaded POD detail and human review; bind offline profile restoration to current tab/session identity. Follow existing UI patterns and meaningful component/logic tests.
- [x] Yard owner (next available slot): F05/F06. Own inspection resolution/readiness and movement validation. Preserve inspection history using an explicit audited resolution action, expose it to authorized operators in existing UI, and recheck all slot compatibility at completion. Coordinate UI wiring with frontend owner.

## Verification workflow

- [x] For each group, add regression scenarios and run them before implementation; retain red/green output under audit/reports/2026-12-03-p1-fixes.
- [x] Run focused Jest tests with `pnpm --filter @icd/api test --runInBand --runTestsByPath <changed specs>`; keep command exit codes and complete logs.
- [x] Run Web/shared tests using installed tsx and apps/web/tsconfig.json; Mobile tests using `pnpm --filter @icd/mobile test`.
- [x] Cross-review specification compliance and code quality, especially transaction boundaries, scope, locks and replay error behavior.
- [x] Run `pnpm -r typecheck`, API lint, full API Jest, Web/shared tests, Mobile tests and relevant builds after integration.
- [x] Use an isolated DB only for database mutation/race tests, if available; never migrate/seed/reset a running user database. Document what was actually run.
- [x] Record corrected behavior, regression evidence, remaining P2 issues and environmental verification limits. No automatic commit/push/deployment.

## Acceptance scenarios

Billing: first hour within free days costs no storage; Friday/weekend boundaries; exact/generic/missing tariff; fully paid storage cutoff; calculator failure blocks readiness; recalc after confirmation rejected.

Payments/data: two allocations cannot overspend an invoice; sum allocations equals paidAmount; same reference does not create a second payment; site A cannot read payment or reference documents/site B; duplicate visit rejection leaves master unchanged.

Gate/Web: GATE_STAFF with use permission can scan and confirm a genuine QR; stale/wrong/expired QR rejected by backend; second container of IN_PROGRESS truck is accepted; partner keys use exact canonical scopes; POD review cannot approve while detail loading/failed.

Partner/EDI: DRAFT invisible through list/detail even with requested DRAFT filter; same key/body replays identical status/date/body; conflicting key/body rejects; transaction rollback cannot leave changed handover without its outcome; FAILED message retries once due, concurrent workers claim only once.

Yard/Mobile: resolve completed HOLD with actor/reason/history and readiness recheck; completed movement rejects changed type/weight/reefer slot; two Expo Web tabs preserve independent offline identities/cache.
