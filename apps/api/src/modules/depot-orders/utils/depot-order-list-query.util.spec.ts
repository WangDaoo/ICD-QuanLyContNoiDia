import 'reflect-metadata';

import { DepotOrderStatus, WorkInstructionType } from '../../../generated/prisma/client';
import { QueryDepotOrdersDto } from '../dtos/query-depot-orders.dto';
import {
  buildDepotOrderListOrderBy,
  buildDepotOrderListWhere,
} from './depot-order-list-query.util';

const query = (values: Partial<QueryDepotOrdersDto>) =>
  Object.assign(new QueryDepotOrdersDto(), values);

describe('buildDepotOrderListWhere', () => {
  it('phạm vi theo siteId khi không có bộ lọc', () => {
    expect(buildDepotOrderListWhere('site-1', query({}))).toEqual({ siteId: 'site-1' });
  });

  it('thêm status khi includeStatus không phải false', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ status: DepotOrderStatus.ACTIVE })),
    ).toEqual({ siteId: 'site-1', status: 'ACTIVE' });
  });

  it('không có status trong where khi includeStatus: false', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ status: DepotOrderStatus.ACTIVE }), {
        includeStatus: false,
      }),
    ).toEqual({ siteId: 'site-1' });
  });

  it('lọc shippingLineId đúng', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ shippingLineId: 'sl-1' })),
    ).toEqual({ siteId: 'site-1', shippingLineId: 'sl-1' });
  });

  it('lọc orderType đúng', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ orderType: WorkInstructionType.REPAIR })),
    ).toEqual({ siteId: 'site-1', orderType: 'REPAIR' });
  });

  it('lọc referenceNumber với contains', () => {
    expect(
      buildDepotOrderListWhere('site-1', query({ referenceNumber: 'DEMO' })),
    ).toEqual({ siteId: 'site-1', referenceNumber: { contains: 'DEMO' } });
  });

  it('kết hợp nhiều bộ lọc cùng lúc', () => {
    const result = buildDepotOrderListWhere(
      'site-1',
      query({ status: DepotOrderStatus.DRAFT, orderType: WorkInstructionType.WASH }),
    );
    expect(result).toEqual({ siteId: 'site-1', status: 'DRAFT', orderType: 'WASH' });
  });
});

describe('buildDepotOrderListOrderBy', () => {
  it('mặc định createdAt desc + id tiebreaker', () => {
    expect(buildDepotOrderListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('dueDate asc + id asc', () => {
    expect(
      buildDepotOrderListOrderBy(query({ sortBy: 'dueDate', sortOrder: 'asc' })),
    ).toEqual([{ dueDate: 'asc' }, { id: 'asc' }]);
  });

  it('referenceNumber desc + id desc', () => {
    expect(buildDepotOrderListOrderBy(query({ sortBy: 'referenceNumber' }))).toEqual([
      { referenceNumber: 'desc' },
      { id: 'desc' },
    ]);
  });
});
