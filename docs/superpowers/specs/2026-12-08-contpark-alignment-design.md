# ContPark Alignment Design — ICD Management System
> Generated: 2026-12-08  
> Branch: feat/logistics-interface-refresh  
> Purpose: Unified design and business logic reference for all ContPark-alignment implementation streams

---

## 1. ContPark / Navis N4 ↔ icd-management Comparison (Gap Analysis)

| Module | ContPark / N4 | icd-management current | Gap level |
|--------|---------------|------------------------|-----------|
| **Container Inspector** | Slide-in panel (always visible), tabbed: Events / Holds / Billing / Position / Damages | Modal overlay covering list (`Container360`, 6 tabs) | P1 — UX blocker |
| **Saved Filters** | Named per-user filters, tab highlight, Re-run button | None — filters reset every session | P1 — daily ops |
| **EIR with damage diagram** | Photo EIR at gate + 6-face SVG container diagram + CEDEX codes | `conditionNotes` text only; `FieldEvidence` model exists but pipeline incomplete | P1 — compliance |
| **Export Excel/CSV from list views** | Every list view exports filtered rows | Only `ReportsView` has export; list views have none | P1 — small effort |
| **M&R / Repair module** | ContPark.Repair: defect list, cost estimate, approval workflow, photos | `ContainerInspection` model only; no web UI | P2 |
| **Billing summary in inspector** | Storage charges visible inside container inspector | `billing-readiness.service` has blocker list but no amount display | P2 |
| **Color-coded data grids** | Status colors + display density | Inconsistent; no density option | P2 |
| **EDI message timeline + ACK** | Batch Inspector with per-message status and rollback | ALERTS sub-tab; no timeline or ACK tracking per partner | P2 |
| **Customer / Agent Portal** | Gate requests, repair approval, invoice view | Roles exist but `CUSTOMER_SCOPE_NOT_CONFIGURED` blocker | P3 |
| **Truck Appointment / Pre-advice** | Vehicle time-slot booking + COPARN inbound | None | P3 |
| **Dashboard KPI (advanced)** | 10+ metrics, dwell time, TEU trend | 4 KPI cards | P3 |
| **Yard 3D Isometric** | ContPark 5: isometric SVG digital twin | 2D grid only; README says "in development" | P3 |

---

## 2. Terminology Alignment

| ContPark Term | icd-management Term | Notes |
|---------------|---------------------|-------|
| Container Session | ContainerVisit | Same concept; keep icd-management name |
| Equipment Interchange Receipt (EIR) | ContainerReception | EIR is the industry standard name; use for UI labels |
| Damage Code (CEDEX) | conditionNotes (text) | Need structured `ContainerDamage` model |
| Defect Estimate (EOR) | — | New: `RepairEstimate` |
| Work Instruction | — | New: `WorkInstruction` |
| Repair Work Order | — | New: `RepairWorkOrder` |
| Truck Appointment | — | New: `TruckAppointment` |
| Yard Zone | — | New: `YardZone` |
| Release Order | — | New: `ReleaseOrder` (for CONSIGNEE self-service) |
| Depot Order | — | New: `DepotOrder` (for SHIPPING_LINE work orders) |
| Customer Portal | — | New tab: `customer-portal` |

---

## 3. Design System Summary

### Color tokens (Tailwind 4 `@theme` in `index.css`)

```css
--color-blue-600: #244767;   /* primary action, header */
--color-blue-500: #2d5a85;
--color-blue-700: #1a3450;

/* Status colors — NEW additions for container states */
--color-state-hold: #b91c1c;        /* red-700 — HOLD active */
--color-state-overdue: #c2410c;     /* orange-700 — overdue storage */
--color-state-warning: #a16207;     /* yellow-700 — expiring soon */
--color-state-ok: #15803d;          /* green-700 — clear/paid */
--color-state-idle: #334155;        /* slate-700 — neutral/completed */
```

### Typography / spacing
- Body: `text-sm` (14 px), tight leading for dense tables
- Table headers: `text-xs font-semibold uppercase tracking-wide text-slate-400`
- Badge: `text-[10px] font-bold px-1.5 py-0.5 rounded-full`

### Interaction patterns
- **Slide-in inspector**: `fixed right-0 top-14 bottom-0 w-96 bg-white border-l shadow-xl z-30` — does not close the list; list shifts `mr-96` when open
- **Display density**: `compact` = `py-1 text-xs`, `comfortable` = `py-2 text-sm`; stored as `displayDensity` per-user field on `User` model; read/write via `GET/PUT /users/me/preferences`
- **Saved filters**: stored in `UserSavedFilter` model (see §4); selected filter name shown as blue badge below search bar

---

## 4. Database Schema Changes

All changes are additive to `apps/api/prisma/schema.prisma`.

### 4.1 New Enums

