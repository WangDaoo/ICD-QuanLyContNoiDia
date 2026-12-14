// src/modules/yard/services/yard-footprint.service.ts
import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type {
  ActivePlacement,
  FootprintContainerSize,
  FootprintSlot,
} from '../utils/yard-footprint.util';

type DbClient = Prisma.TransactionClient;

@Injectable()
export class YardFootprintService {
  constructor(private readonly prisma: PrismaService) {}

  async loadSnapshot(
    db: DbClient,
    icdId: string,
    blockIds?: string[],
  ): Promise<{ slots: FootprintSlot[]; placements: ActivePlacement[] }> {
    const blockWhere: Prisma.YardBlockWhereInput = {
      icdId,
      ...(blockIds?.length ? { id: { in: blockIds } } : {}),
    };

    const rawSlots = await db.yardSlot.findMany({
      where: { yardBlock: blockWhere },
      select: {
        id: true,
        yardBlockId: true,
        rowNo: true,
        bayNo: true,
        tierNo: true,
        slotCode: true,
        operational: true,
        supportedContainerType: true,
      },
    });

    const rawLogs = await db.containerLocationLog.findMany({
      where: {
        endedAt: null,
        yardSlot: { yardBlock: blockWhere },
      },
      select: {
        yardSlotId: true,
        containerVisitId: true,
        containerVisit: {
          select: {
            container: { select: { containerNumber: true, size: true } },
          },
        },
      },
    });

    const slots: FootprintSlot[] = rawSlots;
    const placements: ActivePlacement[] = rawLogs.map((log) => ({
      containerVisitId: log.containerVisitId,
      containerNumber: log.containerVisit.container.containerNumber,
      containerSize: log.containerVisit.container.size as FootprintContainerSize,
      yardSlotId: log.yardSlotId,
    }));

    return { slots, placements };
  }

  /** Locks slots FOR UPDATE in ascending id order (deadlock-safe regardless of caller order). */
  async lockSlots(tx: Prisma.TransactionClient, icdId: string, slotIds: string[]): Promise<void> {
    for (const slotId of [...new Set(slotIds)].sort()) {
      await tx.$queryRaw(
        Prisma.sql`SELECT ys.id FROM yard_slot ys INNER JOIN yard_block yb ON yb.id = ys.yard_block_id WHERE ys.id = ${slotId} AND yb.icd_id = ${icdId} FOR UPDATE`,
      );
    }
  }
}
