import 'reflect-metadata';

import { ReleaseOrderStatus } from '../../../generated/prisma/client';
import { QueryReleaseOrdersDto } from '../dtos/query-release-orders.dto';
import {
  buildReleaseOrderListOrderBy,
  buildReleaseOrderListWhere,
} from './release-order-list-query.util';

const query = (values: Partial<QueryReleaseOrdersDto>) =>
  Object.assign(new QueryReleaseOrdersDto(), values);

describe('buildReleaseOrderListWhere', () => {
  it('scopes only by site when no filter is given', () => {
    expect(buildReleaseOrderListWhere('site-1', undefined, query({}))).toEqual({ siteId: 'site-1' });
  });

  it('includes status when includeStatus is not false', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ status: ReleaseOrderStatus.PENDING })),
    ).toEqual({ siteId: 'site-1', status: 'PENDING' });
  });

  it('drops status when includeStatus is false', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ status: ReleaseOrderStatus.PENDING }), {
        includeStatus: false,
      }),
    ).toEqual({ siteId: 'site-1' });
  });

  it('includes consigneeId when passed as argument', () => {
    expect(buildReleaseOrderListWhere('site-1', 'cons-001', query({}))).toEqual({
      siteId: 'site-1',
      consigneeId: 'cons-001',
    });
  });

  it('trims referenceNumber and skips blank', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ referenceNumber: ' REF-01 ' })),
    ).toEqual({ siteId: 'site-1', referenceNumber: { contains: 'REF-01' } });

    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ referenceNumber: '   ' })),
    ).toEqual({ siteId: 'site-1' });
  });

  it('containerNumber creates items.some with both branches', () => {
    const where = buildReleaseOrderListWhere('site-1', undefined, query({ containerNumber: ' MSCU12 ' }));
    expect(where).toEqual({
      siteId: 'site-1',
      AND: [
        {
          items: {
            some: {
              OR: [
                { containerNumber: { contains: 'MSCU12' } },
                {
                  containerVisit: {
                    container: { containerNumber: { contains: 'MSCU12' } },
                  },
                },
              ],
            },
          },
        },
      ],
    });
  });

  it('blank containerNumber after trim is skipped', () => {
    expect(
      buildReleaseOrderListWhere('site-1', undefined, query({ containerNumber: '   ' })),
    ).toEqual({ siteId: 'site-1' });
  });
});

describe('buildReleaseOrderListOrderBy', () => {
  it('defaults to createdAt desc with id tiebreaker', () => {
    expect(buildReleaseOrderListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('uses whitelisted column and direction', () => {
    expect(
      buildReleaseOrderListOrderBy(query({ sortBy: 'referenceNumber', sortOrder: 'asc' })),
    ).toEqual([{ referenceNumber: 'asc' }, { id: 'asc' }]);
  });

  it('uses validUntil with default desc direction', () => {
    expect(buildReleaseOrderListOrderBy(query({ sortBy: 'validUntil' }))).toEqual([
      { validUntil: 'desc' },
      { id: 'desc' },
    ]);
  });
});
