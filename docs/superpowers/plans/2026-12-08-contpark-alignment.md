# ContPark Alignment — Implementation Plan
> Generated: 2026-12-08  
> Design doc: `docs/superpowers/specs/2026-12-08-contpark-alignment-design.md`  
> Branch: feat/logistics-interface-refresh  
> No git operations during planning phase. All streams operate on the same checkout on disjoint file sets.

---

## Overview

This plan converts the ContPark alignment design spec into a sequenced implementation. The work is split into:

- **Step 0 (Foundation)**: sequential setup that every stream depends on — schema migration, permission codes, shared types, navigation shell
- **Streams A–E (parallel)**: each stream owns a disjoint set of files and delivers a coherent feature slice
- **Step 6 (Integration)**: cross-stream wiring, AppContext assembly, final typecheck + test run

### Priority Coverage
- **P1** (all): Container Inspector slide-in, Saved Filters, EIR with damage diagram, Export from list views
- **P2** (all): M&R/Repair module, Billing summary in inspector, Color-coded grids, Mobile Work Queue improvements, EDI message timeline
- **P3**: Listed at end, deferred to future plan

---

## Step 0 — Foundation (sequential, blocks all streams)

> These files touch everything. Complete Step 0 before starting any stream.

**Checklist:**

- [ ] 0-A: Extend Prisma schema (`apps/api/prisma/schema.prisma`)
  - Add all new enums from design spec §4.1
  - Add all new models from design spec §4.2
  - Add additive fields on existing models from design spec §4.3
  - Add `@relation` directives for `ContainerVisit.shippingLineId` and `ContainerVisit.depotOrderId` per design spec §4.3 Prisma back-relation note; also add back-relations `containerVisits ContainerVisit[]` on `ShippingLine` and ensure `DepotOrder.visits ContainerVisit[]` matches the §4.2 declaration
  - Run `npx prisma validate` after every FK field addition — all `@relation` directives must be symmetric before proceeding
  - Run `npx prisma migrate dev --name contpark-alignment` after editing
  - Fix any MySQL 8 `conditionCode` cleansing SQL (in migration file) per design spec §4.4 note 1
- [ ] 0-A-cleanup: Update `conditionCode` typing in 3 existing files (triggered by schema change `ContainerReception.conditionCode String? → ContainerConditionCode?`):
  - `apps/api/src/modules/containers/services/container-visit-transition.service.ts` — change `conditionCode?: string` to `conditionCode?: ContainerConditionCode`
  - `apps/api/src/modules/gate-in/dto/create-container-reception.dto.ts` — change `conditionCode?: string` to `conditionCode?: ContainerConditionCode`
  - `apps/api/src/modules/gate-in/gate-in.service.ts` — change `conditionCode?: string` to `conditionCode?: ContainerConditionCode`
  - Import `ContainerConditionCode` from `@prisma/client` in each file

- [ ] 0-B: Permission codes (`apps/api/src/common/constants/permission-codes.constants.ts`)
  - Add all 15 new permission codes from design spec §7.2

- [ ] 0-C: Seed data
  - `apps/api/prisma/seed/data/permissions.data.ts` — add new Permission rows
  - `apps/api/prisma/seed/data/role-permissions.data.ts` — assign new permissions to roles:
    - `OPS_ADMIN`: all new permissions
    - `YARD_SUPERVISOR`: work_instruction.execute, repair.read, repair.create, repair.approve, release_order.read, eir.read
    - `YARD_OPERATOR`: work_instruction.execute, repair.execute, eir.read, eir.create
    - `GATE_STAFF`: eir.read, eir.create, truck_appointment.manage
    - `BILLING_STAFF`: release_order.read, release_order.create, release_order.authorize, depot_order.read, billing.manage
    - `CONSIGNEE` / `AGENT`: portal.read, release_order.read, release_order.create
  - `apps/api/prisma/seed/data/cedex-codes.data.ts` — add static CEDEX component/damage/repair lookup array with Vietnamese descriptions; this is read-only seed reference data served by `GET /master-data/cedex-codes`

- [ ] 0-D: Shared types (`packages/shared-types/src/index.ts`)
  - Add all new interfaces from design spec §10 (including `BillingLineItem` and `ProformaResult`)
  - Add new enum literal types: `ContainerConditionCode`, `SealStatus`, `DamageFace`, `EirType`, `WorkInstructionType`, `WorkInstructionStatus`, `RepairEstimateStatus`, `ContainerRepairStatus`, `RepairStandard`, `DamageType`, `RepairMethod`, `AppointmentStatus`, `TariffDirection`, `EdiTemplateEventType`, `ReleaseOrderStatus`, `ReleaseOrderItemStatus`, `DepotOrderStatus`, `SessionType`, `YardZoneType`
  - **TYPE CONVENTION (mandatory):** `packages/shared-types` is used for type exports only; all new view components and mobile screens in this plan MUST import view-layer types from `apps/web/src/types.ts` (web) and `apps/mobile/src/types/api.types.ts` (mobile), following the existing pattern. `packages/shared-types` exports are for API-contract types shared between backend and frontend packages. Stream implementers must NOT add new local type files that duplicate these — either extend `apps/web/src/types.ts` or import from `@icd/shared-types`.