```prisma
enum ContainerConditionCode { SOUND MINOR_DAMAGE MAJOR_DAMAGE NOT_SUITABLE_FOR_USE }
enum SealStatus { INTACT BROKEN MISSING NOT_APPLICABLE }
enum DamageFace { ROOF FLOOR LEFT_SIDE RIGHT_SIDE FRONT_DOOR REAR }
enum EirType { GATE_IN GATE_OUT SURVEY }
enum YardZoneType { IMPORT EXPORT EMPTY DANGEROUS_GOODS REEFER STRIPPING_STUFFING }
enum WorkInstructionType { MOVE INSPECT STRIP_STUFF REPAIR WASH SURVEY }
enum WorkInstructionStatus { PENDING IN_PROGRESS COMPLETED CANCELLED }
enum RepairEstimateStatus { DRAFT SUBMITTED APPROVED REJECTED }
enum ContainerRepairStatus { PENDING IN_PROGRESS COMPLETED CANCELLED }
enum RepairStandard { IICL CARRIER DEPOT }
// DamageType and RepairMethod below are UI-only display classifications.
// Authoritative industry codes (CEDEX 2-char component/damage/repair codes) live
// as structured fields on ContainerDamage and RepairEstimateItem — see §4.2.
// These enums remain for display-label resolution and local filtering only.
enum DamageType { DENT HOLE CUT BEND CORROSION OTHER }
enum RepairMethod { WELD PATCH SEAL REPLACE }
enum AppointmentStatus { BOOKED CONFIRMED CHECKED_IN COMPLETED CANCELLED }
enum TariffDirection { IMPORT EXPORT BOTH }
enum EdiTemplateEventType { GATE_IN GATE_OUT SHIFT }
enum ReleaseOrderStatus { PENDING AUTHORIZED FULFILLED CANCELLED }
enum ReleaseOrderItemStatus { PENDING MATCHED CANCELLED }
enum DepotOrderStatus { DRAFT ACTIVE COMPLETED CANCELLED }
enum SessionType { STANDARD PRIORITY STRIPPING STUFFING }
enum FullEmptyStatus { FULL EMPTY BOTH }  // extend existing — add BOTH
```

### 4.2 New Models

#### ContainerDamage
```prisma
model ContainerDamage {
  id              String      @id @default(uuid()) @db.Char(36)
  containerVisitId String     @db.Char(36)
  eirRecordId     String?     @db.Char(36)   // FK to the specific EIR this damage was recorded on
  face            DamageFace
  damageType      DamageType?               // UI-only classification; may be null when CEDEX code set
  repairMethod    RepairMethod?             // UI-only classification
  // CEDEX structured codes (industry standard, required for shipping-line EOR approval)
  cedexComponent  String?     @db.Char(2)   // CEDEX component code, e.g. "PW" = Panel Wall
  cedexDamageCode String?     @db.Char(2)   // CEDEX damage code, e.g. "BU" = Buckle
  cedexRepairCode String?     @db.Char(2)   // CEDEX repair code, e.g. "WE" = Weld
  position        String?     @db.VarChar(50)   // e.g. "2m from front"
  severity        Int?        // 1–5
  photoUrl        String?     @db.VarChar(500)
  notes           String?     @db.Text
  recordedAt      DateTime    @default(now()) @db.DateTime(3)
  recordedById    String?     @db.Char(36)
  containerVisit  ContainerVisit @relation(fields: [containerVisitId], references: [id])
  eir             EirRecord?  @relation(fields: [eirRecordId], references: [id])
  recordedBy      User?       @relation(fields: [recordedById], references: [id])
  repairItems     RepairEstimateItem[]
  @@index([containerVisitId])
  @@index([eirRecordId])
}
```

> **CEDEX seed data**: `apps/api/prisma/seed/data/cedex-codes.data.ts` must ship a static lookup of all 2-char CEDEX component, damage, and repair codes with Vietnamese descriptions. This seed table is read-only reference data — no Prisma model needed; expose via `GET /master-data/cedex-codes` from master-data controller.

#### EirRecord
```prisma
model EirRecord {
  id              String    @id @default(uuid()) @db.Char(36)
  siteId          String    @db.Char(36)
  containerVisitId String   @db.Char(36)
  eirType         EirType
  conditionCode   ContainerConditionCode @default(SOUND)
  sealStatus      SealStatus @default(NOT_APPLICABLE)
  sealNumber      String?   @db.VarChar(50)
  overallNotes    String?   @db.Text
  pdfUrl          String?   @db.VarChar(500)
  createdAt       DateTime  @default(now()) @db.DateTime(3)
  createdById     String?   @db.Char(36)
  site            IcdSite   @relation(fields: [siteId], references: [id])
  containerVisit  ContainerVisit @relation(fields: [containerVisitId], references: [id])
  createdBy       User?     @relation(fields: [createdById], references: [id])
  damages         ContainerDamage[]
  @@index([siteId, containerVisitId])
}
```

