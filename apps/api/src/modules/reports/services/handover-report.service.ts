import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { ReportRangeDto } from '../dto/report-range.dto';
import { ReportTimeService } from './report-time.service';

@Injectable()
export class HandoverReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reportTime: ReportTimeService,
  ) {}

  async getReport(icdId: string, query: ReportRangeDto) {
    const { fromDate, toDate, timeZone, fromAt, toAtExclusive } =
      this.reportTime.resolveRange(query);
    const rows = await this.prisma.transportHandover.findMany({
      where: { containerVisit: { icdId }, createdAt: { gte: fromAt, lt: toAtExclusive } },
      select: {
        id: true,
        transportCode: true,
        createdAt: true,
        status: true,
        containerVisit: { select: { container: { select: { containerNumber: true } } } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return {
      period: { fromDate, toDate, timeZone },
      data: rows.map(({ containerVisit, ...row }) => ({
        ...row,
        containerNumber: containerVisit.container.containerNumber,
      })),
    };
  }
}
