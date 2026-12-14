// apps/web/src/services/mappers/table-page.mapper.ts
import type { TablePage } from '../../components/data-table/table-query';
import { asRecord, asRecords } from './api-response.mapper';

function whole(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback;
}

/** Maps `{ data: [...], meta: {...} }` from a server-side list endpoint (spec §3.7). */
export function mapTablePage<Row>(
  response: unknown,
  mapRow: (record: Record<string, unknown>) => Row,
): TablePage<Row> {
  const body = asRecord(response);
  if (!Array.isArray(body.data)) throw new Error('Invalid list response from API');
  const data = asRecords(body.data).map(mapRow);
  const meta = asRecord(body.meta);
  const pageSize = whole(meta.pageSize, data.length) || 1;
  const total = whole(meta.total, data.length);
  const statusCounts: Record<string, number> = {};
  for (const [key, value] of Object.entries(asRecord(meta.statusCounts))) statusCounts[key] = whole(value, 0);
  return {
    data,
    meta: {
      page: Math.max(1, whole(meta.page, 1)),
      pageSize,
      total,
      totalPages: whole(meta.totalPages, Math.ceil(total / pageSize)),
      statusCounts,
    },
  };
}