#### TruckAppointment
```prisma
model TruckAppointment {
  id              String    @id @default(uuid()) @db.Char(36)
  siteId          String    @db.Char(36)
  slotStart       DateTime  @db.DateTime(3)
  slotEnd         DateTime  @db.DateTime(3)
  transporterId   String?   @db.Char(36)
  plateNumber     String?   @db.VarChar(20)
  containerNumber String?   @db.VarChar(15)
  truckVisitId    String?   @db.Char(36)
  notes           String?   @db.Text
  createdAt       DateTime  @default(now()) @db.DateTime(3)
  createdById     String    @db.Char(36)
  site            IcdSite   @relation(fields: [siteId], references: [id])
  transporter     Transporter? @relation(fields: [transporterId], references: [id])
  truckVisit      TruckVisit?  @relation(fields: [truckVisitId], references: [id])
  createdBy       User      @relation(fields: [createdById], references: [id])
  status          AppointmentStatus @default(BOOKED)
  @@index([siteId, slotStart, status])
}
```

#### YardZone
```prisma
model YardZone {
  id              String       @id @default(uuid()) @db.Char(36)
  siteId          String       @db.Char(36)
  name            String       @db.VarChar(100)
  code            String       @db.VarChar(20)
  zoneType        YardZoneType
  colorHex        String?      @db.Char(7)
  notes           String?      @db.Text
  createdAt       DateTime     @default(now()) @db.DateTime(3)
  site            IcdSite      @relation(fields: [siteId], references: [id])
  blocks          YardBlock[]
  @@unique([siteId, code])
}
```

#### WorkInstruction
```prisma
model WorkInstruction {
  id              String              @id @default(uuid()) @db.Char(36)
  siteId          String              @db.Char(36)
  containerVisitId String             @db.Char(36)
  wiType          WorkInstructionType
  status          WorkInstructionStatus @default(PENDING)
  priority        Int                 @default(0)
  assignedToId    String?             @db.Char(36)
  targetSlotId    String?             @db.Char(36)
  notes           String?             @db.Text
  startedAt       DateTime?           @db.DateTime(3)
  completedAt     DateTime?           @db.DateTime(3)
  createdAt       DateTime            @default(now()) @db.DateTime(3)
  createdById     String              @db.Char(36)
  site            IcdSite             @relation(fields: [siteId], references: [id])
  containerVisit  ContainerVisit      @relation(fields: [containerVisitId], references: [id])
  assignedTo      User?               @relation("WIAssignee", fields: [assignedToId], references: [id])
  targetSlot      YardSlot?           @relation(fields: [targetSlotId], references: [id])
  createdBy       User                @relation("WICreator", fields: [createdById], references: [id])
  @@index([siteId, status])
  @@index([containerVisitId])
}
```

#### RepairEstimate + RepairEstimateItem + RepairWorkOrder
```prisma
model RepairEstimate {
  id              String              @id @default(uuid()) @db.Char(36)
  siteId          String              @db.Char(36)
  containerVisitId String             @db.Char(36)
  status          RepairEstimateStatus @default(DRAFT)
  repairStandard  RepairStandard      @default(IICL)
  totalCost       Decimal             @default(0) @db.Decimal(15, 2)
  currency        String              @default("VND") @db.Char(3)
  submittedAt     DateTime?           @db.DateTime(3)
  approvedAt      DateTime?           @db.DateTime(3)
  approvedById    String?             @db.Char(36)
  rejectionReason String?             @db.Text
  createdAt       DateTime            @default(now()) @db.DateTime(3)
  createdById     String              @db.Char(36)
  site            IcdSite             @relation(fields: [siteId], references: [id])
  containerVisit  ContainerVisit      @relation(fields: [containerVisitId], references: [id])
  approvedBy      User?               @relation("EstimateApprover", fields: [approvedById], references: [id])
  createdBy       User                @relation("EstimateCreator", fields: [createdById], references: [id])
  items           RepairEstimateItem[]
  workOrder       RepairWorkOrder?
  @@index([siteId, status])
}

model RepairEstimateItem {
  id                String          @id @default(uuid()) @db.Char(36)
  estimateId        String          @db.Char(36)
  containerDamageId String?         @db.Char(36)   // FK to source ContainerDamage (null for manual items)
  face              DamageFace
  damageType        DamageType?                    // UI-only
  repairMethod      RepairMethod?                  // UI-only
  // CEDEX structured codes — required for shipping-line EOR approval workflow
  cedexComponent    String?         @db.Char(2)
  cedexDamageCode   String?         @db.Char(2)
  cedexRepairCode   String?         @db.Char(2)
  quantity          Int             @default(1)
  unitCost          Decimal         @db.Decimal(15, 2)
  totalCost         Decimal         @db.Decimal(15, 2)
  notes             String?         @db.Text
  estimate          RepairEstimate  @relation(fields: [estimateId], references: [id])
  containerDamage   ContainerDamage? @relation(fields: [containerDamageId], references: [id])
  @@index([estimateId])
  @@index([containerDamageId])
}

model RepairWorkOrder {
  id              String              @id @default(uuid()) @db.Char(36)
  estimateId      String              @unique @db.Char(36)
  status          ContainerRepairStatus @default(PENDING)
  assignedToId    String?             @db.Char(36)
  startedAt       DateTime?           @db.DateTime(3)
  completedAt     DateTime?           @db.DateTime(3)
  technicianNotes String?             @db.Text
  createdAt       DateTime            @default(now()) @db.DateTime(3)
  estimate        RepairEstimate      @relation(fields: [estimateId], references: [id])
  assignedTo      User?               @relation(fields: [assignedToId], references: [id])
}
```

