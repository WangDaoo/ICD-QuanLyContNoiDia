// apps/web/src/components/truck-visits/gate-in-form.ts
import type { AppContextType } from '../../context/AppContext';
import type { GateInContextResponse } from '../../services/api/gate-in.service';
import { asOptionalString, asRecord, asString } from '../../services/mappers/api-response.mapper';
import type { TruckVisitRow } from '../../services/mappers/truck-visit-row.mapper';

export const GATE_IN_MESSAGES = {
  sealWeight: 'Nhập seal thực tế và trọng lượng dương.',
  sealNote: 'Seal khác khai báo: cần ghi rõ lý do.',
} as const;

export type GateInPayload = Parameters<AppContextType['gateInContainer']>[0];

export interface GateInBlockInfo {
  containerVisitId: string;
  containerNumber: string;
  /** e.g. "40' DRY · 45G1"; '' when the context has no container data. */
  sizeLabel: string;
  consigneeName: string;
  hblNumber: string;
  expectedSeal: string;
  /** Declared gross weight as typed into the form; '' when unknown. */
  declaredWeightKg: string;
  alreadyReceived: boolean;
  receivedAt: string | null;
}

export interface GateInDraft {
  seal: string;
  weight: string;
  notes: string;
}

export function gateInBlockFromContext(
  containerVisitId: string,
  fallbackNumber: string,
  context: GateInContextResponse,
): GateInBlockInfo {
  const visit = context.containerVisit;
  const container = asRecord(visit.container);
  const houseBl = asRecord(visit.houseBl);
  const size = asString(container.size).replace(/^SIZE_/, '');
  const reception = asRecord(context.reception);
  const alreadyReceived = context.alreadyReceived || context.reception !== null;
  return {
    containerVisitId,
    containerNumber: asString(container.containerNumber, fallbackNumber),
    // The ISO code is what tells a high cube (45G1) from a standard 40' (42G1) at the gate.
    sizeLabel: [[size && `${size}'`, asString(container.type)].filter(Boolean).join(' '), asString(container.isoCode)]
      .filter(Boolean)
      .join(' · '),
    consigneeName: asString(asRecord(houseBl.consignee).name),
    hblNumber: asString(houseBl.hblNumber),
    expectedSeal: asString(visit.expectedSeal),
    declaredWeightKg: asString(visit.grossWeight),
    alreadyReceived,
    receivedAt: alreadyReceived
      ? (asOptionalString(reception.receivedAt) ?? asOptionalString(visit.gateInAt) ?? null)
      : null,
  };
}

export function initialDraft(info: GateInBlockInfo): GateInDraft {
  return { seal: info.expectedSeal, weight: info.declaredWeightKg, notes: '' };
}

export function isDraftDirty(info: GateInBlockInfo, draft: GateInDraft): boolean {
  const start = initialDraft(info);
  return draft.seal !== start.seal || draft.weight !== start.weight || draft.notes !== start.notes;
}

export function sealDiffers(actual: string, expected: string): boolean {
  return actual.trim().toUpperCase() !== expected.trim().toUpperCase();
}

/** Returns the first rule the draft breaks, or null when it can be sent. */
export function validateGateInDraft(info: GateInBlockInfo, draft: GateInDraft): string | null {
  const weight = Number(draft.weight);
  if (!draft.seal.trim() || !Number.isFinite(weight) || weight <= 0) return GATE_IN_MESSAGES.sealWeight;
  if (sealDiffers(draft.seal, info.expectedSeal) && !draft.notes.trim()) return GATE_IN_MESSAGES.sealNote;
  return null;
}

export function toGateInPayload(
  info: GateInBlockInfo,
  truck: Pick<TruckVisitRow, 'id' | 'vehiclePlate' | 'driverName'>,
  draft: GateInDraft,
): GateInPayload {
  return {
    visitId: info.containerVisitId,
    truckVisitId: truck.id,
    actualSeal: draft.seal.trim().toUpperCase(),
    actualWeightKg: Number(draft.weight),
    vehiclePlate: truck.vehiclePlate,
    driverName: truck.driverName,
    conditionNotes: draft.notes.trim() || undefined,
  };
}
