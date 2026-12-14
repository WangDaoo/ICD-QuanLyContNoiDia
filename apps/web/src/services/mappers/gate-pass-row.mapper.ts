// apps/web/src/services/mappers/gate-pass-row.mapper.ts
import type { GatePass } from '../../types';
import { asEnum, asRecord, asString } from './api-response.mapper';

/** Tab order of the gate-pass table (spec §6.2). */
export const GATE_PASS_STATUSES = ['ACTIVE', 'USED', 'EXPIRED', 'CANCELLED'] as const satisfies readonly Exclude<GatePass['status'], 'UNKNOWN'>[];
export type GatePassStatus = (typeof GATE_PASS_STATUSES)[number];

/** One row of `GET /gate-passes`. It never carries a QR token: the detail drawer asks for it. */
export interface GatePassRow {
  id: string;
  code: string;
  status: GatePassStatus;
  containerVisitId: string;
  containerNumber: string;
  /** Prisma enum, e.g. `SIZE_40`; see `containerSpecLabel`. */
  containerSize: string;
  containerType: string;
  vehiclePlate: string;
  receiverName: string;
  receiverIdNumber: string;
  issuedByName: string;
  issuedAt: string;
  expiresAt: string;
  usedAt: string;
}

export function mapGatePassRow(record: Record<string, unknown>): GatePassRow {
  const visit = asRecord(record.containerVisit);
  const container = asRecord(visit.container);
  return {
    id: asString(record.id),
    code: asString(record.code),
    // An unknown status must never open write actions: treat it like an expired pass.
    status: asEnum(record.status, GATE_PASS_STATUSES, 'EXPIRED'),
    containerVisitId: asString(record.containerVisitId, asString(visit.id)),
    containerNumber: asString(container.containerNumber),
    containerSize: asString(container.size),
    containerType: asString(container.type),
    vehiclePlate: asString(record.vehiclePlate),
    receiverName: asString(record.receiverName),
    receiverIdNumber: asString(record.receiverIdNumber),
    issuedByName: asString(asRecord(record.issuedByUser).name),
    issuedAt: asString(record.issuedAt),
    expiresAt: asString(record.expiresAt),
    usedAt: asString(record.usedAt),
  };
}

/**
 * A pass from AppContext (scan or issue result) as a table row, so its drawer can open before the
 * table reloads. The QR token is dropped on purpose: the drawer fetches a fresh one.
 */
export function gatePassRowFromPass(pass: GatePass): GatePassRow {
  return {
    id: pass.id,
    code: pass.code,
    status: asEnum(pass.status, GATE_PASS_STATUSES, 'EXPIRED'),
    containerVisitId: pass.containerVisitId,
    // `mapGatePassDto` writes '-' when the container number is missing.
    containerNumber: pass.containerNumber === '-' ? '' : pass.containerNumber,
    containerSize: '',
    containerType: '',
    vehiclePlate: pass.vehiclePlate,
    receiverName: pass.receiverName,
    receiverIdNumber: pass.receiverIdNumber,
    issuedByName: '',
    issuedAt: pass.issuedAt,
    expiresAt: pass.expiresAt,
    usedAt: pass.usedAt ?? '',
  };
}

/** Same rule as `effectiveGatePassStatus`: an ACTIVE pass without a future expiry is unusable. */
export function isPastExpiry(row: Pick<GatePassRow, 'status' | 'expiresAt'>, now = Date.now()): boolean {
  if (row.status !== 'ACTIVE') return false;
  const expiry = Date.parse(row.expiresAt);
  return !(Number.isFinite(expiry) && expiry > now);
}

/** `SIZE_40` + `DRY` → `40 DRY`. */
export function containerSpecLabel(size: string, type: string): string {
  return [size.replace(/^SIZE_/, ''), type].filter(Boolean).join(' ');
}
