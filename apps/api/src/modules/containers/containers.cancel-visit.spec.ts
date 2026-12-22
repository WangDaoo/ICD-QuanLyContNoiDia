import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  AppointmentDirection,
  AppointmentStatus,
  ContainerVisitStatus,
  MovementOrderStatus,
  TruckVisitStatus,
} from '../../generated/prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import { CONTAINER_ERROR_CODES } from './constants/container-error-codes.constants';
import { ContainersService } from './containers.service';

const VISIT_ID = 'visit-1';
const ICD_ID = 'icd-1';
const ACTOR_ID = 'user-1';
const ACTIVE_ORDER_STATUSES = [MovementOrderStatus.DRAFT, MovementOrderStatus.AUTHORIZED];
const TRUCK_VISIT_ID = 'tv-1';
const ACTIVE_TRUCK_VISIT_STATUSES = [
  TruckVisitStatus.SCHEDULED,
  TruckVisitStatus.ARRIVED,
  TruckVisitStatus.IN_PROGRESS,
];

/** Chuyến xe chứa visit: trạng thái lúc lấy khóa + trạng thái các container còn lại của chuyến. */
interface TruckVisitFixture {
  status: TruckVisitStatus;
  otherContainerStates: ContainerVisitStatus[];
  /** Trạng thái lúc truy vấn liên kết (trước khi khóa); mặc định bằng `status`. */
  linkStatus?: TruckVisitStatus;
}

function sqlText(query: unknown): string {
  const sql = query as { sql?: string; strings?: string[] } | undefined;
  return sql?.sql ?? sql?.strings?.join('?') ?? '';
}

