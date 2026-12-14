import { asEnum, asNumber, asOptionalString, asRecord, asString } from './api-response.mapper';

export type DepotOrderStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type WorkInstructionType = 'MOVE' | 'INSPECT' | 'STRIP_STUFF' | 'REPAIR' | 'WASH' | 'SURVEY';

export const DEPOT_ORDER_STATUSES: readonly DepotOrderStatus[] = [
  'DRAFT',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
];

const WORK_INSTRUCTION_TYPES: readonly WorkInstructionType[] = [
  'MOVE', 'INSPECT', 'STRIP_STUFF', 'REPAIR', 'WASH', 'SURVEY',
];

export interface DepotOrderRow {
  id: string;
  code: string;             // id.slice(0,8).toUpperCase()
  status: DepotOrderStatus;
  referenceNumber: string | null;
  shippingLineId: string;
  shippingLineName: string;
  orderType: WorkInstructionType;
  quantity: number;
  visitCount: number;       // từ _count.visits
  dueDate: string | null;
  notes: string | null;
  createdAt: string;
}

export function mapDepotOrderRow(record: Record<string, unknown>): DepotOrderRow {
  const shippingLine = asRecord(record.shippingLine);
  const count = asRecord(record._count);
  const id = asString(record.id);
  return {
    id,
    code: id.slice(0, 8).toUpperCase(),
    status: asEnum(record.status, DEPOT_ORDER_STATUSES, 'DRAFT'),
    referenceNumber: asOptionalString(record.referenceNumber) ?? null,
    shippingLineId: asString(shippingLine.id),
    shippingLineName: asString(shippingLine.name),
    orderType: asEnum(record.orderType, WORK_INSTRUCTION_TYPES, 'MOVE'),
    quantity: asNumber(record.quantity),
    visitCount: asNumber(count.visits),
    dueDate: asOptionalString(record.dueDate) ?? null,
    notes: asOptionalString(record.notes) ?? null,
    createdAt: asString(record.createdAt),
  };
}
