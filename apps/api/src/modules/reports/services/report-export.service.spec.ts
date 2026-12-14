import { Workbook } from 'exceljs';
import { ReportExportService } from './report-export.service';
import { ReportTimeService } from './report-time.service';

it('writes a readable workbook with all seven report families using the selected range', async () => {
  const query = {fromDate: '2026-11-01', toDate: '2026-11-03', yardEodDate: '2026-11-02'};
  const handovers = {getReport: jest.fn().mockResolvedValue({data:[{transportCode:'HO-5',status:'IN_TRANSIT'}]})};
  const yard = {getCurrent:jest.fn().mockResolvedValue({data:[]}),getEod:jest.fn().mockResolvedValue({data:[]})};
  const summary = {yard:{},gateToday:{},revenueMonth:{},outstandingDebt:{},freeDayWarnings:{},operationalHolds:{},ediAlerts:{}};
  const service = new ReportExportService(new ReportTimeService(),
    {getDashboardSummary: async()=>summary} as never,{getReport:async()=>({daily:[]})} as never,
    {getReport:async()=>({data:[]})} as never,yard as never,handovers as never,{
      getRevenueReport:async()=>({series:[{bucket:'2026-11-03',amount:75}]}),getOutstandingDebtReport:async()=>({data:[]}),
    } as never);
  const bytes = await service.exportToExcel('ICD-1',query);
  const workbook = new Workbook();
  await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
  expect(workbook.worksheets.map(sheet=>sheet.name)).toEqual([
    'Summary','Gate Activity','Container Turnover','Yard Inventory','Yard EOD','Revenue','Outstanding Debt','Handovers',
  ]);
  expect(workbook.getWorksheet('Handovers')?.getCell('A2').value).toBe('HO-5');
  expect(workbook.getWorksheet('Revenue')?.getCell('B2').value).toBe(75);
  expect(handovers.getReport).toHaveBeenCalledWith('ICD-1',query);
  expect(yard.getEod).toHaveBeenCalledWith('ICD-1',{date:query.yardEodDate,timeZone:'Asia/Ho_Chi_Minh'});
});