#### EdiTemplate + EdiTemplateVersion
```prisma
model EdiTemplate {
  id              String              @id @default(uuid()) @db.Char(36)
  siteId          String              @db.Char(36)
  name            String              @db.VarChar(100)
  eventType       EdiTemplateEventType
  description     String?             @db.Text
  createdAt       DateTime            @default(now()) @db.DateTime(3)
  site            IcdSite             @relation(fields: [siteId], references: [id])
  versions        EdiTemplateVersion[]
  gateInRoutes    EdiRoute[]          @relation("TemplateGateIn")
  gateOutRoutes   EdiRoute[]          @relation("TemplateGateOut")
  @@unique([siteId, name])
}

model EdiTemplateVersion {
  id              String      @id @default(uuid()) @db.Char(36)
  templateId      String      @db.Char(36)
  version         Int
  // content Json schema: { segmentOrder: string[]; customFields: Record<string, string> }
  // segmentOrder defines the CODECO D95B segment ordering; customFields carries overrides.
  content         Json
  createdAt       DateTime    @default(now()) @db.DateTime(3)
  createdById     String      @db.Char(36)
  template        EdiTemplate @relation(fields: [templateId], references: [id])
  createdBy       User        @relation(fields: [createdById], references: [id])
  @@unique([templateId, version])
}
```

#### ReleaseOrder + ReleaseOrderItem
```prisma
model ReleaseOrder {
  id              String            @id @default(uuid()) @db.Char(36)
  siteId          String            @db.Char(36)
  consigneeId     String            @db.Char(36)
  status          ReleaseOrderStatus @default(PENDING)
  referenceNumber String?           @db.VarChar(50)
  validUntil      DateTime?         @db.DateTime(3)
  notes           String?           @db.Text
  createdAt       DateTime          @default(now()) @db.DateTime(3)
  authorizedAt    DateTime?         @db.DateTime(3)
  authorizedById  String?           @db.Char(36)
  site            IcdSite           @relation(fields: [siteId], references: [id])
  consignee       Consignee         @relation(fields: [consigneeId], references: [id])
  createdByPortal Boolean           @default(false)   // true when CONSIGNEE/AGENT creates via portal
  authorizedBy    User?             @relation(fields: [authorizedById], references: [id])
  items           ReleaseOrderItem[]
  @@index([siteId, status])
}

model ReleaseOrderItem {
  id               String                @id @default(uuid()) @db.Char(36)
  releaseOrderId   String                @db.Char(36)
  containerNumber  String?               @db.VarChar(15)
  containerVisitId String?               @db.Char(36)
  status           ReleaseOrderItemStatus @default(PENDING)
  releaseOrder     ReleaseOrder          @relation(fields: [releaseOrderId], references: [id])
  containerVisit   ContainerVisit?       @relation(fields: [containerVisitId], references: [id])
  @@index([releaseOrderId])
  // NOTE: @@unique on nullable containerVisitId is safe in MySQL (NULL != NULL)
  // Service layer must guard against duplicate non-null containerVisitId
}
```

#### DepotOrder
```prisma
model DepotOrder {
  id              String          @id @default(uuid()) @db.Char(36)
  siteId          String          @db.Char(36)
  shippingLineId  String          @db.Char(36)
  status          DepotOrderStatus @default(DRAFT)
  referenceNumber String?         @db.VarChar(50)
  orderType       WorkInstructionType // REPAIR | WASH | SURVEY etc.
  quantity        Int             @default(0)
  notes           String?         @db.Text
  createdAt       DateTime        @default(now()) @db.DateTime(3)
  dueDate         DateTime?       @db.DateTime(3)
  site            IcdSite         @relation(fields: [siteId], references: [id])
  shippingLine    ShippingLine    @relation(fields: [shippingLineId], references: [id])
  visits          ContainerVisit[]
  @@index([siteId, status])
}
```

#### UserSavedFilter (for P1-2 Saved Filters feature)
```prisma
model UserSavedFilter {
  id          String   @id @default(uuid()) @db.Char(36)
  userId      String   @db.Char(36)
  view        String   @db.VarChar(50)   // 'containers' | 'work-queue' | 'truck-visits'
  name        String   @db.VarChar(100)
  filterJson  Json
  createdAt   DateTime @default(now()) @db.DateTime(3)
  user        User     @relation(fields: [userId], references: [id])
  @@index([userId, view])
}
```

### 4.3 Additive Fields on Existing Models

**ContainerVisit** — add:
```prisma
sessionType      SessionType?      // STANDARD | PRIORITY | STRIPPING | STUFFING
priorityFlag     Boolean           @default(false)
shippingLineId   String?           @db.Char(36)
depotOrderId     String?           @db.Char(36)
repairStatus     ContainerRepairStatus?
washStatus       WorkInstructionStatus?
troubleGateAt    DateTime?         @db.DateTime(3)   // set when TROUBLE_GATE_REDIRECT event emitted
// @relation directives — both are required by Prisma; symmetric back-relations must exist on referenced models
shippingLine     ShippingLine?     @relation("CVShippingLine", fields: [shippingLineId], references: [id])
depotOrder       DepotOrder?       @relation(fields: [depotOrderId], references: [id])
```

