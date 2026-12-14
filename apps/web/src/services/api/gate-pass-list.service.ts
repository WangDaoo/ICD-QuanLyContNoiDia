// apps/web/src/services/api/gate-pass-list.service.ts
import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { asRecord, unwrapData } from '../mappers/api-response.mapper';
import { mapGatePassRow, type GatePassRow } from '../mappers/gate-pass-row.mapper';
import { mapTablePage } from '../mappers/table-page.mapper';
import { apiClient } from './client';

/** Read side of the gate-pass table (spec §6.1). Writes stay on the AppContext functions. */
export function fetchGatePassPage(params: TableApiParams): Promise<TablePage<GatePassRow>> {
  return apiClient.get<unknown>('/gate-passes', { params }).then((body) => mapTablePage(body, mapGatePassRow));
}

export const QR_TOKEN_MISSING = 'Không nhận được mã QR.';

export function qrTokenFrom(body: unknown): string {
  const raw = asRecord(unwrapData(body)).qrToken;
  if (typeof raw !== 'string' || raw.trim() === '') throw new Error(QR_TOKEN_MISSING);
  return raw;
}

/** Only ACTIVE, unexpired passes have a QR; the API answers 409 otherwise. */
export function fetchGatePassQrToken(gatePassId: string): Promise<string> {
  if (!gatePassId.trim()) return Promise.reject(new Error(QR_TOKEN_MISSING));
  return apiClient.get<unknown>(`/gate-passes/${encodeURIComponent(gatePassId)}/qr`).then(qrTokenFrom);
}
