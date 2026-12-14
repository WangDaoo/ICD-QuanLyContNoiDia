import 'reflect-metadata';

import { DepotOrderStatus } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';
import { DepotOrderService } from './depot-order.service';

const mockActor = { id: 'user-1', icdId: 'site-1' } as unknown as AuthenticatedUser;

function setup() {
  const depotOrder = {
    findFirst: jest.fn(),
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(2),
    create: jest.fn(),
    update: jest.fn(),
    groupBy: jest.fn().mockResolvedValue([
      { status: 'DRAFT', _count: { _all: 2 } },
    ]),
  };
  const shippingLine = { findFirst: jest.fn() };
  const service = Reflect.construct(DepotOrderService, [
    { depotOrder, shippingLine, $transaction: jest.fn(), $queryRaw: jest.fn() },
  ]) as DepotOrderService;
  return { service, depotOrder };
}

const query = (values: Partial<QueryDepotOrdersDto>) =>
  Object.assign(new QueryDepotOrdersDto(), values);

describe('DepotOrderService.findMany', () => {
  it('meta có statusCounts đủ 4 trạng thái + ALL; trạng thái không có bản ghi = 0', async () => {
    const { service } = setup();
    const result = await service.findMany(query({}), mockActor);
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 2,
      totalPages: 1,
      statusCounts: {
        ALL: 2,
        DRAFT: 2,
        ACTIVE: 0,
        COMPLETED: 0,
        CANCELLED: 0,
      },
    });
  });

  it('count nhận where có status; groupBy nhận where không có status', async () => {
    const { service, depotOrder } = setup();
    await service.findMany(query({ status: DepotOrderStatus.ACTIVE }), mockActor);
    expect(depotOrder.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ siteId: 'site-1', status: 'ACTIVE' }),
    });
    expect(depotOrder.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { siteId: 'site-1' },
      _count: { _all: true },
    });
  });

  it('findMany nhận orderBy mảng + skip/take đúng', async () => {
    const { service, depotOrder } = setup();
    await service.findMany(query({ sortBy: 'dueDate', sortOrder: 'asc' }), mockActor);
    expect(depotOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
      }),
    );
  });
});