> **Prisma back-relation note (Step 0-A required):** Add `containerVisits ContainerVisit[] @relation("CVShippingLine")` to the existing `ShippingLine` model; add `visits ContainerVisit[]` to the `DepotOrder` model (§4.2 already declares `visits ContainerVisit[]`). Run `npx prisma validate` after every new FK field — all `@relation` directives must be symmetric.

**ContainerReception** — change:
```prisma
// conditionCode: String? → conditionCode ContainerConditionCode? @default(SOUND)
// sealStatus: add new field
sealStatus       SealStatus?       @default(NOT_APPLICABLE)
// cross-reference to the canonical EirRecord (created first during gate-in)
eirRecordId      String?           @db.Char(36)
eir              EirRecord?        @relation(fields: [eirRecordId], references: [id])
```

> **Canonical document note (§4.4):** `EirRecord(type=GATE_IN)` is the new canonical structured condition document created by `GateInService`. `ContainerReception` retains seal/weight fields for backward compatibility with existing OPS code. `GateInService` (Stream A, not Step 0) must create `EirRecord` first, then reference it from `ContainerReception` via `eirRecordId`. This is a migration-safe one-direction link — existing `ContainerReception` rows have `eirRecordId = NULL`.

**YardBlock** — add:
```prisma
zoneId           String?           @db.Char(36)
zone             YardZone?         @relation(fields: [zoneId], references: [id])
```

**TariffRule** — add:
```prisma
freeDays         Int               @default(0)
direction        TariffDirection   @default(BOTH)
consigneeId      String?           @db.Char(36)   // consignee-specific rate
```

**Invoice** — add:
```prisma
voidedAt         DateTime?         @db.DateTime(3)
voidReason       String?           @db.Text
voidedById       String?           @db.Char(36)
```

**EdiRoute** — add:
```prisma
sandboxEnabled   Boolean           @default(false)
templateGateInId String?           @db.Char(36)
templateGateOutId String?          @db.Char(36)
templateGateIn   EdiTemplate?      @relation("TemplateGateIn", fields: [templateGateInId], references: [id])
templateGateOut  EdiTemplate?      @relation("TemplateGateOut", fields: [templateGateOutId], references: [id])
```

**User** — add:
```prisma
consigneeId      String?           @db.Char(36)
shippingLineId   String?           @db.Char(36)
displayDensity   String?           @default("comfortable")   // per-user display density; replaces IcdSetting key
savedFilters     UserSavedFilter[]
```

> **Display density note:** `display_density` is removed from `IcdSetting`. The web client reads and writes this via `GET /users/me/preferences` and `PUT /users/me/preferences`. `IcdSetting` retains other site-level settings (slot capacity, working hours, etc.).

### 4.4 Migration Notes

1. `conditionCode` on ContainerReception: existing column is `VARCHAR`. Run cleansing SQL (`UPDATE container_reception SET condition_code = 'SOUND' WHERE condition_code NOT IN (...)`) before `ALTER TABLE`.
2. `EdiTemplate` ↔ `EdiTemplateVersion` circular FK: add `EdiTemplate` first, then add `EdiTemplateVersion`. Backfill `EdiRoute.templateGateInId` in a separate migration step.
3. `@@unique` on nullable `ReleaseOrderItem.containerVisitId` is safe in MySQL (NULL != NULL); service layer must guard non-null uniqueness.
4. `FullEmptyStatus.BOTH` is a purely additive enum value — no data migration needed. Existing `ContainerVisit` rows with `UNKNOWN` are unaffected. The new `direction TariffDirection @default(BOTH)` column on `TariffRule` is handled by the Prisma column default; no SQL backfill required. The previous instruction to map `UNKNOWN` → `BOTH` for tariff rules was incorrect (TariffRule has no `FullEmptyStatus` field) and has been removed.
5. `EirRecord` / `ContainerReception` co-existence: `EirRecord(type=GATE_IN)` is the new canonical structured condition document. `ContainerReception` keeps `eirRecordId String? @db.Char(36)` as a cross-reference. `GateInService` (Stream A) creates `EirRecord` first in the same transaction, then sets `ContainerReception.eirRecordId`. Existing rows have `eirRecordId = NULL` — this is acceptable (backward compatible, no data migration needed).
6. `ContainerDamage.eirRecordId` is nullable. Existing damage records (if any) have `eirRecordId = NULL` — they remain linked only to `containerVisitId`. New damages recorded during gate-in must set `eirRecordId` to the EIR created in the same session.

---

## 5. Navigation & UI Structure

### 5.1 New NavTabId values (additive to `Sidebar.tsx`)

```typescript
// Add to NavTabId union:
| 'eir'
| 'trouble-gate'
| 'gate-scheduling'
| 'repair'
| 'release-orders'
| 'depot-orders'
| 'customer-portal'
```

