import { HandoverReportService } from './handover-report.service';
import { ReportTimeService } from './report-time.service';

it('filters handovers by the visit ICD and the full local date, returning navigable records', async () => {
  const findMany = jest
    .fn()
    .mockResolvedValue([
      {
        id: 'h',
        transportCode: 'TR-2',
        status: 'PARTNER_CONFIRMED',
        createdAt: new Date('2026-11-02T03:00:00Z'),
        containerVisit: { container: { containerNumber: 'CN-1' } },
      },
    ]);
  const service = new HandoverReportService(
    { transportHandover: { findMany } } as never,
    new ReportTimeService(),
  );
  const report = await service.getReport('ICD-A', { fromDate: '2026-11-02', toDate: '2026-11-02' });
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        containerVisit: { icdId: 'ICD-A' },
        createdAt: { gte: new Date('2026-11-01T17:00:00Z'), lt: new Date('2026-11-02T17:00:00Z') },
      },
    }),
  );
  expect(report.data[0]).toMatchObject({
    id: 'h',
    transportCode: 'TR-2',
    containerNumber: 'CN-1',
    status: 'PARTNER_CONFIRMED',
  });
});
