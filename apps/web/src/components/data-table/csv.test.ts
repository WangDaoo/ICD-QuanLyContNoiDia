// apps/web/src/components/data-table/csv.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvCell, csvColumnsOf, csvFileName, exportAllPages, toCsv } from './csv';
import type { TableApiParams, TablePage } from './table-query';

test('csvCell neutralises formulas and quotes special characters', () => {
  assert.equal(csvCell('abc'), 'abc');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line\nbreak'), '"line\nbreak"');
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('-5'), "'-5");
  assert.equal(csvCell('+84'), "'+84");
  assert.equal(csvCell('@x,y'), `"'@x,y"`);
  assert.equal(csvCell('\t=DDE(cmd)'), "'\t=DDE(cmd)");
  assert.equal(csvCell('\r+1'), "\"'\r+1\"");
});

test('toCsv writes a BOM, CRLF lines and a trailing CRLF', () => {
  const columns = [
    { header: 'Số', csv: (row: { code: string; note: string }) => row.code },
    { header: 'Ghi chú', csv: (row: { code: string; note: string }) => row.note },
  ];
  assert.equal(toCsv(columns, [{ code: 'A1', note: 'x,y' }]), '﻿Số,Ghi chú\r\nA1,"x,y"\r\n');
});

test('csvFileName uses Vietnam time', () => {
  assert.equal(csvFileName('truck-visits', new Date('2026-12-12T01:05:00.000Z')), 'truck-visits-20261212-0805.csv');
});

function fakeFetch(total: number) {
  const calls: TableApiParams[] = [];
  const fetchPage = async (params: TableApiParams): Promise<TablePage<number>> => {
    calls.push(params);
    const page = Number(params.page);
    const size = Number(params.pageSize);
    const start = (page - 1) * size;
    const data = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, index) => start + index);
    return { data, meta: { page, pageSize: size, total, totalPages: Math.ceil(total / size), statusCounts: {} } };
  };
  return { calls, fetchPage };
}

test('exportAllPages stops at 2000 rows and reports truncation', async () => {
  const { calls, fetchPage } = fakeFetch(3000);
  const result = await exportAllPages(fetchPage, { status: 'ARRIVED', page: 3, pageSize: 50 });
  assert.equal(calls.length, 10);
  assert.deepEqual(calls[0], { status: 'ARRIVED', page: 1, pageSize: 200 });
  assert.equal(result.rows.length, 2000);
  assert.equal(result.total, 3000);
  assert.equal(result.truncated, true);
});

test('exportAllPages reads every page of a small result', async () => {
  const { calls, fetchPage } = fakeFetch(250);
  const result = await exportAllPages(fetchPage, {});
  assert.equal(calls.length, 2);
  assert.equal(result.rows.length, 250);
  assert.equal(result.truncated, false);
});

test('csvColumnsOf keeps only columns that define csv', () => {
  const columns = csvColumnsOf<{ a: string }>([{ header: 'A', csv: (row) => row.a }, { header: 'B' }]);
  assert.equal(columns.length, 1);
  assert.equal(columns[0].header, 'A');
});