- [ ] 0-E: Navigation shell (`apps/web/src/components/Sidebar.tsx` + `apps/web/src/navigation.ts` + `apps/web/src/types.ts`)
  - In `apps/web/src/types.ts`: extend `TaskType` union with `| 'REPAIR' | 'RELEASE_ORDER'` — this is required before `navigation.ts` can reference these values without TypeScript error `'This condition will always return false since the types … and "REPAIR" have no overlap'`
  - Add new `NavTabId` values: `eir`, `trouble-gate`, `gate-scheduling`, `repair`, `release-orders`, `depot-orders`, `customer-portal`
  - Restructure sidebar groups per design spec §5.2
  - Add HOLD count badge on containers item (count from `containers.filter(c => c.holds?.length)`)
  - Extend `NavigationContext` with `estimateId`, `workOrderId`, `releaseOrderId`, `depotOrderId`, `workInstructionId`
  - Add new tabs to `tabs` array in `navigation.ts`
  - Add `taskDestination` cases for `REPAIR` and `RELEASE_ORDER` task types

- [ ] 0-F: Permission routing (`apps/web/src/services/permissions.ts` + `read-permissions.ts`)
  - `TAB_PERMISSIONS` entries for all 7 new tabs
  - `READ_PERMISSIONS` GET routes for all new endpoints from design spec §7.1

- [ ] 0-G: App.tsx lazy imports + renderContent stubs
  - Import (lazy) and add `renderContent` cases for all 7 new view components (use a placeholder `<div>` for now)

- [ ] 0-H: `apps/web/src/index.css` — add CSS variables for state colors from design spec §3

- [ ] 0-I: `apps/api/src/app.module.ts` — register new NestJS modules (stubs: `EirModule`, `RepairModule`, `ReleaseOrderModule`, `DepotOrderModule`, `WorkInstructionModule`, `TruckAppointmentModule`, `UserSavedFilterModule`)
- [ ] 0-J: `apps/api/src/modules/containers/constants/container-event-types.constants.ts` — add `TROUBLE_GATE_REDIRECT` and `TROUBLE_GATE_CLEARED` event type constants (shared infrastructure needed by both `GateInService` in Stream A and `TroubleGateView` in Stream E)

**Foundation files:**
```
apps/api/prisma/schema.prisma
apps/api/prisma/seed/data/permissions.data.ts
apps/api/prisma/seed/data/role-permissions.data.ts
apps/api/prisma/seed/data/cedex-codes.data.ts                                      # CEDEX lookup (read-only seed)
apps/api/src/common/constants/permission-codes.constants.ts
apps/api/src/modules/containers/constants/container-event-types.constants.ts        # add TROUBLE_GATE_REDIRECT, TROUBLE_GATE_CLEARED
apps/api/src/modules/containers/services/container-visit-transition.service.ts      # conditionCode String? → ContainerConditionCode?
apps/api/src/modules/gate-in/dto/create-container-reception.dto.ts                  # conditionCode String? → ContainerConditionCode?
apps/api/src/modules/gate-in/gate-in.service.ts                                     # conditionCode String? → ContainerConditionCode?
apps/api/src/app.module.ts
packages/shared-types/src/index.ts
apps/web/src/types.ts                                                                # extend TaskType + | 'REPAIR' | 'RELEASE_ORDER'
apps/web/src/components/Sidebar.tsx
apps/web/src/navigation.ts
apps/web/src/services/permissions.ts
apps/web/src/services/read-permissions.ts
apps/web/src/App.tsx
apps/web/src/index.css
apps/mobile/src/navigation/types.ts
apps/mobile/src/features/auth/permissions.ts
```
> **Note — MainTabNavigator.tsx is NOT a foundation file.** Step 0 adds `RepairTab` and `RepairStackParamList` to `apps/mobile/src/navigation/types.ts` only (types compile with no component import at this stage). The actual `MainTabNavigator.tsx` wiring that imports `RepairNavigator` moves to Step 6 Integration, after Stream C delivers `RepairNavigator.tsx`.

**Done criteria for Step 0:**
- `npx prisma validate` passes with zero errors
- `pnpm -r typecheck` passes (no type errors introduced by shared types changes)
- All new NavTabId values compile in Sidebar without errors
- Sidebar renders all 6 groups without crash (new view stubs show empty divs)

---

## Stream A — EIR + Damage Diagram (P1-3)

**Owner:** gate/EIR specialist  
**Depends on:** Step 0 complete