function setup(
  visitState: ContainerVisitStatus,
  activeOrders: { id: string; status: MovementOrderStatus }[] = [],
  truckVisit?: TruckVisitFixture,
) {
  const visit = { id: VISIT_ID, icdId: ICD_ID, state: visitState };
  const members = truckVisit
    ? [
        { containerVisitId: VISIT_ID, containerVisit: { state: ContainerVisitStatus.CANCELLED } },
        ...truckVisit.otherContainerStates.map((state, index) => ({
          containerVisitId: `other-${index + 1}`,
          containerVisit: { state },
        })),
      ]
    : [];
  const tx = {
    $queryRaw: jest.fn(async (query: unknown) =>
      sqlText(query).includes('truck_visit')
        ? [{ id: TRUCK_VISIT_ID, status: truckVisit?.status }]
        : [{ id: VISIT_ID }],
    ),
    containerVisit: {
      findFirst: jest.fn(async () => visit),
      update: jest.fn(async () => ({ ...visit, state: ContainerVisitStatus.CANCELLED })),
    },
    containerEvent: { create: jest.fn(async () => ({})) },
    movementOrder: {
      findMany: jest.fn(async () => activeOrders),
      updateMany: jest.fn(async () => ({ count: activeOrders.length })),
    },
    truckVisitContainer: {
      findMany: jest.fn(
        async (args: {
          where: {
            containerVisitId?: string;
            truckVisitId?: string;
            truckVisit?: { status?: { in?: TruckVisitStatus[] } };
          };
        }) => {
          if (!truckVisit) return [];
          if (args.where.containerVisitId) {
            // Giống DB thật: chỉ trả liên kết khi trạng thái chuyến xe khớp bộ lọc.
            const allowed = args.where.truckVisit?.status?.in;
            const linkStatus = truckVisit.linkStatus ?? truckVisit.status;
            return !allowed || allowed.includes(linkStatus) ? [{ truckVisitId: TRUCK_VISIT_ID }] : [];
          }
          return members;
        },
      ),
    },
    truckVisit: { update: jest.fn(async () => ({})) },
    truckAppointment: { updateMany: jest.fn(async () => ({ count: 1 })) },
  };
  const prisma = {
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const service = new ContainersService(prisma as unknown as PrismaService);
  return { service, tx };
}

describe('ContainersService.cancelVisit — hủy kèm Movement Order còn hiệu lực', () => {
  it('hủy visit AUTHORIZED thì hủy luôn Movement Order AUTHORIZED của nó', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [
      { id: 'mo-1', status: MovementOrderStatus.AUTHORIZED },
    ]);

    const result = await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy lô hàng' });

    expect(tx.movementOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: VISIT_ID, status: { in: ACTIVE_ORDER_STATUSES } },
      }),
    );
    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['mo-1'] }, status: { in: ACTIVE_ORDER_STATUSES } },
      data: { status: MovementOrderStatus.CANCELLED },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        visitId: VISIT_ID,
        eventType: 'MOVEMENT_ORDER_CANCELLED',
        actorId: ACTOR_ID,
        metadata: { referenceType: 'movement_order', referenceId: 'mo-1' },
        note: 'Hủy theo Container Visit: Khách hủy lô hàng',
      }),
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        visitId: VISIT_ID,
        eventType: 'VISIT_CANCELLED',
        fromState: ContainerVisitStatus.AUTHORIZED,
        toState: ContainerVisitStatus.CANCELLED,
        metadata: { cancelledMovementOrderIds: ['mo-1'] },
        note: 'Khách hủy lô hàng',
      }),
    });
    expect(result).toEqual(expect.objectContaining({ state: ContainerVisitStatus.CANCELLED }));
  });

  it('hủy visit PENDING thì hủy luôn Movement Order DRAFT của nó', async () => {
    const { service, tx } = setup(ContainerVisitStatus.PENDING, [
      { id: 'mo-2', status: MovementOrderStatus.DRAFT },
    ]);

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Nhập sai' });

    expect(tx.movementOrder.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['mo-2'] }, status: { in: ACTIVE_ORDER_STATUSES } },
      data: { status: MovementOrderStatus.CANCELLED },
    });
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'MOVEMENT_ORDER_CANCELLED',
        metadata: { referenceType: 'movement_order', referenceId: 'mo-2' },
      }),
    });
  });

  it('không có lệnh còn hiệu lực thì chỉ hủy visit', async () => {
    const { service, tx } = setup(ContainerVisitStatus.PENDING);

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Nhập sai' });

    expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
    expect(tx.containerEvent.create).toHaveBeenCalledTimes(1);
    expect(tx.containerEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ eventType: 'VISIT_CANCELLED' }),
    });
    expect(tx.containerVisit.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: VISIT_ID }, data: { state: 'CANCELLED' } }),
    );
  });

  it('báo xung đột và không hủy visit nếu lệnh vừa đổi trạng thái giữa chừng', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [
      { id: 'mo-1', status: MovementOrderStatus.AUTHORIZED },
    ]);
    tx.movementOrder.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy lô hàng' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.containerVisit.update).not.toHaveBeenCalled();
    expect(tx.containerEvent.create).not.toHaveBeenCalled();
  });

  it('visit đã Gate-in thì không hủy được và không đụng tới lệnh', async () => {
    const { service, tx } = setup(ContainerVisitStatus.IN_YARD);

    await expect(
      service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Thử hủy' }),
    ).rejects.toMatchObject({ response: { code: CONTAINER_ERROR_CODES.CANCEL_NOT_ALLOWED } });
    await expect(
      service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Thử hủy' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.movementOrder.findMany).not.toHaveBeenCalled();
    expect(tx.movementOrder.updateMany).not.toHaveBeenCalled();
  });
});

