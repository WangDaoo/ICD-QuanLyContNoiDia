export type UserRole =
  | 'ADMIN'
  | 'MANAGER'
  | 'OPERATOR'
  | 'GATE_STAFF'
  | 'YARD_STAFF'
  | 'AGENT'
  | 'CONSIGNEE';

export type ContainerVisitState =
  | 'PENDING'
  | 'AUTHORIZED'
  | 'IN_YARD'
  | 'GATE_PASS_ISSUED'
  | 'EXITED'
  | 'CANCELLED';

export type GatePassStatus = 'ACTIVE' | 'USED' | 'EXPIRED' | 'CANCELLED';

export interface AuthUser {
  id: string;
  icdId: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  roles: UserRole[];
  permissions: string[];
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
}

export interface ManifestSummary {
  id: string;
  manifestCode: string;
  arrivalDate: string;
  vesselName: string | null;
  voyageNumber: string | null;
  shippingLineId: string | null;
  shippingLine: { id: string; code: string | null; name: string } | null;
  portOfLoading: string | null;
  portOfDischarge: string | null;
  status: 'DRAFT' | 'SUBMITTED';
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export type WorkQueueTaskType = 'GATE_IN' | 'YARD_ASSIGN' | 'YARD_OPERATIONS' | 'GATE_OUT';

export type WorkQueuePriority = 'HIGH' | 'MEDIUM' | 'NORMAL';

export type WorkQueueArea = 'GATE' | 'YARD';

export interface WorkQueueOperationalHold {
  id: string;
  holdCode: string;
  holdType: string;
  authority: string | null;
  referenceNumber: string | null;
  reason: string;
  imposedAt: string;
  ageMinutes: number;
  severity: WorkQueuePriority;
}

export interface WorkQueueOperationalHoldSummary {
  activeCount: number;
  severity: WorkQueuePriority | null;
  oldestImposedAt: string | null;
  oldestAgeMinutes: number;
  items: WorkQueueOperationalHold[];
}

export interface WorkQueueContainerSummary {
  id: string;
  state: ContainerVisitState;
  container: {
    id: string;
    containerNumber: string;
    containerType: string;
    tareWeightKg: string | null;
  };
  currentYardSlot: {
    id: string;
    code: string;
    blockCode: string;
    row: number;
    bay: number;
    tier: number;
  } | null;
}

export interface WorkQueueItem {
  id: string;
  taskType: WorkQueueTaskType;
  area: WorkQueueArea;
  title: string;
  caption: string;
  priority: WorkQueuePriority;
  priorityReason: string;
  taskAt: string;
  ageMinutes: number;
  dueAt: string | null;
  overdue: boolean;
  dueSoon: boolean;
  operationalHolds: WorkQueueOperationalHoldSummary;
  actions: {
    createMovementOrder: boolean;
    authorizeMovementOrder: {
      orderId: string;
      orderCode: string;
      validUntil: string | null;
    } | null;
    gateIn: boolean;
    yardAssign: boolean;
    yardOperations: boolean;
    gateOut: boolean;
  };
  container: WorkQueueContainerSummary;
}

// ─── ContPark Alignment — spec §10 enum literal types ───────────────────────

export type ContainerConditionCode =
  | 'SOUND'
  | 'MINOR_DAMAGE'
  | 'MAJOR_DAMAGE'
  | 'NOT_SUITABLE_FOR_USE';

/** Prisma SealStatus — per spec §4.1 */
export type SealStatus = 'INTACT' | 'BROKEN' | 'MISSING' | 'NOT_APPLICABLE';

/** Prisma DamageFace — per spec §4.1 */
export type DamageFace = 'ROOF' | 'FLOOR' | 'LEFT_SIDE' | 'RIGHT_SIDE' | 'FRONT_DOOR' | 'REAR';

/** Prisma EirType — per spec §4.1 */
export type EirType = 'GATE_IN' | 'GATE_OUT' | 'SURVEY';

/** Prisma WorkInstructionType — per spec §4.1 */
export type WorkInstructionType =
  | 'MOVE'
  | 'INSPECT'
  | 'STRIP_STUFF'
  | 'REPAIR'
  | 'WASH'
  | 'SURVEY';

/** Prisma WorkInstructionStatus — per spec §4.1 */
export type WorkInstructionStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

/** Prisma RepairEstimateStatus — per spec §4.1 */
export type RepairEstimateStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED';

/** Prisma ContainerRepairStatus — per spec §4.1 */
export type ContainerRepairStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type RepairStandard = 'IICL' | 'CARRIER' | 'DEPOT';

/** Prisma DamageType — per spec §4.1 */
export type DamageType =
  | 'DENT'
  | 'HOLE'
  | 'CUT'
  | 'BEND'
  | 'CORROSION'
  | 'OTHER';

/** Prisma RepairMethod — per spec §4.1 */
export type RepairMethod = 'WELD' | 'PATCH' | 'SEAL' | 'REPLACE';

/** Prisma AppointmentStatus — per spec §4.1 */
export type AppointmentStatus = 'BOOKED' | 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED';

export type TariffDirection = 'IMPORT' | 'EXPORT' | 'BOTH';

/** Prisma EdiTemplateEventType — per spec §4.1 */
export type EdiTemplateEventType = 'GATE_IN' | 'GATE_OUT' | 'SHIFT';

/** Prisma ReleaseOrderStatus — per spec §4.1 */
export type ReleaseOrderStatus =
  | 'PENDING'
  | 'AUTHORIZED'
  | 'FULFILLED'
  | 'CANCELLED';

/** Prisma ReleaseOrderItemStatus — per spec §4.1 */
export type ReleaseOrderItemStatus = 'PENDING' | 'MATCHED' | 'CANCELLED';

/** Prisma DepotOrderStatus — per spec §4.1 */
export type DepotOrderStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

/** Prisma SessionType — per spec §4.1 */
export type SessionType = 'STANDARD' | 'PRIORITY' | 'STRIPPING' | 'STUFFING';

/** Prisma YardZoneType — per spec §4.1 */
export type YardZoneType = 'IMPORT' | 'EXPORT' | 'EMPTY' | 'DANGEROUS_GOODS' | 'REEFER' | 'STRIPPING_STUFFING';

// ─── ContPark Alignment — spec §10 interface types ───────────────────────────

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

export interface EirSummary {
  id: string;
  eirType: EirType;
  containerNumber: string;
  containerVisitId: string;
  conditionCode: ContainerConditionCode;
  issuedAt: string;
  createdById: string;
}

export interface EirDetail extends EirSummary {
  damages: ContainerDamageSummary[];
  sealStatus: SealStatus | null;
  actualSeal: string | null;
  notes: string | null;
}

export interface ContainerDamageSummary {
  id: string;
  componentCode: string;
  damageCode: string;
  face: DamageFace | null;
  repairCode: string | null;
  quantity: number;
  estimatedCost: number | null;
  photoRef: string | null;
}

export interface TruckAppointmentSummary {
  id: string;
  appointmentNumber: string;
  status: AppointmentStatus;
  scheduledAt: string;
  plateNumber: string;
  transporter: string | null;
  containerNumbers: string[];
}

export interface YardZone {
  id: string;
  code: string;
  name: string;
  zoneType: YardZoneType;
  icdId: string;
  active: boolean;
}

export interface WorkInstruction {
  id: string;
  instructionNumber: string;
  workType: WorkInstructionType;
  status: WorkInstructionStatus;
  containerVisitId: string;
  containerNumber: string;
  assignedToId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface RepairEstimateSummary {
  id: string;
  estimateNumber: string;
  status: RepairEstimateStatus;
  containerVisitId: string;
  containerNumber: string;
  repairStandard: RepairStandard;
  totalCost: number;
  currency: string;
  submittedAt: string | null;
  approvedAt: string | null;
}

export interface RepairEstimateItem {
  id: string;
  componentCode: string;
  damageCode: string;
  repairCode: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface RepairEstimateDetail extends RepairEstimateSummary {
  items: RepairEstimateItem[];
  repairWorkOrder: RepairWorkOrderSummary | null;
  notes: string | null;
}

export interface RepairWorkOrderSummary {
  id: string;
  workOrderNumber: string;
  repairStatus: ContainerRepairStatus;
  assignedToId: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface EdiTemplateSummary {
  id: string;
  name: string;
  eventType: EdiTemplateEventType;
  icdId: string;
  activeVersionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReleaseOrderSummary {
  id: string;
  releaseNumber: string;
  status: ReleaseOrderStatus;
  consigneeId: string;
  consigneeName: string;
  itemCount: number;
  createdAt: string;
  authorizedAt: string | null;
}

export interface DepotOrderSummary {
  id: string;
  orderNumber: string;
  status: DepotOrderStatus;
  shippingLineId: string;
  shippingLineName: string;
  targetCount: number;
  releasedCount: number;
  validFrom: string;
  validUntil: string | null;
}

export interface DashboardSummary {
  containersInYard: number;
  gatePendingToday: number;
  pendingRepairs: number;
  activeHolds: number;
  pendingReleaseOrders: number;
  pendingDepotOrders: number;
  pendingTruckAppointments: number;
  generatedAt: string;
}

export interface WorkQueueResponse {
  generatedAt: string;
  timezone: string;
  shift: {
    code: string;
    label: string;
    localTimeRange: string;
  };
  sla: {
    gateInMinutes: number;
    yardAssignMinutes: number;
    dueSoonMinutes: number;
    gateOutDueSoonMinutes: number;
    yardGateOutHighMinutes: number;
    yardGateOutMediumMinutes: number;
    holdMediumMinutes: number;
    holdHighMinutes: number;
  };
  summary: {
    total: number;
    highPriority: number;
    overdue: number;
    dueSoon: number;
    gateIn: number;
    yardAssign: number;
    yardOperations: number;
    gateOut: number;
    activeHoldContainers: number;
    agedHoldContainers: number;
    highAgeHoldContainers: number;
  };
  items: WorkQueueItem[];
}
