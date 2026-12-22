// apps/web/src/services/mappers/movement-order-row.mapper.ts
import type { MovementOrderStatus } from '../../types';
import { asEnum, asOptionalString, asRecord, asString } from './api-response.mapper';

export const MOVEMENT_ORDER_STATUSES: readonly MovementOrderStatus[] = [
  'DRAFT',
  'AUTHORIZED',
  'EXPIRED',
  'CANCELLED',
];

/** Movement orders have no order number column; every screen shows this short code derived from the id. */
export function movementOrderCode(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

export interface MovementOrderRow {
  id: string;
  code: string;
  status: MovementOrderStatus;
  containerVisitId: string;
  /** Trạng thái Container Visit — AUTHORIZED nghĩa là chưa Gate-in theo lệnh này. */
  containerVisitState: string;
  containerNumber: string;
  manifestNo: string;
  mblNumber: string;
  hblNumber: string;
  consigneeName: string;
  createdAt: string;
  createdByName: string;
  expiresAt: string | null;
  authorizedAt: string | null;
  authorizedByName: string;
  /** Set only for CANCELLED orders that were cancelled with a reason. */
  cancelReason: string | null;
}

export function mapMovementOrderRow(record: Record<string, unknown>): MovementOrderRow {
  const visit = asRecord(record.containerVisit);
  const container = asRecord(visit.container);
  const houseBl = asRecord(visit.houseBl);
  const masterBl = asRecord(houseBl.masterBl);
  const manifest = asRecord(masterBl.manifest);
  const consignee = asRecord(houseBl.consignee);
  const createdByUser = asRecord(record.createdByUser);
  const authorizedByUser = asRecord(record.authorizedByUser);
  const id = asString(record.id);
  return {
    id,
    code: movementOrderCode(id),
    status: asEnum(record.status, MOVEMENT_ORDER_STATUSES, 'DRAFT'),
    containerVisitId: asString(record.containerVisitId),
    containerVisitState: asString(visit.state),
    containerNumber: asString(container.containerNumber),
    manifestNo: asString(manifest.manifestNo),
    mblNumber: asString(masterBl.mblNumber),
    hblNumber: asString(houseBl.hblNumber),
    consigneeName: asString(consignee.name),
    createdAt: asString(record.createdAt),
    createdByName: asString(createdByUser.name),
    expiresAt: asOptionalString(record.expiresAt) ?? null,
    authorizedAt: asOptionalString(record.authorizedAt) ?? null,
    authorizedByName: asString(authorizedByUser.name),
    cancelReason: asOptionalString(record.cancelReason) ?? null,
  };
}
