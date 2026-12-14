import assert from 'node:assert/strict';
import test from 'node:test';
import { reportRequest, toCsv, reportTables } from './reports';
const range = { fromDate: '2026-11-01', toDate: '2026-11-12' };
test('report period semantics distinguish ranges, snapshot dates and live inventory', () => {
  assert.deepEqual(reportRequest('gate', range), { path: '/reports/gate-activity', params: range });
  assert.deepEqual(reportRequest('eod', range), {
    path: '/reports/yard-inventory/eod',
    params: { date: range.toDate },
  });
  assert.deepEqual(reportRequest('yard', range), {
    path: '/reports/yard-inventory/current',
    params: {},
  });
  assert.equal(reportRequest('handover', range).path, '/reports/handovers');
});
test('CSV exports the selected table and preserves quoted cells and safe spreadsheet text', () => {
  const tables = reportTables('handover', {
    data: [
      {
        id: 'a',
        transportCode: '=cmd',
        containerNumber: 'A,"B',
        status: 'READY',
        createdAt: '2026-11-04',
      },
    ],
  });
  const csv = toCsv(tables[0]!);
  assert.ok(csv.includes('"\'=cmd"'));
  assert.ok(csv.includes('"A,""B"'));
  assert.throws(() => reportTables('gate', {}));
});
