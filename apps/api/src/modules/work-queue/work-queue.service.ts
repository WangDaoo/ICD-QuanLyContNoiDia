import { ForbiddenException, Injectable } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { getPaginationMeta } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { QueryWorkQueueDto } from './dto/query-work-queue.dto';
import {
  WORK_QUEUE_SLA_DEFAULTS,
  WORK_QUEUE_RESPONSIBILITIES,
  WORK_QUEUE_TASK_TYPES,
  WORK_QUEUE_URGENCY,
  type WorkQueueTaskType,
  type WorkQueueUrgency,
} from './work-queue.constants';
import { settingNumber } from '../settings/operational-settings';
import { WorkQueueUrgencyService } from './work-queue-urgency.service';
import { checkpointCodeLabel, checkpointStageLabel, formatTaskTime, workStatusLabel } from './work-queue-texts';

export interface WorkQueueItem {
  id: string;
  type: WorkQueueTaskType;
  title: string;
  description: string;
  entityType: string;
  entityId: string;
  referenceNo?: string;
  containerNo?: string;
  urgency: WorkQueueUrgency;
  dueAt: Date;
  minutesRemaining: number;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const URGENCY_WEIGHT: Record<WorkQueueUrgency, number> = {
  [WORK_QUEUE_URGENCY.OVERDUE]: 1,
  [WORK_QUEUE_URGENCY.CRITICAL]: 2,
  [WORK_QUEUE_URGENCY.HIGH]: 3,
  [WORK_QUEUE_URGENCY.NORMAL]: 4,
};

function compareTasks(a: WorkQueueItem, b: WorkQueueItem) {
  return (
    URGENCY_WEIGHT[a.urgency] - URGENCY_WEIGHT[b.urgency] ||
    a.dueAt.getTime() - b.dueAt.getTime() ||
    a.id.localeCompare(b.id)
  );
}

// A max-heap retains only the first page * pageSize tasks across all eligible sources.
function keepEarliest(heap: WorkQueueItem[], item: WorkQueueItem, limit: number) {
  if (heap.length < limit) {
    let position = heap.length;
    while (position > 0) {
      const parent = Math.floor((position - 1) / 2);
      if (compareTasks(heap[parent]!, item) >= 0) break;
      heap[position] = heap[parent]!;
      position = parent;
    }
    heap[position] = item;
    return;
  }
  if (compareTasks(item, heap[0]!) >= 0) return;
  let position = 0;
  while (position * 2 + 1 < heap.length) {
    let child = position * 2 + 1;
    if (child + 1 < heap.length && compareTasks(heap[child + 1]!, heap[child]!) > 0) child++;
    if (compareTasks(item, heap[child]!) >= 0) break;
    heap[position] = heap[child]!;
    position = child;
  }
  heap[position] = item;
}

type SourcePage = { take: number; orderBy: { id: 'asc' }; cursor?: { id: string }; skip?: number };
async function* scanById<T extends { id: string }>(read: (page: SourcePage) => Promise<T[]>) {
  const batchSize = 200;
  let cursor: string | undefined;
  while (true) {
    const rows = await read({
      take: batchSize,
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    yield* rows;
    if (rows.length < batchSize) return;
    cursor = rows[rows.length - 1]!.id;
  }
}

const BOOKING_TASK_TITLES = {
  INSPECTION: 'Kiểm tra tại bãi',
  STRIPPING: 'Rút hàng tại bãi',
  STUFFING: 'Đóng hàng tại bãi',
} as const;

@Injectable()
export class WorkQueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly urgencyService: WorkQueueUrgencyService,
  ) {}

  async getWorkQueue(actor: AuthenticatedUser, query: QueryWorkQueueDto) {
    const hasExternalRole = actor.roleCodes.some((role) => ['CONSIGNEE', 'AGENT'].includes(role));
    const hasInternalRole = actor.roleCodes.some((role) =>
      ['ADMIN', 'MANAGER', 'OPERATOR', 'GATE_STAFF', 'YARD_STAFF'].includes(role),
    );
    // This aggregate has no permission decorator, so it must enforce the same
    // customer-scope boundary before projecting any ICD-wide source records.
    if (hasExternalRole && !hasInternalRole) {
      throw new ForbiddenException({
        code: 'CUSTOMER_SCOPE_NOT_CONFIGURED',
        message:
          'Tài khoản chưa được liên kết với phạm vi chủ hàng hoặc đại lý. Vui lòng liên hệ quản trị viên.',
      });
    }

    const permissions = new Set<string>(actor.permissionCodes);
    const now = new Date();

    const sources: AsyncIterable<WorkQueueItem>[] = [];

    // 1. GATE_IN tasks
    if (
      (!query.type || query.type === WORK_QUEUE_TASK_TYPES.GATE_IN) &&
      (permissions.has(PERMISSION_CODES.GATE_IN_CREATE) ||
        permissions.has(PERMISSION_CODES.TRUCK_VISIT_READ))
    ) {
      sources.push(this.buildGateInTasks(actor.icdId, now));
    }

    // 2. YARD_ASSIGN tasks
    if (
      (!query.type || query.type === WORK_QUEUE_TASK_TYPES.YARD_ASSIGN) &&
      (permissions.has(PERMISSION_CODES.YARD_UPDATE) || permissions.has(PERMISSION_CODES.YARD_READ))
    ) {
      sources.push(this.buildYardAssignTasks(actor.icdId, now));
    }

    // 3. YARD_OPERATIONS tasks
    if (
      (!query.type || query.type === WORK_QUEUE_TASK_TYPES.YARD_OPERATIONS) &&
      (permissions.has(PERMISSION_CODES.YARD_MOVE) ||
        permissions.has(PERMISSION_CODES.YARD_INSPECT) ||
        permissions.has(PERMISSION_CODES.YARD_BOOKING))
    ) {
      sources.push(this.buildYardOperationTasks(actor.icdId, permissions, now));
    }

    // 4. BILLING tasks
    if (
      (!query.type || query.type === WORK_QUEUE_TASK_TYPES.BILLING) &&
      (permissions.has(PERMISSION_CODES.BILLING_READ) ||
        permissions.has(PERMISSION_CODES.BILLING_MANAGE))
    ) {
      sources.push(this.buildBillingTasks(actor.icdId, now));
    }

    // 5. GATE_OUT tasks
    if (
      (!query.type || query.type === WORK_QUEUE_TASK_TYPES.GATE_OUT) &&
      permissions.has(PERMISSION_CODES.GATE_PASS_USE)
    ) {
      sources.push(this.buildGateOutTasks(actor.icdId, now));
    }

    // 6. TROUBLE_CASE tasks
    if (
      (!query.type || query.type === WORK_QUEUE_TASK_TYPES.TROUBLE_CASE) &&
      permissions.has(PERMISSION_CODES.TROUBLE_GATE_OVERRIDE)
    ) {
      sources.push(this.buildTroubleCaseTasks(actor.icdId, now));
    }

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const limit = page * pageSize;
    const earliest: WorkQueueItem[] = [];
    const summary = { total: 0, overdue: 0, critical: 0, high: 0, normal: 0 };
    for (const source of sources) {
      for await (const task of source) {
        if (query.urgency && task.urgency !== query.urgency) continue;
        summary.total++;
        summary[task.urgency.toLowerCase() as Lowercase<WorkQueueUrgency>]++;
        keepEarliest(earliest, task, limit);
      }
    }
    return {
      data: earliest
        .sort(compareTasks)
        .slice((page - 1) * pageSize)
        .map((task) => ({
          ...task,
          assignedRoles: WORK_QUEUE_RESPONSIBILITIES[task.type],
        })),
      meta: getPaginationMeta(page, pageSize, summary.total),
      summary,
    };
  }

  async getStats(actor: AuthenticatedUser) {
    const queue = await this.getWorkQueue(actor, {
      page: 1,
      pageSize: 1,
      sortOrder: 'desc',
    });
    return queue.summary;
  }

  private async *buildGateInTasks(icdId: string, now: Date): AsyncGenerator<WorkQueueItem> {
    const slaMinutes = settingNumber(
      'GATE_IN_SLA_MINUTES',
      (
        await this.prisma.icdSetting.findUnique({
          where: { icdId_key: { icdId, key: 'GATE_IN_SLA_MINUTES' } },
          select: { value: true },
        })
      )?.value,
    );
    const eligibleTrucks = scanById((page) =>
      this.prisma.truckVisit.findMany({
        ...page,
        where: {
          icdId,
          status: { in: ['ARRIVED', 'IN_PROGRESS'] },
        },
        include: {
          containers: {
            where: { containerVisit: { icdId } },
            include: {
              containerVisit: {
                include: {
                  container: true,
                  reception: true,
                },
              },
            },
          },
        },
      }),
    );

    for await (const truck of eligibleTrucks) {
      const baseTime = truck.arrivedAt ?? truck.createdAt;
      const urgencyResult = this.urgencyService.calculateUrgency(
        baseTime,
        slaMinutes,
        WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
        now,
      );

      for (const tc of truck.containers) {
        if (tc.containerVisit.state === 'AUTHORIZED' && !tc.containerVisit.reception) {
          const containerNo = tc.containerVisit.container.containerNumber;
          yield {
            id: `gate_in_${truck.id}_${tc.containerVisit.id}`,
            type: WORK_QUEUE_TASK_TYPES.GATE_IN,
            title: `Tiếp nhận cổng cho container ${containerNo}`,
            description: `Xe ${truck.vehiclePlate} đã đến cổng lúc ${formatTaskTime(baseTime)}. Cần hoàn tất tiếp nhận hạ bãi/nhập cổng.`,
            entityType: 'TRUCK_VISIT',
            entityId: truck.id,
            referenceNo: truck.visitCode,
            containerNo,
            urgency: urgencyResult.urgency,
            dueAt: urgencyResult.dueAt,
            minutesRemaining: urgencyResult.minutesRemaining,
            metadata: {
              licensePlate: truck.vehiclePlate,
              driverName: truck.driverName,
              containerVisitId: tc.containerVisit.id,
            },
            createdAt: truck.createdAt,
          };
        }
      }
    }
  }

  private async *buildYardAssignTasks(icdId: string, now: Date): AsyncGenerator<WorkQueueItem> {
    const slaMinutes = settingNumber(
      'YARD_ASSIGN_SLA_MINUTES',
      (
        await this.prisma.icdSetting.findUnique({
          where: { icdId_key: { icdId, key: 'YARD_ASSIGN_SLA_MINUTES' } },
          select: { value: true },
        })
      )?.value,
    );
    const containersInYard = scanById((page) =>
      this.prisma.containerVisit.findMany({
        ...page,
        where: {
          icdId,
          state: 'IN_YARD',
          locationLogs: {
            none: {
              endedAt: null,
            },
          },
        },
        include: {
          container: true,
        },
      }),
    );

    for await (const cv of containersInYard) {
      const baseTime = cv.gateInAt ?? cv.updatedAt;
      const urgencyResult = this.urgencyService.calculateUrgency(
        baseTime,
        slaMinutes,
        WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
        now,
      );

      const containerNo = cv.container.containerNumber;

      yield {
        id: `yard_assign_${cv.id}`,
        type: WORK_QUEUE_TASK_TYPES.YARD_ASSIGN,
        title: `Chỉ định vị trí bãi cho container ${containerNo}`,
        description: `Container ${containerNo} đã vào bãi nhưng chưa có vị trí bãi hiện hành.`,
        entityType: 'CONTAINER_VISIT',
        entityId: cv.id,
        containerNo,
        urgency: urgencyResult.urgency,
        dueAt: urgencyResult.dueAt,
        minutesRemaining: urgencyResult.minutesRemaining,
        metadata: {
          size: cv.container.size,
          type: cv.container.type,
          state: cv.state,
        },
        createdAt: cv.createdAt,
      };
    }
  }

  private async *buildYardOperationTasks(
    icdId: string,
    permissions: Set<string>,
    now: Date,
  ): AsyncGenerator<WorkQueueItem> {
    // Pending Yard Movements
    if (permissions.has(PERMISSION_CODES.YARD_MOVE)) {
      const movements = scanById((page) =>
        this.prisma.yardMovement.findMany({
          ...page,
          where: {
            containerVisit: {
              icdId,
            },
            status: { in: ['PENDING', 'IN_PROGRESS'] },
          },
          include: {
            containerVisit: {
              include: {
                container: true,
              },
            },
          },
        }),
      );

      for await (const m of movements) {
        const urgencyResult = this.urgencyService.calculateUrgency(
          m.createdAt,
          60,
          WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
          now,
        );

        const containerNo = m.containerVisit.container.containerNumber;

        yield {
          id: `yard_movement_${m.id}`,
          type: WORK_QUEUE_TASK_TYPES.YARD_OPERATIONS,
          title: `Đảo chuyển bãi: ${containerNo}`,
          description: `Đảo chuyển container ${containerNo} - Trạng thái: ${workStatusLabel(m.status)}. Lý do: ${m.reason ?? 'N/A'}.`,
          entityType: 'YARD_MOVEMENT',
          entityId: m.id,
          referenceNo: m.id,
          containerNo,
          urgency: urgencyResult.urgency,
          dueAt: urgencyResult.dueAt,
          minutesRemaining: urgencyResult.minutesRemaining,
          metadata: {
            containerVisitId: m.containerVisitId,
            status: m.status,
            fromSlotId: m.fromSlotId,
            toSlotId: m.toSlotId,
          },
          createdAt: m.createdAt,
        };
      }
    }

    // Pending Inspections
    if (permissions.has(PERMISSION_CODES.YARD_INSPECT)) {
      const inspections = scanById((page) =>
        this.prisma.containerInspection.findMany({
          ...page,
          where: {
            containerVisit: {
              icdId,
            },
            status: { in: ['PENDING', 'IN_PROGRESS'] },
          },
          include: {
            containerVisit: {
              include: {
                container: true,
              },
            },
          },
        }),
      );

      for await (const insp of inspections) {
        const urgencyResult = this.urgencyService.calculateUrgency(
          insp.createdAt,
          120,
          WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
          now,
        );

        const containerNo = insp.containerVisit.container.containerNumber;

        yield {
          id: `yard_inspection_${insp.id}`,
          type: WORK_QUEUE_TASK_TYPES.YARD_OPERATIONS,
          title: `Giám định bãi: ${containerNo}`,
          description: `Giám định container ${containerNo} (${insp.inspectionType}) - Trạng thái: ${workStatusLabel(insp.status)}.`,
          entityType: 'CONTAINER_INSPECTION',
          entityId: insp.id,
          referenceNo: insp.id,
          containerNo,
          urgency: urgencyResult.urgency,
          dueAt: urgencyResult.dueAt,
          minutesRemaining: urgencyResult.minutesRemaining,
          metadata: {
            containerVisitId: insp.containerVisitId,
            inspectionType: insp.inspectionType,
            status: insp.status,
          },
          createdAt: insp.createdAt,
        };
      }
    }

    if (permissions.has(PERMISSION_CODES.YARD_BOOKING)) {
      const bookings = scanById((page) =>
        this.prisma.inYardBooking.findMany({
          ...page,
          where: {
            containerVisit: { icdId },
            status: { in: ['PENDING', 'IN_PROGRESS'] },
          },
          include: {
            containerVisit: { include: { container: true } },
          },
        }),
      );

      for await (const booking of bookings) {
        const urgencyResult = this.urgencyService.calculateUrgencyFromDueDate(
          booking.scheduledAt,
          WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
          now,
        );
        const containerNo = booking.containerVisit.container.containerNumber;

        yield {
          id: `yard_booking_${booking.id}`,
          type: WORK_QUEUE_TASK_TYPES.YARD_OPERATIONS,
          title: `${BOOKING_TASK_TITLES[booking.bookingType]}: ${containerNo}`,
          description: `${BOOKING_TASK_TITLES[booking.bookingType]} cho container ${containerNo} - Trạng thái: ${workStatusLabel(booking.status)}.`,
          entityType: 'IN_YARD_BOOKING',
          entityId: booking.id,
          referenceNo: booking.id,
          containerNo,
          urgency: urgencyResult.urgency,
          dueAt: urgencyResult.dueAt,
          minutesRemaining: urgencyResult.minutesRemaining,
          metadata: {
            containerVisitId: booking.containerVisitId,
            bookingType: booking.bookingType,
            status: booking.status,
            scheduledAt: booking.scheduledAt,
          },
          createdAt: booking.createdAt,
        };
      }
    }
  }

  private async *buildBillingTasks(icdId: string, now: Date): AsyncGenerator<WorkQueueItem> {
    const draftOrders = scanById((page) =>
      this.prisma.serviceOrder.findMany({
        ...page,
        where: {
          icdId,
          status: 'DRAFT',
        },
        include: {
          containerVisit: {
            include: {
              container: true,
            },
          },
        },
      }),
    );

    for await (const order of draftOrders) {
      const urgencyResult = this.urgencyService.calculateUrgency(
        order.createdAt,
        180,
        WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
        now,
      );

      const containerNo = order.containerVisit.container.containerNumber;

      yield {
        id: `billing_draft_${order.id}`,
        type: WORK_QUEUE_TASK_TYPES.BILLING,
        title: `Xác nhận đơn dịch vụ ${order.orderNumber}`,
        description: `Đơn dịch vụ ${order.orderNumber} cho container ${containerNo} đang ở trạng thái nháp. Cần hoàn tất tính cước.`,
        entityType: 'SERVICE_ORDER',
        entityId: order.id,
        referenceNo: order.orderNumber,
        containerNo,
        urgency: urgencyResult.urgency,
        dueAt: urgencyResult.dueAt,
        minutesRemaining: urgencyResult.minutesRemaining,
        metadata: {
          containerVisitId: order.containerVisitId,
          totalAmount: order.totalAmount,
          currency: order.currency,
        },
        createdAt: order.createdAt,
      };
    }
  }

  private async *buildTroubleCaseTasks(icdId: string, now: Date): AsyncGenerator<WorkQueueItem> {
    const openCases = scanById((page) =>
      this.prisma.troubleCase.findMany({
        ...page,
        where: { siteId: icdId, status: 'OPEN' },
        include: {
          containerVisit: { include: { container: true } },
        },
      }),
    );

    for await (const tc of openCases) {
      const urgencyResult = this.urgencyService.calculateUrgency(
        tc.openedAt,
        WORK_QUEUE_SLA_DEFAULTS.TROUBLE_CASE_SLA_MINUTES,
        WORK_QUEUE_SLA_DEFAULTS.WORK_QUEUE_DUE_SOON_MINUTES,
        now,
      );

      const containerNo = tc.containerVisit?.container.containerNumber;

      yield {
        id: `trouble_case_${tc.id}`,
        type: WORK_QUEUE_TASK_TYPES.TROUBLE_CASE,
        title: `Xử lý sự cố chốt chặn: ${checkpointCodeLabel(tc.checkpointCode)}`,
        description: `Container ${containerNo ?? 'N/A'} bị chặn tại chốt ${checkpointStageLabel(tc.stage)}. Cần xem xét và xử lý.`,
        entityType: 'TROUBLE_CASE',
        entityId: tc.id,
        containerNo,
        urgency: urgencyResult.urgency,
        dueAt: urgencyResult.dueAt,
        minutesRemaining: urgencyResult.minutesRemaining,
        metadata: {
          containerVisitId: tc.containerVisitId,
          stage: tc.stage,
          checkpointCode: tc.checkpointCode,
          overridable: tc.overridable,
        },
        createdAt: tc.openedAt,
      };
    }
  }

  private async *buildGateOutTasks(icdId: string, now: Date): AsyncGenerator<WorkQueueItem> {
    const activeGatePasses = scanById((page) =>
      this.prisma.gatePass.findMany({
        ...page,
        where: {
          status: 'ACTIVE',
          containerVisit: {
            icdId,
          },
        },
        include: {
          containerVisit: {
            include: {
              container: true,
            },
          },
        },
      }),
    );

    for await (const gp of activeGatePasses) {
      const urgencyResult = this.urgencyService.calculateUrgencyFromDueDate(
        gp.expiresAt,
        WORK_QUEUE_SLA_DEFAULTS.GATE_OUT_DUE_SOON_MINUTES,
        now,
      );

      const containerNo = gp.containerVisit.container.containerNumber;

      yield {
        id: `gate_out_${gp.id}`,
        type: WORK_QUEUE_TASK_TYPES.GATE_OUT,
        title: `Xác nhận ra cổng cho container ${containerNo}`,
        description: `Phiếu ra cổng ${gp.code} còn hiệu lực đến ${formatTaskTime(gp.expiresAt)}. Cần quét mã và xác nhận xe ra cổng.`,
        entityType: 'GATE_PASS',
        entityId: gp.id,
        referenceNo: gp.code,
        containerNo,
        urgency: urgencyResult.urgency,
        dueAt: urgencyResult.dueAt,
        minutesRemaining: urgencyResult.minutesRemaining,
        metadata: {
          containerVisitId: gp.containerVisitId,
          receiverName: gp.receiverName,
          vehiclePlate: gp.vehiclePlate,
          expiresAt: gp.expiresAt,
        },
        createdAt: gp.issuedAt,
      };
    }
  }
}