**Files owned (disjoint from other streams):**
```
apps/api/src/modules/eir/                        # new module
  eir.module.ts
  eir.controller.ts
  services/eir.service.ts
  dtos/create-eir.dto.ts
  dtos/query-eir.dto.ts
apps/api/src/modules/container-damages/           # new module
  container-damages.module.ts
  container-damages.controller.ts
  services/container-damages.service.ts
  dtos/create-container-damage.dto.ts
apps/web/src/components/EirView.tsx               # new view
apps/web/src/components/yard/ContainerDiagram.tsx # new: 6-face SVG diagram component
apps/mobile/src/navigation/GateNavigator.tsx      # add DamageEntry screen
apps/mobile/src/features/gate-in/screens/GateInFormScreen.tsx   # add EIR capture
apps/mobile/src/features/gate-in/screens/DamageEntryScreen.tsx  # new screen
apps/api/src/modules/gate-in/gate-in.service.ts                 # Phase 2 edits: EirRecord creation + TROUBLE_GATE_REDIRECT emission (Step 0 owns Phase 1: conditionCode type fix only)
```

**Checklist:**
- [ ] A-1: Create `EirModule` with `EirController` (GET /eir, POST /eir, GET /eir/:id) + `EirService`
- [ ] A-2: Create `ContainerDamagesModule` (POST /container-damages, GET /container-damages)
- [ ] A-3: Wire `EirModule` + `ContainerDamagesModule` into `app.module.ts` (remove stub)
- [ ] A-4: `ContainerDiagram.tsx` — SVG 6-face container with clickable damage zones; each face renders `ContainerDamageSummary[]` as color-coded overlays; faces: ROOF, FLOOR, LEFT_SIDE, RIGHT_SIDE, FRONT_DOOR, REAR
- [ ] A-5: `EirView.tsx` — list EIR records with filters (date range, condition code, container number); row click opens slide-in panel showing `ContainerDiagram` with `ContainerDamageSummary[]` already filtered by `eirRecordId` (not `containerVisitId`) — this ensures only damages from this specific EIR are shown, not from all visits; add small 'Xem tất cả hư hỏng' link to show cross-EIR damage history
- [ ] A-6: `GateInFormScreen.tsx` — add "Ghi nhận thiệt hại" button after photo capture step; navigates to `DamageEntryScreen` passing the new EIR's id as `eirRecordId`
- [ ] A-7: `DamageEntryScreen.tsx` — 2-step: (1) tap face on `ContainerDiagram`, (2) fill damage form (CEDEX component/damage/repair codes + UI display classification, photo, severity); saves `ContainerDamage` via API with `eirRecordId` populated from the in-progress EIR; returns to GateInForm with damage count badge
- [ ] A-8: `EirService.createEir` — in same NestJS transaction: create `EirRecord`, then call `GateInService` to set `ContainerReception.eirRecordId` to the new EIR's id (one-direction cross-reference per design spec §4.4 note 5)

**Test commands:**
```bash
rtk jest --testPathPattern="eir|container-damage" --runInBand
```

**Done criteria:**
- POST /eir creates record + returns id
- GET /eir/:id returns damage list
- `EirView.tsx` compiles with no TypeScript errors
- `ContainerDiagram.tsx` renders all 6 faces without crash
- Mobile `DamageEntryScreen` navigates from GateInForm and returns

---

## Stream B — Container Inspector Slide-in + Saved Filters + Export (P1-1, P1-2, P1-4)

**Owner:** web UI specialist  
**Depends on:** Step 0 complete

**Files owned (disjoint from other streams):**
```
apps/web/src/components/ContainersView.tsx         # refactor modal → slide-in
apps/web/src/components/ContainerInspector.tsx     # new: slide-in panel component
apps/web/src/components/SavedFilterBar.tsx         # new: saved filter UI component
apps/web/src/components/ExportButton.tsx           # new: reusable export button
apps/web/src/components/WorkQueueView.tsx          # add export + saved filters
apps/web/src/components/TruckVisitsView.tsx        # add export + saved filters
apps/api/src/modules/user-saved-filters/           # new module
  user-saved-filters.module.ts
  user-saved-filters.controller.ts
  services/user-saved-filters.service.ts
  dtos/create-user-saved-filter.dto.ts
```

