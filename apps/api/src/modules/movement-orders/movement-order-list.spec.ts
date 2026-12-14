import 'reflect-metadata';

import { MovementOrderStatus } from '../../generated/prisma/client';
import { MOVEMENT_ORDER_LIST_INCLUDE } from './constants/movement-order-includes.constants';
import { QueryMovementOrdersDto } from './dto/query-movement-orders.dto';
import { MovementOrderStatePolicy } from './policies/movement-order-state.policy';
import { MovementOrdersService } from './movement-orders.service';

function setup() {
  const movementOrder = {
    count: jest.fn(async () => 2),
    findMany: jest.fn(async () => []),
    groupBy: jest.fn(async () => [{ status: 'DRAFT', _count: { _all: 2 } }]),
  };
  const service = Reflect.construct(MovementOrdersService, [
    { movementOrder },
    new MovementOrderStatePolicy(),
    {},
    {},
  ]) as MovementOrdersService;
  return { service, movementOrder };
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
