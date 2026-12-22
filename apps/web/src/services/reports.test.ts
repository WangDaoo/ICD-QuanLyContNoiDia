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
test('report cells show dates, money and codes the way operators read them', async () => {
  const { reportCellText } = await import('./reports');
  assert.equal(reportCellText('date', '2026-12-22'), '22/12/2026');
  assert.equal(reportCellText('bucket', '2026-12-13'), '13/12/2026');
  assert.equal(reportCellText('bucket', '2026-12'), '12/2026');
  assert.equal(reportCellText('bucket', '2026-Q4'), 'Quý 4/2026');
  assert.equal(reportCellText('hour', 8), '08:00');
  assert.equal(reportCellText('amount', 13706000), '13.706.000');
  assert.equal(reportCellText('outstandingAmount', '990000.5'), '990.000,5');
  assert.equal(reportCellText('totalOutstanding', 0), '0');
  assert.equal(reportCellText('method', 'BANK_TRANSFER'), 'Chuyển khoản');
  assert.equal(reportCellText('method', 'CASH'), 'Tiền mặt');
  assert.equal(reportCellText('status', 'IN_TRANSIT'), 'Đang vận chuyển');
  assert.equal(reportCellText('gateInAt', '2026-12-22T04:47:59.665Z'), '22/12/2026 11:47');
  assert.equal(reportCellText('debtAlert', true), 'Có');
  assert.equal(reportCellText('containerNumber', 'UXTU7712012'), 'UXTU7712012');
  assert.equal(reportCellText('consignee', { id: 'c-1', name: 'Vinatex' }), 'Vinatex');
  assert.equal(reportCellText('amount', null), '');
});