### 5.2 Sidebar Groups (restructured)

| Group | Tabs |
|-------|------|
| Tổng quan & Điều phối | dashboard, work-queue |
| Quản lý Hàng hóa & Cổng | manifests, containers *(+HOLD badge)*, movement-orders, truck-visits, gate-in, **eir**, **trouble-gate**, **gate-scheduling**, yard |
| M&R & Dịch vụ | **repair**, **release-orders**, **depot-orders** |
| Tài chính & Ra cổng | billing, gate-pass, edi |
| Tích hợp đối tác | handovers, partner-clients, partner-api-logs, **customer-portal** |
| Hệ thống & Quản trị | master-data, users-roles, reports, settings, activity |

### 5.3 NavigationContext additions

```typescript
export interface NavigationContext {
  // existing...
  estimateId?: string;
  workOrderId?: string;
  releaseOrderId?: string;
  depotOrderId?: string;
  workInstructionId?: string;
}
```

### 5.4 New View Components

| Tab | Component file | Purpose |
|-----|---------------|---------|
| eir | `EirView.tsx` | EIR list; open slide-in EIR detail with 6-face damage diagram |
| trouble-gate | `TroubleGateView.tsx` | Containers flagged with active holds + escalation queue |
| gate-scheduling | `GateSchedulingView.tsx` | Truck appointment calendar + slot management |
| repair | `RepairView.tsx` | Repair estimates list; approve/reject; work order status |
| release-orders | `ReleaseOrdersView.tsx` | Release orders by consignee; authorize + match containers |
| depot-orders | `DepotOrdersView.tsx` | Shipping line depot orders; assign containers + track progress |
| customer-portal | `CustomerPortalView.tsx` | Consignee/agent scoped view: container status + documents |

---

## 6. State Machines

### 6.1 RepairEstimate Status Machine

```
DRAFT → SUBMITTED → APPROVED → (Work order created)
                  ↘ REJECTED → DRAFT (revise and resubmit)
```

Transitions:
- `DRAFT → SUBMITTED`: repair supervisor submits; requires at least one item
- `SUBMITTED → APPROVED`: shipping line or ops manager approves; triggers `RepairWorkOrder` creation
- `SUBMITTED → REJECTED`: with mandatory rejection reason; estimate can be revised
- `APPROVED → (terminal)`: no going back; work order tracks completion

### 6.2 WorkInstruction Status Machine

```
PENDING → IN_PROGRESS → COMPLETED
        ↘ CANCELLED
```

- Completion requires `completedAt` timestamp and assigned user
- `IN_PROGRESS` requires `startedAt` + `assignedToId`

### 6.3 ReleaseOrder Status Machine

```
PENDING → AUTHORIZED → FULFILLED
        ↘ CANCELLED
```

- `AUTHORIZED` unblocks matching containers for gate pass
- `FULFILLED` when all items are `MATCHED`

### 6.4 DepotOrder Status Machine

```
DRAFT → ACTIVE → COMPLETED
      ↘ CANCELLED
```

---

## 7. API & Endpoint Design

### 7.1 New REST endpoints

