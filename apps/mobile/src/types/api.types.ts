/**
 * api.types.ts
 *
 * Mục đích:
 * Type API chung cho Mobile.
 *
 * Quy tắc khi triển khai:
 * - Không chứa business logic nghiệp vụ.
 *
 * Lưu ý:
 * - Không tự ý mở rộng trách nhiệm của file nếu chưa cập nhật RULES.md của module.
 */

// ─── ContPark Alignment — mobile API types ───────────────────────────────────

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
export type ContainerRepairStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

/** Prisma AppointmentStatus — per spec §4.1 */
export type AppointmentStatus = 'BOOKED' | 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED';

export interface EirSummary {
  id: string;
  eirType: EirType;
  containerNumber: string;
  containerVisitId: string;
  conditionCode: ContainerConditionCode;
  /** Mapped from EirRecord.createdAt — the EirRecord model has no issuedAt column */
  createdAt: string;
}

export interface ContainerDamageSummary {
  id: string;
  /** Maps to ContainerDamage.cedexComponent */
  cedexComponent: string | null;
  /** Maps to ContainerDamage.cedexDamageCode */
  cedexDamageCode: string | null;
  /** Maps to ContainerDamage.cedexRepairCode */
  cedexRepairCode: string | null;
  face: DamageFace | null;
  severity: number | null;
}

export interface RepairEstimateSummary {
  id: string;
  estimateNumber: string;
  status: RepairEstimateStatus;
  containerVisitId: string;
  containerNumber: string;
  totalCost: number;
  currency: string;
  submittedAt: string | null;
}

export interface RepairWorkOrderSummary {
  id: string;
  workOrderNumber: string;
  repairStatus: ContainerRepairStatus;
  assignedToId: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface WorkInstructionSummary {
  id: string;
  instructionNumber: string;
  workType: WorkInstructionType;
  status: WorkInstructionStatus;
  containerVisitId: string;
  containerNumber: string;
  assignedToId: string | null;
}

export interface TruckAppointmentSummary {
  id: string;
  appointmentNumber: string;
  status: AppointmentStatus;
  scheduledAt: string;
  plateNumber: string;
  containerNumbers: string[];
}
