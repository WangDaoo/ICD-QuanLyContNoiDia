import type { TroubleCaseDto } from '../workflow';
import { asBool, asEnum, asRecord, asRecords, asString } from './api-response.mapper';
import { mapTroubleCaseDto } from './workflow.mapper';

/** `OperationalHold.holdType` (Prisma enum). */
export const HOLD_TYPES = ['CUSTOMS', 'SHIPPING_LINE', 'DAMAGE', 'SECURITY', 'DOCUMENT', 'OTHER'] as const;
export type HoldType = (typeof HOLD_TYPES)[number];

export interface TroubleGateRow {
  /** Container visit id. */
  id: string;
  containerNumber: string;
  priorityFlag: boolean;
  troubleGateAt: string;
  truckVisitCodes: string[];
  plates: string[];
  transporterNames: string[];
  /** Active holds, one entry per type. */
  holds: HoldType[];
  /** Only cases still OPEN. */
  openCases: TroubleCaseDto[];
}

function unique<T extends string>(values: readonly T[]): T[] {
  return [...new Set(values.filter((value) => value !== ''))];
}

export function mapTroubleGateRow(record: Record<string, unknown>): TroubleGateRow {
  const id = asString(record.id);
  const trucks = asRecords(record.truckVisitLinks).map((link) => asRecord(link.truckVisit));
  return {
    id,
    containerNumber: asString(asRecord(record.container).containerNumber) || id.slice(0, 8),
    priorityFlag: asBool(record.priorityFlag),
    troubleGateAt: asString(record.troubleGateAt),
    truckVisitCodes: unique(trucks.map((truck) => asString(truck.visitCode))),
    plates: unique(trucks.map((truck) => asString(truck.vehiclePlate))),
    transporterNames: unique(trucks.map((truck) => asString(asRecord(truck.transporter).name))),
    holds: unique(asRecords(record.operationalHolds).map((hold) => asEnum(hold.holdType, HOLD_TYPES, 'OTHER'))),
    openCases: asRecords(record.openCases)
      .map((item) => mapTroubleCaseDto(item))
      .filter((item) => item.status === 'OPEN'),
  };
}
