import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { PrismaService } from '../../../database/prisma.service';
import { Prisma, TroubleCaseStatus } from '../../../generated/prisma/client';
import { WORKFLOW_ERROR_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import { TroubleCaseService } from '../../workflow/services/trouble-case.service';
import { QueryTroubleGateDto, type TroubleGateStatus } from '../dtos/query-trouble-gate.dto';
import { buildTroubleGateListOrderBy, buildTroubleGateListWhere } from '../utils/trouble-gate-list-query.util';

@Injectable()
export class TroubleGateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly troubleCaseService: TroubleCaseService,
  ) {}

  async findAll(actor: AuthenticatedUser, query: QueryTroubleGateDto = new QueryTroubleGateDto()) {
    const page = query.page || 1;
    const pageSize = query.pageSize || 20;
    const where = buildTroubleGateListWhere(actor.icdId, query);
    const countTab = (status: TroubleGateStatus) =>
      this.prisma.containerVisit.count({ where: buildTroubleGateListWhere(actor.icdId, query, status) });

    const [total, items, stuck, ready, priority] = await Promise.all([
      this.prisma.containerVisit.count({ where }),
      this.prisma.containerVisit.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: buildTroubleGateListOrderBy(query),
        include: {
          container: true,
          truckVisitLinks: { include: { truckVisit: { include: { transporter: true } } } },
          operationalHolds: {
            where: { status: 'ACTIVE' },
            select: { holdType: true },
          },
        },
      }),
      countTab('STUCK'),
      countTab('READY'),
      countTab('PRIORITY'),
    ]);

    // Luồng ContPark: gắn Trouble Case OPEN của từng visit (một truy vấn cho cả trang).
    const openCasesByVisit = await this.troubleCaseService.findOpenByVisitIds(
      this.prisma,
      items.map((item) => item.id),
    );

    return {
      data: items.map((item) => ({ ...item, openCases: openCasesByVisit.get(item.id) ?? [] })),
      meta: {
        ...getPaginationMeta(page, pageSize, total),
        // Mỗi xe ở Trouble Gate thuộc đúng một trong STUCK/READY; PRIORITY cắt ngang cả hai.
        statusCounts: { ALL: stuck + ready, STUCK: stuck, READY: ready, PRIORITY: priority },
      },
    };
  }

  async setPriorityFlag(visitId: string, priorityFlag: boolean, actor: AuthenticatedUser) {
    const visit = await this.prisma.containerVisit.findFirst({
      where: { id: visitId, icdId: actor.icdId },
    });

    if (!visit) {
      throw new NotFoundException({
        code: 'CONTAINER_VISIT_NOT_FOUND',
        message: 'Không tìm thấy lượt container.',
      });
    }

    return this.prisma.containerVisit.update({
      where: { id: visitId },
      data: { priorityFlag },
    });
  }

  async clearTroubleGate(visitId: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      // Khoá visit trước (quy ước visit → case) để không lệch với override/recheck chạy song song.
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM container_visit WHERE id = ${visitId} AND icd_id = ${actor.icdId} FOR UPDATE`,
      );

      const visit = await tx.containerVisit.findFirst({
        where: { id: visitId, icdId: actor.icdId },
      });

      if (!visit) {
        throw new NotFoundException({
          code: 'CONTAINER_VISIT_NOT_FOUND',
          message: 'Không tìm thấy lượt container.',
        });
      }

      if (!visit.troubleGateAt) {
        throw new BadRequestException({
          code: 'NOT_IN_TROUBLE_GATE',
          message: 'Container không đang trong trạng thái Trouble Gate.',
        });
      }

      const openCaseCount = await tx.troubleCase.count({
        where: { containerVisitId: visitId, status: TroubleCaseStatus.OPEN },
      });
      if (openCaseCount > 0) {
        throw new ConflictException({
          code: WORKFLOW_ERROR_CODES.TROUBLE_CASE_OPEN,
          message: 'Container còn Trouble Case chưa xử lý; duyệt vượt hoặc kiểm tra lại trước khi rời Trouble Gate.',
          openCaseCount,
        });
      }

      const updated = await tx.containerVisit.update({
        where: { id: visitId },
        data: { troubleGateAt: null },
      });

      await tx.containerEvent.create({
        data: {
          visitId,
          eventType: CONTAINER_EVENT_TYPES.TROUBLE_GATE_CLEARED,
          actorId: actor.id,
        },
      });

      return updated;
    });
  }
}
