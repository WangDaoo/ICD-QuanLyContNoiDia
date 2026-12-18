import 'reflect-metadata';

import { MovementOrderStatus } from '../../generated/prisma/client';
import { MOVEMENT_ORDER_LIST_INCLUDE } from './constants/movement-order-includes.constants';
import { QueryMovementOrdersDto } from './dto/query-movement-orders.dto';
import { MovementOrderStatePolicy } from './policies/movement-order-state.policy';
import { MovementOrdersService } from './movement-orders.service';

function setup(orders: unknown[] = [], events: unknown[] = []) {
  const movementOrder = {
    count: jest.fn(async () => 2),
    findMany: jest.fn(async () => orders),
    findFirst: jest.fn(async () => orders[0] ?? null),
    groupBy: jest.fn(async () => [{ status: 'DRAFT', _count: { _all: 2 } }]),
  };
  const containerEvent = { findMany: jest.fn(async () => events) };
  const service = Reflect.construct(MovementOrdersService, [
    { movementOrder, containerEvent },
    new MovementOrderStatePolicy(),
    {},
    {},
  ]) as MovementOrdersService;
  return { service, movementOrder, containerEvent };
}

const query = (values: Partial<QueryMovementOrdersDto>) =>
  Object.assign(new QueryMovementOrdersDto(), values);

describe('MovementOrdersService.findAll', () => {
  it('meta có statusCounts đủ 4 trạng thái + ALL; trạng thái không có bản ghi = 0', async () => {
    const { service } = setup();
    const result = await service.findAll('icd-1', query({}));
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 2,
      totalPages: 1,
      statusCounts: {
        ALL: 2,
        DRAFT: 2,
        AUTHORIZED: 0,
        EXPIRED: 0,
        CANCELLED: 0,
      },
    });
  });

  it('count nhận where có status; groupBy nhận where không có status', async () => {
    const { service, movementOrder } = setup();
    await service.findAll('icd-1', query({ status: MovementOrderStatus.DRAFT }));
    expect(movementOrder.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: 'DRAFT',
        containerVisit: { icdId: 'icd-1' },
      }),
    });
    expect(movementOrder.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { containerVisit: { icdId: 'icd-1' } },
      _count: { _all: true },
    });
  });

  it('findMany nhận orderBy mảng, skip, take, include đúng', async () => {
    const { service, movementOrder } = setup();
    await service.findAll('icd-1', query({ sortBy: 'authorizedAt', sortOrder: 'asc' }));
    expect(movementOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ authorizedAt: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
        include: MOVEMENT_ORDER_LIST_INCLUDE,
      }),
    );
  });
});

const order = (id: string, containerVisitId: string, status: MovementOrderStatus) => ({
  id,
  containerVisitId,
  status,
});
const cancelEvent = (referenceId: string, note: string) => ({
  metadata: { referenceType: 'movement_order', referenceId },
  note,
});

describe('MovementOrdersService lý do huỷ', () => {
  it('mỗi lệnh đã huỷ mang lý do ghi trong sự kiện huỷ của chính nó', async () => {
    const { service, containerEvent } = setup(
      [
        order('mo-1', 'cv-1', MovementOrderStatus.CANCELLED),
        order('mo-2', 'cv-1', MovementOrderStatus.DRAFT),
        order('mo-3', 'cv-2', MovementOrderStatus.CANCELLED),
      ],
      [cancelEvent('mo-3', 'Hãng tàu đổi lịch'), cancelEvent('mo-1', 'Sai số container')],
    );
    const result = await service.findAll('icd-1', query({}));
    expect(result.data.map((o) => [o.id, o.cancelReason])).toEqual([
      ['mo-1', 'Sai số container'],
      ['mo-2', null],
      ['mo-3', 'Hãng tàu đổi lịch'],
    ]);
    expect(containerEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { visitId: { in: ['cv-1', 'cv-2'] }, eventType: 'MOVEMENT_ORDER_CANCELLED' },
      }),
    );
  });

  it('lệnh huỷ không nhập lý do thì không hiện ghi chú mặc định', async () => {
    const { service } = setup(
      [order('mo-1', 'cv-1', MovementOrderStatus.CANCELLED)],
      [cancelEvent('mo-1', 'Hủy Movement Order')],
    );
    const result = await service.findAll('icd-1', query({}));
    expect(result.data[0]?.cancelReason).toBeNull();
  });

  it('trang không có lệnh huỷ thì không đọc nhật ký sự kiện', async () => {
    const { service, containerEvent } = setup([order('mo-1', 'cv-1', MovementOrderStatus.DRAFT)]);
    const result = await service.findAll('icd-1', query({}));
    expect(result.data[0]?.cancelReason).toBeNull();
    expect(containerEvent.findMany).not.toHaveBeenCalled();
  });

  it('chi tiết lệnh đã huỷ trả lý do huỷ', async () => {
    const { service } = setup(
      [order('mo-1', 'cv-1', MovementOrderStatus.CANCELLED)],
      [cancelEvent('mo-1', 'Sai số container')],
    );
    const detail = await service.findById('icd-1', 'mo-1');
    expect(detail.cancelReason).toBe('Sai số container');
  });
});