**Checklist:**
- [ ] B-1: `ContainerInspector.tsx` — slide-in panel fixed to right edge; tabs: Thông tin (summary), Sự kiện (events), Giữ hàng (holds), Hóa đơn (billing summary), Vị trí (yard), **Hư hỏng** (Damages); dismiss with Escape or click X; list shifts `mr-96` on `md+` when open. The **Hư hỏng** tab loads `ContainerDamage[]` for the visit's most recent gate-in EIR (via `GET /container-damages?eirRecordId=<most-recent-gate-in-eir-id>`) and renders `ContainerDiagram` inline; at the bottom of the tab include a small "Xem EIR" link that opens the full `EirView` slide-in filtered to this container — this is a secondary navigation action, not the primary tab content
- [ ] B-2: `ContainersView.tsx` — replace `ModalOverlay` Container360 with `ContainerInspector`; row click opens inspector (does NOT navigate away); double-click or "Mở chi tiết" opens full-page view
- [ ] B-3: Billing summary tab in `ContainerInspector` — calls `GET /billing/invoices?containerVisitId=:id` and shows total outstanding, last payment date, days in storage, estimated storage charge (via `GET /billing/invoices/:id/proforma`)
- [ ] B-4: `SavedFilterBar.tsx` — input (filter name), Save button, list of saved filters as blue chips; on select applies filter JSON to table; uses `GET /user-saved-filters?view=containers` + `POST /user-saved-filters` + `DELETE /user-saved-filters/:id`
- [ ] B-5: Integrate `SavedFilterBar` into `ContainersView`, `WorkQueueView`, `TruckVisitsView`
- [ ] B-6: `ExportButton.tsx` — takes `label`, `fetchUrl` (with current filter params), `filename`; triggers download via `fetch` + `createObjectURL`; reuses pattern from `ReportsView.tsx`
- [ ] B-7: Add `ExportButton` to `ContainersView`, `WorkQueueView`, `TruckVisitsView` only. **Do NOT touch `BillingView.tsx` in Stream B** — `BillingView.tsx` is exclusively owned by Stream D. Stream B delivers `ExportButton.tsx` as a standalone component; Stream D (D-12) imports and renders it inside `BillingView`. See D-12 for the dependency note.
- [ ] B-8: `UserSavedFiltersModule` — CRUD endpoints, scoped to `currentUser.id`; no cross-user access
- [ ] B-9: Wire `UserSavedFiltersModule` into `app.module.ts` (remove stub)

**Test commands:**
```bash
rtk jest --testPathPattern="user-saved-filter" --runInBand
```

**Done criteria:**
- `ContainerInspector` renders without crashing; list remains visible while inspector is open
- Saved filter save/load round-trip works in browser
- Export button in `ContainersView` downloads a CSV with current filter applied
- No regression in existing `ContainersView` permission guards

---

## Stream C — Repair Module: Estimates + Work Orders (P2-1)

**Owner:** M&R specialist  
**Depends on:** Step 0 complete

**Files owned (disjoint from other streams):**
```
apps/api/src/modules/repair/                      # new module
  repair.module.ts
  repair-estimates.controller.ts
  repair-work-orders.controller.ts
  services/repair-estimate.service.ts
  services/repair-work-order.service.ts
  dtos/create-repair-estimate.dto.ts
  dtos/create-repair-estimate-item.dto.ts
  dtos/query-repair-estimates.dto.ts
apps/web/src/components/RepairView.tsx             # new view
apps/mobile/src/navigation/RepairNavigator.tsx     # new navigator
apps/mobile/src/features/repair/                   # new feature dir
  screens/RepairHomeScreen.tsx
  screens/RepairDetailScreen.tsx
```

**Checklist:**
- [ ] C-1: `RepairEstimateService` — CRUD + state machine transitions (submit, approve, reject); `approve` triggers `RepairWorkOrder` creation in same transaction
- [ ] C-2: `RepairWorkOrderService` — start (sets `startedAt`, validates `assignedToId`), complete (sets `completedAt`, validates all items done)
- [ ] C-3: `RepairEstimatesController` (GET/POST `/repair-estimates`, PUT `/:id/submit`, PUT `/:id/approve`, PUT `/:id/reject`)
- [ ] C-4: `RepairWorkOrdersController` (GET `/repair-work-orders`, PUT `/:id/start`, PUT `/:id/complete`)
- [ ] C-5: Wire `RepairModule` into `app.module.ts` (remove stub)
- [ ] C-6: `RepairView.tsx` — table of estimates; tabs: Chờ duyệt / Đã duyệt / Từ chối / Đang thực hiện; row expands to show items + approve/reject buttons (for authorized users); shows `RepairWorkOrder` status when approved
- [ ] C-7: `RepairNavigator.tsx` — stack navigator: `RepairHome` → `RepairDetail`
- [ ] C-8: `RepairHomeScreen.tsx` — mobile list of estimates assigned to this site; swipe to start work order
- [ ] C-9: `RepairDetailScreen.tsx` — estimate items + approve/reject for supervisor; start/complete work steps for technician
- [ ] C-10: Stream C does **not** modify `MainTabNavigator.tsx` — the `RepairNavigator.tsx` delivered by Stream C is wired into `MainTabNavigator.tsx` in Step 6 Integration (after Stream C is merged). Stream C must export `RepairNavigator` as a named export so Step 6 can import it cleanly.

**Test commands:**
```bash
rtk jest --testPathPattern="repair" --runInBand
```

