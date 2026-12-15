import type { TableApiParams, TablePage } from '../../components/data-table/table-query';
import { mapTablePage } from '../mappers/table-page.mapper';
import { mapManifestRow, type ManifestRow } from '../mappers/manifest-row.mapper';
import { asRecord, asRecords, asString } from '../mappers/api-response.mapper';
import { apiClient } from './client';

/** Đọc danh sách manifest (spec §7.1). Ghi vẫn qua AppContext. */
export function fetchManifestPage(params: TableApiParams): Promise<TablePage<ManifestRow>> {
  return apiClient
    .get<unknown>('/manifests', { params })
    .then((body) => mapTablePage(body, mapManifestRow));
}

export interface MblTree {
  id: string;
  mblNumber: string;
  shippingLineName: string;
  houseBlCount: number;
  houseBls: HblTree[];
}

export interface HblTree {
  id: string;
  hblNumber: string;
  consigneeName: string;
  clearingAgentName: string;
  cargoDescription: string;
  grossWeight: number;
  packageCount: number;
}

/** Tải cây MBL→HBL cho một manifest (spec §7.4). */
export async function fetchManifestTree(manifestId: string): Promise<MblTree[]> {
  const mblRes = await apiClient.get<unknown>(`/manifests/${manifestId}/master-bls`, {
    params: { pageSize: 200, page: 1 },
  });
  const mblData = asRecord(mblRes);
  const mblItems = asRecords(mblData.data ?? (mblData as Record<string, unknown>).items ?? []);

  const trees = await Promise.all(
    mblItems.map(async (mbl) => {
      const mblId = asString(mbl.id);
      const hblRes = await apiClient.get<unknown>(
        `/manifests/${manifestId}/master-bls/${mblId}/house-bls`,
        { params: { pageSize: 200, page: 1 } },
      );
      const hblData = asRecord(hblRes);
      const hblItems = asRecords(hblData.data ?? (hblData as Record<string, unknown>).items ?? []);
      const slRec = asRecord(mbl.shippingLine);
      return {
        id: mblId,
        mblNumber: asString(mbl.mblNumber),
        shippingLineName: asString(slRec.name),
        houseBlCount: hblItems.length,
        houseBls: hblItems.map((hbl) => {
          const consRec = asRecord(hbl.consignee);
          const caRec = asRecord(hbl.clearingAgent);
          return {
            id: asString(hbl.id),
            hblNumber: asString(hbl.hblNumber),
            consigneeName: asString(consRec.name),
            clearingAgentName: asString(caRec.name),
            cargoDescription: asString(hbl.cargoDescription),
            grossWeight: typeof hbl.grossWeight === 'number' ? hbl.grossWeight : 0,
            packageCount: typeof hbl.packageCount === 'number' ? hbl.packageCount : 0,
          };
        }),
      };
    }),
  );
  return trees;
}