| Method | Path | Purpose | Permission |
|--------|------|---------|-----------|
| GET | /eir | List EIR records with filters | container.read |
| POST | /eir | Create EIR + damage entries | gate_in.create |
| GET | /eir/:id | EIR detail with damage list | container.read |
| GET | /container-damages | List damage records | container.read |
| POST | /container-damages | Record damage | yard.inspect |
| GET | /truck-appointments | List appointments | truck_visit.read |
| POST | /truck-appointments | Create appointment | truck_visit.create |
| PUT | /truck-appointments/:id/confirm | Confirm a booked appointment | truck_appointment.manage |
| PUT | /truck-appointments/:id/check-in | Mark truck checked-in at gate | truck_appointment.manage |
| DELETE | /truck-appointments/:id | Cancel appointment | truck_visit.update |
| GET | /yard-zones | List zones for site | yard.read |
| POST | /yard-zones | Create zone | yard.configure |
| PUT | /yard-zones/:id | Update zone | yard.configure |
| GET | /work-instructions | List WIs with filters | yard.read |
| POST | /work-instructions | Create WI | yard.update |
| PUT | /work-instructions/:id/start | Start WI | work_instruction.execute |
| PUT | /work-instructions/:id/complete | Complete WI | work_instruction.execute |
| GET | /repair-estimates | List estimates | repair.read |
| POST | /repair-estimates | Create estimate | repair.create |
| PUT | /repair-estimates/:id/submit | Submit for approval | repair.create |
| PUT | /repair-estimates/:id/approve | Approve estimate | repair.approve |
| PUT | /repair-estimates/:id/reject | Reject estimate | repair.approve |
| GET | /repair-work-orders | List work orders | repair.read |
| PUT | /repair-work-orders/:id/start | Start work | repair.execute |
| PUT | /repair-work-orders/:id/complete | Complete work | repair.execute |
| GET | /release-orders | List release orders | release_order.read |
| POST | /release-orders | Create release order | release_order.create |
| PUT | /release-orders/:id/authorize | Authorize | release_order.authorize |
| GET | /depot-orders | List depot orders | depot_order.read |
| POST | /depot-orders | Create depot order | depot_order.manage |
| PUT | /depot-orders/:id/activate | Activate | depot_order.manage |
| GET | /edi-templates | List templates | edi.read |
| POST | /edi-templates | Create template | edi.manage |
| POST | /edi-templates/:id/versions | Create new version | edi.manage |
| POST | /edi-templates/:id/validate | Server-side CODECO D95B validation of template content | edi.manage |
| GET | /user-saved-filters | Get current user filters | — (own data) |
| POST | /user-saved-filters | Create filter | — |
| DELETE | /user-saved-filters/:id | Delete filter | — |
| GET | /billing/invoices/:id/proforma | Proforma amount for a visit | billing.read |
| POST | /billing/invoices/:id/void | Void an invoice | billing.manage |
| GET | /billing/tariff-intervals | List tariff intervals | billing.read |
| POST | /billing/tariff-intervals | Create interval | tariff.manage |
| GET | /portal/containers | Consignee-scoped container list | portal.read |
| GET | /portal/invoices | Consignee-scoped invoice list | portal.read |
| POST | /portal/release-orders | Consignee self-service: create release order | portal.read + release_order.create |
| GET | /portal/release-orders | Consignee's own release orders | portal.read |
| GET | /master-data/partner-options | Shipping lines + consignees for dropdowns | master_data.read |
| GET | /master-data/cedex-codes | Static CEDEX component/damage/repair code lookup | master_data.read |
| PUT | /containers/:visitId/clear-trouble-gate | Resolve trouble gate flag; emits TROUBLE_GATE_CLEARED event | container.update |
| GET | /users/me/preferences | Current user preferences (displayDensity etc.) | — (own data) |
| PUT | /users/me/preferences | Update current user preferences | — |
| GET | /dashboard/summary | Extended dashboard KPIs | billing.read |

### 7.2 New Permission Codes

```typescript
// Add to PERMISSION_CODES:
WORK_INSTRUCTION_EXECUTE: 'work_instruction.execute',
REPAIR_READ: 'repair.read',
REPAIR_CREATE: 'repair.create',
REPAIR_APPROVE: 'repair.approve',
REPAIR_EXECUTE: 'repair.execute',
RELEASE_ORDER_READ: 'release_order.read',
RELEASE_ORDER_CREATE: 'release_order.create',
RELEASE_ORDER_AUTHORIZE: 'release_order.authorize',
DEPOT_ORDER_READ: 'depot_order.read',
DEPOT_ORDER_MANAGE: 'depot_order.manage',
EIR_READ: 'eir.read',
EIR_CREATE: 'eir.create',
PORTAL_READ: 'portal.read',
TRUCK_APPOINTMENT_MANAGE: 'truck_appointment.manage',
EDI_TEMPLATE_MANAGE: 'edi_template.manage',
```

---

## 8. AppContext Changes

### 8.1 New collections (added to AppContext polling loop)

```typescript
workInstructions: WorkInstruction[]          // poll every 30s
yardZones: YardZone[]                        // poll every 120s
repairEstimates: RepairEstimate[]            // poll every 60s
repairWorkOrders: RepairWorkOrder[]          // poll every 30s
ediTemplates: EdiTemplate[]                  // poll every 300s
releaseOrders: ReleaseOrder[]               // poll every 60s
depotOrders: DepotOrder[]                   // poll every 60s
```

### 8.2 New actions

```typescript
// Work instructions
createWorkInstruction(data): Promise<WorkInstruction>
startWorkInstruction(id): Promise<WorkInstruction>
completeWorkInstruction(id, notes): Promise<WorkInstruction>

// Repair
createRepairEstimate(visitId, data): Promise<RepairEstimate>
submitRepairEstimate(id): Promise<RepairEstimate>
approveRepairEstimate(id): Promise<RepairEstimate>
rejectRepairEstimate(id, reason): Promise<RepairEstimate>
startRepairWork(workOrderId, assigneeId): Promise<RepairWorkOrder>
completeRepairWork(workOrderId, notes): Promise<RepairWorkOrder>

// Billing extras
voidInvoice(id, reason): Promise<Invoice>
getProformaAmount(visitId): Promise<ProformaResult>   // ProformaResult defined in §10

// Release / depot
createReleaseOrder(data): Promise<ReleaseOrder>
authorizeReleaseOrder(id): Promise<ReleaseOrder>
createDepotOrder(data): Promise<DepotOrder>
activateDepotOrder(id): Promise<DepotOrder>

// Saved filters
saveFilter(view, name, filterJson): Promise<UserSavedFilter>
deleteFilter(id): Promise<void>

// Yard zones
createYardZone(data): Promise<YardZone>
updateYardZone(id, data): Promise<YardZone>
```

---

## 9. Mobile Changes

### 9.1 New stack screens

**GateStack** (add after `GateInForm`):
- `DamageEntry` — 6-face SVG container diagram + damage form; navigates from GateInForm

