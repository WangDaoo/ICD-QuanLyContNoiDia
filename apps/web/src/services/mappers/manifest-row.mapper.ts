import type { Manifest } from '../../types';
import { asEnum, asNumber, asRecord, asString } from './api-response.mapper';

export type ManifestStatus = Manifest['status'];

export const MANIFEST_STATUSES: readonly ManifestStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'CANCELLED',
];

export interface ManifestRow {
  id: string;
  code: string;
  status: ManifestStatus;
  manifestNo: string;
  vesselName: string;
  voyageNo: string;
  eta: string;
  portOfLoading: string;
  portOfDischarge: string;
  shippingLineName: string;
  shippingLineId: string;
  masterBlCount: number;
  createdByName: string;
  createdAt: string;
}

export function mapManifestRow(record: Record<string, unknown>): ManifestRow {
  const shippingLine = asRecord(record.shippingLine);
  const createdByUser = asRecord(record.createdByUser);
  const id = asString(record.id);
  return {
    id,
    code: id.slice(0, 8).toUpperCase(),
    status: asEnum(record.status, MANIFEST_STATUSES, 'DRAFT'),
    manifestNo: asString(record.manifestNo),
    vesselName: asString(record.vesselName),
    voyageNo: asString(record.voyageNo),
    eta: asString(record.eta),
    portOfLoading: asString(record.portOfLoading),
    portOfDischarge: asString(record.portOfDischarge),
    shippingLineName: asString(shippingLine.name),
    shippingLineId: asString(shippingLine.id),
    masterBlCount: asNumber(record.masterBlCount, 0),
    createdByName: asString(createdByUser.name),
    createdAt: asString(record.createdAt),
  };
}