describe('ContainersService.cancelVisit — chuyến xe (Truck Visit) chứa container', () => {
  it('chỉ xét chuyến xe chưa kết thúc chứa visit', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED);

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy' });

    expect(tx.truckVisitContainer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { containerVisitId: VISIT_ID, truckVisit: { status: { in: ACTIVE_TRUCK_VISIT_STATUSES } } },
      }),
    );
    expect(tx.truckVisit.update).not.toHaveBeenCalled();
  });

  it('hoàn tất chuyến xe IN_PROGRESS khi các container còn lại đã Gate-in', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [], {
      status: TruckVisitStatus.IN_PROGRESS,
      otherContainerStates: [ContainerVisitStatus.IN_YARD],
    });

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Container hỏng, không nhận' });

    const lockQueries = tx.$queryRaw.mock.calls.map(([query]) => sqlText(query));
    expect(lockQueries[0]).toContain('container_visit');
    expect(lockQueries[1]).toContain('truck_visit');
    expect(lockQueries[1]).toContain('FOR UPDATE');
    expect(tx.truckVisitContainer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { truckVisitId: TRUCK_VISIT_ID } }),
    );
    expect(tx.truckVisit.update).toHaveBeenCalledWith({
      where: { id: TRUCK_VISIT_ID },
      data: { status: TruckVisitStatus.COMPLETED, completedAt: expect.any(Date) },
    });
    expect(tx.truckAppointment.updateMany).toHaveBeenCalledWith({
      where: {
        truckVisitId: TRUCK_VISIT_ID,
        direction: AppointmentDirection.IN,
        status: AppointmentStatus.CHECKED_IN,
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
    // Visit phải hủy xong trước khi xét chuyến xe.
    const [visitUpdateOrder] = tx.containerVisit.update.mock.invocationCallOrder;
    const [truckVisitUpdateOrder] = tx.truckVisit.update.mock.invocationCallOrder;
    expect(visitUpdateOrder).toBeLessThan(truckVisitUpdateOrder ?? 0);
  });

  it('hủy chuyến xe khi mọi container trong chuyến đều đã bị hủy', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [], {
      status: TruckVisitStatus.ARRIVED,
      otherContainerStates: [ContainerVisitStatus.CANCELLED],
    });

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy' });

    expect(tx.truckVisit.update).toHaveBeenCalledWith({
      where: { id: TRUCK_VISIT_ID },
      data: { status: TruckVisitStatus.CANCELLED },
    });
    expect(tx.truckAppointment.updateMany).not.toHaveBeenCalled();
    for (const visitId of [VISIT_ID, 'other-1']) {
      expect(tx.containerEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          visitId,
          eventType: 'TRUCK_VISIT_CANCELLED',
          actorId: ACTOR_ID,
          metadata: { referenceType: 'truck_visit', referenceId: TRUCK_VISIT_ID },
        }),
      });
    }
  });

  it('giữ nguyên chuyến xe khi còn container chờ Gate-in', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [], {
      status: TruckVisitStatus.ARRIVED,
      otherContainerStates: [ContainerVisitStatus.AUTHORIZED],
    });

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy' });

    expect(tx.truckVisit.update).not.toHaveBeenCalled();
    expect(tx.truckAppointment.updateMany).not.toHaveBeenCalled();
  });

  it('không khóa chuyến xe đã kết thúc từ trước', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [], {
      status: TruckVisitStatus.COMPLETED,
      otherContainerStates: [ContainerVisitStatus.IN_YARD],
    });

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy' });

    const lockQueries = tx.$queryRaw.mock.calls.map(([query]) => sqlText(query));
    expect(lockQueries.some((sql) => sql.includes('truck_visit'))).toBe(false);
    expect(tx.truckVisit.update).not.toHaveBeenCalled();
  });

  it('bỏ qua chuyến xe đã kết thúc trước khi lấy được khóa', async () => {
    const { service, tx } = setup(ContainerVisitStatus.AUTHORIZED, [], {
      linkStatus: TruckVisitStatus.ARRIVED,
      status: TruckVisitStatus.CANCELLED,
      otherContainerStates: [],
    });

    await service.cancelVisit(ICD_ID, VISIT_ID, ACTOR_ID, { reason: 'Khách hủy' });

    const lockQueries = tx.$queryRaw.mock.calls.map(([query]) => sqlText(query));
    expect(lockQueries.some((sql) => sql.includes('truck_visit'))).toBe(true);
    expect(tx.truckVisitContainer.findMany).toHaveBeenCalledTimes(1);
    expect(tx.truckVisit.update).not.toHaveBeenCalled();
  });
});