**Done criteria:**
- Full state machine round-trip: DRAFT → SUBMITTED → APPROVED → work order PENDING → IN_PROGRESS → COMPLETED
- `REJECTED → DRAFT` revision cycle works
- Approval creates `RepairWorkOrder` atomically
- `RepairView.tsx` compiles without TypeScript errors
- Mobile `RepairHomeScreen` lists estimates correctly

---

## Stream D — Release Orders + Depot Orders + Billing Extras (P2, P1-4)

**Owner:** billing/logistics specialist  
**Depends on:** Step 0 complete

**Files owned (disjoint from other streams):**
```
apps/api/src/modules/release-orders/              # new module
  release-orders.module.ts
  release-orders.controller.ts
  services/release-order.service.ts
  dtos/create-release-order.dto.ts
apps/api/src/modules/depot-orders/                # new module
  depot-orders.module.ts
  depot-orders.controller.ts
  services/depot-order.service.ts
  dtos/create-depot-order.dto.ts
apps/api/src/modules/billing/services/invoice-void.service.ts   # new service
apps/api/src/modules/billing/services/proforma.service.ts       # new service
apps/api/src/modules/billing/payments.controller.ts             # add void + proforma endpoints
apps/web/src/components/ReleaseOrdersView.tsx     # new view
apps/web/src/components/DepotOrdersView.tsx       # new view
apps/web/src/components/BillingView.tsx           # add void invoice action + proforma display
```

**Checklist:**
- [ ] D-1: `ReleaseOrderService` — create (validates consignee exists), authorize (validates all items have `containerNumber` or `containerVisitId`), item matching logic when gate pass issued
- [ ] D-2: `ReleaseOrdersController` — CRUD + authorize endpoint + item sub-resource
- [ ] D-3: Wire `ReleaseOrdersModule` into `app.module.ts`
- [ ] D-4: `DepotOrderService` — create, activate, link `ContainerVisit` rows via `depotOrderId`
- [ ] D-5: `DepotOrdersController` — CRUD + activate endpoint
- [ ] D-6: Wire `DepotOrdersModule` into `app.module.ts`
- [ ] D-7: `InvoiceVoidService` — `void(id, reason, userId)`: validates invoice is ISSUED and unpaid; sets `voidedAt`, `voidReason`, `voidedById`; updates status to CANCELLED; runs in transaction
- [ ] D-8: `ProformaService` — `getProforma(containerVisitId)`: re-runs billing calculator without persisting; returns `{ amount, breakdown: BillingLineItem[] }`
- [ ] D-9: `PaymentsController` — add `POST /billing/invoices/:id/void` and `GET /billing/invoices/:id/proforma`
- [ ] D-10: `ReleaseOrdersView.tsx` — table with filters (status, consignee); authorize button with confirmation; item list expand showing matched container numbers
- [ ] D-11: `DepotOrdersView.tsx` — table by shipping line; activate button; container assignment progress bar
- [ ] D-12: `BillingView.tsx` — in invoice row: "Hủy hóa đơn" button (requires `billing.manage`), confirmation dialog with reason field; proforma button on pending invoice; **import and render `ExportButton` from `apps/web/src/components/ExportButton.tsx` (delivered by Stream B) in the invoice list panel header**. Done-criteria dependency: `ExportButton.tsx` from Stream B must be present in shared components before D-12 is implemented; if Stream B is not merged yet, leave a TODO comment and merge after Stream B lands.

**Test commands:**
```bash
rtk jest --testPathPattern="release-order|depot-order|invoice-void|proforma" --runInBand
```

**Done criteria:**
- Release order state machine: PENDING → AUTHORIZED → FULFILLED works
- Invoice void sets `voidedAt` and status CANCELLED in DB; cannot double-void
- Proforma returns amount without DB side effects
- `ReleaseOrdersView` and `DepotOrdersView` compile without TypeScript errors

---

## Stream E — Work Instructions + Truck Scheduling + EDI Templates + Yard Zones + Mobile WQ (P2)

**Owner:** yard/EDI specialist  
**Depends on:** Step 0 complete

**Files owned (disjoint from other streams):**
```
apps/api/src/modules/work-instructions/           # new module
  work-instructions.module.ts
  work-instructions.controller.ts
  services/work-instruction.service.ts
  dtos/create-work-instruction.dto.ts
  dtos/query-work-instructions.dto.ts
apps/api/src/modules/truck-appointments/          # new module
  truck-appointments.module.ts
  truck-appointments.controller.ts
  services/truck-appointment.service.ts
  dtos/create-truck-appointment.dto.ts
apps/api/src/modules/edi/services/edi-template.service.ts       # new service
apps/api/src/modules/edi/edi-templates.controller.ts            # new controller
apps/api/src/modules/edi/edi.module.ts                          # register new edi-template providers
apps/api/src/modules/yard/services/yard-zone.service.ts         # new service
apps/api/src/modules/yard/yard-zones.controller.ts              # new controller
apps/api/src/modules/yard/yard.module.ts                        # register new yard-zone providers
apps/web/src/components/TroubleGateView.tsx       # new view
apps/web/src/components/GateSchedulingView.tsx    # new view
apps/web/src/components/EDIView.tsx               # add template sub-tab + message timeline
apps/web/src/components/YardView.tsx              # add zone management panel
apps/mobile/src/navigation/YardNavigator.tsx      # add YardWI + YardWIDetail screens
apps/mobile/src/features/yard/screens/YardWIScreen.tsx          # new screen
apps/mobile/src/features/yard/screens/YardWIDetailScreen.tsx    # new screen
apps/mobile/src/features/work-queue/screens/WorkQueueScreen.tsx # color-coded dispatch state
```

