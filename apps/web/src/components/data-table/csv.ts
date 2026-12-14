// apps/web/src/components/data-table/csv.ts
import { vietnamDateTimeInput } from '../../lib/time';
import type { TableApiParams, TablePage } from './table-query';

export interface CsvColumn<Row> {
  header: string;
  csv: (row: Row) => string;
}

export const CSV_PAGE_SIZE = 200;
export const CSV_MAX_ROWS = 2000;
export const CSV_TRUNCATED_NOTICE = 'Chỉ xuất 2.000 dòng đầu, hãy lọc hẹp hơn.';

export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv<Row>(columns: readonly CsvColumn<Row>[], rows: readonly Row[]): string {
  const lines = [
    columns.map((column) => csvCell(column.header)).join(','),
    ...rows.map((row) => columns.map((column) => csvCell(column.csv(row))).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function csvFileName(view: string, now: Date = new Date()): string {
  const stamp = vietnamDateTimeInput(now.getTime()).replace(/[-:]/g, '').replace('T', '-');
  return `${view}-${stamp}.csv`;
}

export function csvColumnsOf<Row>(
  columns: readonly { header: string; csv?: (row: Row) => string }[],
): CsvColumn<Row>[] {
  return columns.flatMap((column) => (column.csv ? [{ header: column.header, csv: column.csv }] : []));
}

export async function exportAllPages<Row>(
  fetchPage: (params: TableApiParams) => Promise<TablePage<Row>>,
  params: TableApiParams,
  max: number = CSV_MAX_ROWS,
): Promise<{ rows: Row[]; total: number; truncated: boolean }> {
  const rows: Row[] = [];
  const first = await fetchPage({ ...params, page: 1, pageSize: CSV_PAGE_SIZE });
  const total = first.meta.total;
  rows.push(...first.data);
  for (let page = 2; rows.length < max && page <= first.meta.totalPages; page += 1) {
    const result = await fetchPage({ ...params, page, pageSize: CSV_PAGE_SIZE });
    rows.push(...result.data);
    if (result.data.length === 0) break;
  }
  return { rows: rows.slice(0, max), total, truncated: total > max };
}

export function downloadCsv(fileName: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
