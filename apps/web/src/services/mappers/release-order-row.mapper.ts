import type { ReleaseOrderStatus } from '../../types';
import { asEnum, asOptionalString, asRecord, asRecords, asString } from './api-response.mapper';

export const RELEASE_ORDER_STATUSES = [
  'PENDING',
  'AUTHORIZED',
  'FULFILLED',
  'CANCELLED',
] as const satisfies readonly ReleaseOrderStatus[];

export type ReleaseOrderItemStatus = 'PENDING' | 'MATCHED' | 'CANCELLED';

const RELEASE_ORDER_ITEM_STATUSES = [
  'PENDING',
  'MATCHED',
  'CANCELLED',
] as const satisfies readonly ReleaseOrderItemStatus[];

export interface ReleaseOrderItemRow {
  id: string;
  containerNumber: string;
  status: ReleaseOrderItemStatus;
}

export interface ReleaseOrderRow {
  id: string;
  reference: string;
  referenceNumber: string;
  status: ReleaseOrderStatus;
  consigneeId: string;
  consigneeName: string;
  validUntil: string | null;
  notes: string;
  authorizedAt: string | null;
  authorizedByName: string;
  createdAt: string;
  items: ReleaseOrderItemRow[];
  matchedCount: number;
  itemCount: number;
  containerNumbers: string[];
}

export function mapReleaseOrderRow(record: Record<string, unknown>): ReleaseOrderRow {
  const consignee = asRecord(record.consignee);
  const authorizedBy = asRecord(record.authorizedBy);
  const id = asString(record.id);
  const referenceNumber = asString(record.referenceNumber);
  const reference = referenceNumber || id.slice(0, 8).toUpperCase();

  const items: ReleaseOrderItemRow[] = asRecords(record.items).map((item) => {
    const containerVisit = asRecord(item.containerVisit);
    const containerNumber =
      asString(item.containerNumber) ||
      asString(asRecord(containerVisit.container).containerNumber);
    return {
      id: asString(item.id),
      containerNumber,
      status: asEnum(item.status, RELEASE_ORDER_ITEM_STATUSES, 'PENDING'),
    };
  });

  const matchedCount = items.filter((item) => item.status === 'MATCHED').length;
  const containerNumbers = items.map((item) => item.containerNumber).filter((n) => n !== '');

  return {
    id,
    reference,
    referenceNumber,
    status: asEnum(record.status, RELEASE_ORDER_STATUSES, 'PENDING'),
    consigneeId: asString(record.consigneeId, asString(consignee.id)),
    consigneeName: asString(consignee.name),
    validUntil: asOptionalString(record.validUntil) ?? null,
    notes: asString(record.notes),
    authorizedAt: asOptionalString(record.authorizedAt) ?? null,
    authorizedByName: asString(authorizedBy.name),
    createdAt: asString(record.createdAt),
    items,
    matchedCount,
    itemCount: items.length,
    containerNumbers,
  };
}