**Checklist:**
- [ ] E-1: `WorkInstructionService` — create, start (validate assignee has permission), complete (validate `completedAt` + notes); index on `[siteId, status]`
- [ ] E-2: `WorkInstructionsController` — CRUD + start + complete endpoints
- [ ] E-3: `TruckAppointmentService` — create (validates slot not overlapping for same transporter), list (filter by date range/transporter), cancel; implement status transitions: `BOOKED → CONFIRMED` (via PUT /:id/confirm), `CONFIRMED → CHECKED_IN` (via PUT /:id/check-in), `* → CANCELLED` (via DELETE /:id); `@@index([siteId, slotStart, status])` supports calendar filter queries
- [ ] E-4: `TruckAppointmentsController` — CRUD endpoints plus PUT /:id/confirm and PUT /:id/check-in transition endpoints
- [ ] E-5: `EdiTemplateService` — create template, create version (auto-increment `version`), list templates + versions
- [ ] E-6: `EdiTemplatesController` — GET/POST `/edi-templates` + `POST /edi-templates/:id/versions`
- [ ] E-7: `YardZoneService` — create, update, list (all zones for site); `YardBlock.zoneId` FK handled
- [ ] E-8: `YardZonesController` — GET/POST/PUT `/yard-zones`
- [ ] E-9: Register new providers in their existing parent modules:
  - `edi.module.ts` — add `EdiTemplateService` to `providers` and `EdiTemplatesController` to `controllers`
  - `yard.module.ts` — add `YardZoneService` to `providers` and `YardZonesController` to `controllers`
  - `WorkInstructionsModule` and `TruckAppointmentsModule` are standalone new modules — wire them into `app.module.ts` (remove stubs added in Step 0-I)
- [ ] E-10: `TroubleGateView.tsx` — containers with active holds; color-coded by hold type; escalation action (promote to `priorityFlag`); bulk action to dispatch GATE_STAFF. **TroubleGateView filters to visits that have a `TROUBLE_GATE_REDIRECT` event in PENDING state** (gate-in service emits this event when holds are found during processing — event constant added in Step 0-J). Add "Giải quyết" (Resolve) action button that calls `PUT /containers/:visitId/clear-trouble-gate`, which records resolution and emits `TROUBLE_GATE_CLEARED`. **Gate-in service modification reference**: `apps/api/src/modules/gate-in/gate-in.service.ts` must be updated within Stream A (not Step 0 — gate-in is part of the EIR integration) to emit `TROUBLE_GATE_REDIRECT` event and optionally set `ContainerVisit.troubleGateAt` when holds are found during gate-in processing.
- [ ] E-11: `GateSchedulingView.tsx` — time-slot calendar (week view); add/delete appointments; link to truck visit when matched
- [ ] E-12: `EDIView.tsx` — add "Templates" sub-tab (list templates + versions); in OUTBOX sub-tab, add per-message status timeline row (sent → acked/failed with timestamp). In the Templates sub-tab: (a) add a code-editor `<textarea>` for editing template `content` JSON (segmentOrder + customFields); (b) add a "Kiểm tra CODECO" button that calls `POST /edi-templates/:id/validate` (server-side CODECO D95B validation) and shows pass/fail result inline; (c) link the `EdiRoute.sandboxEnabled` flag to a "Test send" button in the template editor — the button is enabled only when `sandboxEnabled === true` for the linked route
- [ ] E-13: `YardView.tsx` — add "Zones" panel in yard config section; zone CRUD with color picker; `YardBlock` zone assignment dropdown
- [ ] E-14: `WorkQueueScreen.tsx` (mobile) — add color-coded status dot: `PENDING` = slate, `IN_PROGRESS` = blue-500 pulse, `COMPLETED` = green, `CANCELLED` = red; one-hand swipe-to-start action
- [ ] E-15: `YardWIScreen.tsx` — list work instructions for today assigned to current user; grouped by WI type
- [ ] E-16: `YardWIDetailScreen.tsx` — WI detail; "Bắt đầu" / "Hoàn thành" buttons with confirmation
- [ ] E-17: `YardNavigator.tsx` — add `YardWI` and `YardWIDetail` to stack