**YardStack** (add):
- `YardWI` — work instruction list for today + assigned to me
- `YardWIDetail` — WI detail with start/complete actions

**New RepairStack** (create `RepairNavigator.tsx`):
- `RepairHome` — list of repair estimates assigned to this site
- `RepairDetail` — estimate items + approve/reject actions (for supervisors)

### 9.2 Mobile permissions additions

```typescript
// apps/mobile/src/features/auth/permissions.ts
'work_instruction.execute',
'repair.create',
'repair.execute',
'release_order.read',
```

### 9.3 MainTabNavigator change

Add `RepairTab` (wrench icon) visible to roles: `YARD_OPERATOR`, `YARD_SUPERVISOR`, `OPS_ADMIN`.

---

## 10. Shared Types (`packages/shared-types`)

### New interfaces

```typescript
// BillingLineItem — used in AppContext proforma action and DashboardSummary
export interface BillingLineItem {
  description: string;
  tariffRuleName: string;
  quantity: number;
  unitRate: number;
  amount: number;
  currency: string;
}

export interface ProformaResult {
  containerVisitId: string;
  amount: number;
  currency: string;
  breakdown: BillingLineItem[];
}
```

```typescript
export interface EirSummary {
  id: string;
  containerVisitId: string;
  containerNumber: string;
  eirType: 'GATE_IN' | 'GATE_OUT' | 'SURVEY';
  conditionCode: ContainerConditionCode;
  createdAt: string;
  createdByName?: string;
}

export interface EirDetail extends EirSummary {
  sealStatus: SealStatus;
  sealNumber?: string;
  overallNotes?: string;
  pdfUrl?: string;
  damages: ContainerDamageSummary[];
}

export interface ContainerDamageSummary {
  id: string;
  face: DamageFace;
  damageType: DamageType;
  repairMethod?: RepairMethod;
  position?: string;
  severity?: number;
  photoUrl?: string;
  notes?: string;
}

export interface TruckAppointmentSummary {
  id: string;
  slotStart: string;
  slotEnd: string;
  plateNumber?: string;
  containerNumber?: string;
  transporterName?: string;
  truckVisitId?: string;
}

export interface YardZone {
  id: string;
  name: string;
  code: string;
  zoneType: YardZoneType;
  colorHex?: string;
}

export interface WorkInstruction {
  id: string;
  containerVisitId: string;
  containerNumber?: string;
  wiType: WorkInstructionType;
  status: WorkInstructionStatus;
  priority: number;
  assignedToName?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface RepairEstimateSummary {
  id: string;
  containerVisitId: string;
  containerNumber: string;
  status: RepairEstimateStatus;
  totalCost: number;
  currency: string;
  repairStandard: RepairStandard;
  submittedAt?: string;
  approvedAt?: string;
}

export interface RepairEstimateDetail extends RepairEstimateSummary {
  items: RepairEstimateItem[];
  workOrder?: RepairWorkOrderSummary;
  rejectionReason?: string;
}

export interface RepairEstimateItem {
  id: string;
  face: DamageFace;
  damageType: DamageType;
  repairMethod: RepairMethod;
  quantity: number;
  unitCost: number;
  totalCost: number;
  notes?: string;
}

export interface RepairWorkOrderSummary {
  id: string;
  status: ContainerRepairStatus;
  assignedToName?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface EdiTemplateSummary {
  id: string;
  name: string;
  eventType: EdiTemplateEventType;
  versionCount: number;
}

export interface ReleaseOrderSummary {
  id: string;
  consigneeName: string;
  status: ReleaseOrderStatus;
  referenceNumber?: string;
  itemCount: number;
  matchedCount: number;
  validUntil?: string;
  createdAt: string;
}

export interface DepotOrderSummary {
  id: string;
  shippingLineName: string;
  status: DepotOrderStatus;
  orderType: WorkInstructionType;
  quantity: number;
  dueDate?: string;
}

export interface DashboardSummary {
  containersInYard: number;
  containersOnHold: number;
  pendingGateIn: number;
  pendingGateOut: number;
  overdueInvoices: number;
  pendingRepairEstimates: number;
  activeWorkInstructions: number;
  revenueThisMonth: number;
  throughputToday: number;
  revenueBreakdown: BillingLineItem[];   // top-level revenue categories for month KPI breakdown
}
```

---

## 11. P3 Deferred Items

The following are **out of scope** for the current implementation plan but are documented for future reference:

- **P3-1 Customer Portal** — requires User↔Company binding rework; estimated 3–5 days after foundation
- **P3-2 Truck Pre-advice / COPARN inbound** — new EDI message type; blocked on EDI module extension
- **P3-3 Advanced Dashboard (dwell time, TEU trend)** — requires analytics aggregation service
- **P3-4 Yard 3D Isometric** — `YardSiteMap.tsx` extension; large visual effort, low ops value
- **P3-5 AI Slot Recommendation UI** — backend skeleton exists; requires ML service stabilization
- **P3-6 Reefer temperature monitoring** — requires hardware integration; out of scope for software sprint