**Test commands:**
```bash
rtk jest --testPathPattern="work-instruction|truck-appointment|edi-template|yard-zone" --runInBand
```

**Done criteria:**
- Work instruction start/complete state machine works in DB
- Appointment slot conflict check prevents double-booking for same transporter + slot
- EDI Templates list + version creation round-trip works
- `TroubleGateView` and `GateSchedulingView` compile without TypeScript errors
- Mobile `WorkQueueScreen` shows color-coded dots

---

## Step 6 — Integration (sequential, after all streams)

**Files touched (coordination):**
```
apps/api/src/app.module.ts                            # remove all stubs, verify all modules registered
apps/web/src/context/AppContext.tsx                   # add all new collections + actions
apps/web/src/App.tsx                                  # replace placeholder stubs with real view imports
packages/api-client/src/index.ts                     # add API client methods for all new endpoints
apps/mobile/src/navigation/MainTabNavigator.tsx       # wire RepairNavigator (from Stream C) into RepairTab
```

**Checklist:**
- [ ] 6-A: `AppContext.tsx` — add all 7 new collections with poll intervals from design spec §8.1; add all new action methods from design spec §8.2 (all actions referencing `BillingLineItem` must import the type from `packages/shared-types`)
- [ ] 6-K: `MainTabNavigator.tsx` — add `RepairTab` (wrench icon) importing `RepairNavigator` from Stream C (`apps/mobile/src/navigation/RepairNavigator.tsx`); apply role guard: visible to `YARD_OPERATOR`, `YARD_SUPERVISOR`, `OPS_ADMIN`
- [ ] 6-B: `App.tsx` — replace `<div>` stubs with real lazy-imported view components for all 7 new tabs
- [ ] 6-C: `packages/api-client/src/index.ts` — add typed fetch functions for all new endpoints
- [ ] 6-D: `app.module.ts` — final pass: verify all modules registered, no duplicates, correct import paths
- [ ] 6-E: Run full typecheck: `pnpm -r typecheck`
- [ ] 6-F: Run all API tests: `rtk jest --runInBand` (from `apps/api`)
- [ ] 6-G: Run web tests: `pnpm --filter @icd/web test`
- [ ] 6-H: Run mobile tests: `pnpm --filter @icd/mobile test`
- [ ] 6-I: Run `npx prisma validate` one final time
- [ ] 6-J: Smoke-test navigation: all 7 new tabs render without error (can use permission-gated empty-state views)

**Done criteria:**
- `pnpm -r typecheck` exits 0
- All Jest suites pass
- `npx prisma validate` exits 0
- All 7 new sidebar tabs are accessible (permission-depending on role)

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|-----------|
| `conditionCode` migration fails on existing SEAL_BROKEN data | Medium | High | Add pre-migration SQL: `UPDATE container_reception SET condition_code = 'MINOR_DAMAGE' WHERE condition_code NOT IN ('SOUND','MINOR_DAMAGE','MAJOR_DAMAGE','NOT_SUITABLE_FOR_USE')` |
| `EdiTemplate` ↔ `EdiRoute` circular FK breaks migration | Medium | Medium | Split into two migration files; add `templateGateInId` column in a second migration |
| `AppContext` poll loop performance degrades with 7 new collections | Low | Medium | Use longer poll intervals (120–300s) for low-churn collections (zones, templates); only short-poll work-instructions and WQs |
| Slide-in inspector conflicts with existing mobile navigation | Low | Low | Inspector is web-only; mobile uses native screen stack |
| `RepairEstimate.approve` → `RepairWorkOrder` creation race condition | Low | High | Wrap in Prisma transaction; use `RepairEstimate.status` as optimistic lock check inside TX |
| Stream D imports `ExportButton` from Stream B before Stream B lands | Medium | Low | D-12 includes a TODO comment fallback; merge order: Stream B first, then Stream D adds the import |

---

## P3 Deferred Items (not in this plan)

| ID | Item | Prerequisite |
|----|------|-------------|
| P3-1 | Customer/Agent Portal full implementation | User↔Company binding rework; `ConsigneeScope` guard |
| P3-2 | Truck Pre-advice / COPARN inbound EDI | New EDI message type; parsing service |
| P3-3 | Advanced Dashboard (dwell time analytics) | Analytics aggregation service; schema date bucketing |
| P3-4 | Yard 3D Isometric view | `YardSiteMap.tsx` SVG/Canvas rewrite |
| P3-5 | AI Slot Recommendation UI | ML service stabilization |
| P3-6 | Reefer temperature monitoring | Hardware integration layer |

---

## Thẩm định bác bỏ (Rejected / Deferred Findings)

Mọi vấn đề high và medium trong vòng thẩm định đều được áp dụng vào spec và plan này. Các vấn đề low cũng được áp dụng toàn bộ. Không có finding nào bị bác bỏ. Dưới đây là danh sách các điểm điều chỉnh nhỏ so với nội dung thẩm định gốc, kèm lý do:

| Finding | Điều chỉnh | Lý do |
|---------|-----------|-------|
| [medium] TroubleGateView — gate-in service modification | Đặt gate-in service modification vào Stream A (không phải Step 0) | Gate-in service phụ thuộc `EirRecord` và `eirRecordId` FK được tạo trong Stream A. Step 0 chỉ thêm event type constant (`TROUBLE_GATE_REDIRECT`, `TROUBLE_GATE_CLEARED`) vào `container-event-types.constants.ts` — phần an toàn không phụ thuộc stream. Actual `gate-in.service.ts` emit logic nằm trong Stream A checklist A-8 và E-10 reference |
| [plan-review medium] shared-types convention | Chọn Option A (types trong apps/web/src/types.ts + apps/mobile/src/types/api.types.ts) nhưng giữ lại `packages/shared-types` cho API-contract types | Option B (import toàn bộ từ @icd/shared-types) đòi hỏi refactor lớn không phù hợp với codebase hiện tại; Option A phù hợp hơn với pattern đang dùng |
| [high] CEDEX: thêm CEDEX lookup table | Dùng seed data tĩnh thay vì Prisma model | CEDEX codes là dữ liệu tham chiếu không thay đổi — không cần persist vào DB; expose qua endpoint `GET /master-data/cedex-codes` từ file seed |
| [medium] EirRecord/ContainerReception — "GateInService in Stream A" | Thẩm định nói "not Step 0"; plan này đồng ý: GateInService modification ở Stream A A-8 | Không có bác bỏ — đây là diễn giải nhất quán |

---

## File Ownership Summary

| Step/Stream | Owned Files |
|-------------|------------|
| **Step 0 (Foundation)** | schema.prisma, permissions.data.ts, role-permissions.data.ts, cedex-codes.data.ts, permission-codes.constants.ts, container-event-types.constants.ts (TROUBLE_GATE_REDIRECT/CLEARED), container-visit-transition.service.ts (conditionCode fix), gate-in/dto/create-container-reception.dto.ts (conditionCode fix), gate-in/gate-in.service.ts (conditionCode fix), app.module.ts (stub registration), shared-types/index.ts, **web/src/types.ts** (TaskType extension), Sidebar.tsx, navigation.ts, permissions.ts (web), read-permissions.ts, App.tsx (stubs), index.css, mobile/navigation/types.ts, mobile/auth/permissions.ts |
| **Stream A (EIR)** | modules/eir/\*, modules/container-damages/\*, EirView.tsx, ContainerDiagram.tsx, GateNavigator.tsx, GateInFormScreen.tsx, DamageEntryScreen.tsx, gate-in.service.ts (Phase 2 only — Step 0 makes conditionCode fix first) |
| **Stream B (Inspector/Filters/Export)** | ContainersView.tsx, ContainerInspector.tsx, SavedFilterBar.tsx, ExportButton.tsx, WorkQueueView.tsx, TruckVisitsView.tsx, modules/user-saved-filters/\* |
| **Stream C (Repair)** | modules/repair/\*, RepairView.tsx, RepairNavigator.tsx, mobile/features/repair/\* |
| **Stream D (Release/Depot/Billing extras)** | modules/release-orders/\*, modules/depot-orders/\*, billing/invoice-void.service.ts, billing/proforma.service.ts, payments.controller.ts (void+proforma), ReleaseOrdersView.tsx, DepotOrdersView.tsx, BillingView.tsx |
| **Stream E (WI/Scheduling/EDI/Yard Zones/Mobile WQ)** | modules/work-instructions/\*, modules/truck-appointments/\*, edi-template.service.ts, edi-templates.controller.ts, **edi.module.ts**, yard-zone.service.ts, yard-zones.controller.ts, **yard.module.ts**, TroubleGateView.tsx, GateSchedulingView.tsx, EDIView.tsx, YardView.tsx, YardNavigator.tsx, YardWIScreen.tsx, YardWIDetailScreen.tsx, WorkQueueScreen.tsx |
| **Step 6 (Integration)** | AppContext.tsx, App.tsx (real imports), api-client/index.ts, app.module.ts (final), **MainTabNavigator.tsx** (RepairNavigator wiring) |

No file appears in more than one **parallel stream** (A–E). Sequential phases (Step 0, Step 6) may touch files that parallel streams also touch, because Step 0 completes before any stream starts and Step 6 runs after all streams are done. `app.module.ts` is touched in Step 0 (stub registration) and Step 6 (final). `App.tsx` is touched in Step 0 (stubs) and Step 6 (real imports). `gate-in.service.ts` is touched in Step 0 (Phase 1: conditionCode type fix only) and Stream A (Phase 2: EirRecord creation + TROUBLE_GATE_REDIRECT emission) — sequentially safe. `MainTabNavigator.tsx` is exclusively in Step 6 (not Step 0).
