// apps/api/src/modules/truck-visits/utils/truck-visit-list-query.util.spec.ts
import 'reflect-metadata';

import { TruckVisitStatus, TruckVisitType } from '../../../generated/prisma/client';
import { QueryTruckVisitsDto } from '../dto/query-truck-visits.dto';
import { buildTruckVisitListOrderBy, buildTruckVisitListWhere } from './truck-visit-list-query.util';

const query = (values: Partial<QueryTruckVisitsDto>) => Object.assign(new QueryTruckVisitsDto(), values);

describe('buildTruckVisitListWhere', () => {
  it('only scopes by site when no filter is given', () => {
    expect(buildTruckVisitListWhere('icd-1', query({}))).toEqual({ icdId: 'icd-1' });
  });

  it('trims column filters and skips blank ones', () => {
    expect(
      buildTruckVisitListWhere(
        'icd-1',
        query({
          status: TruckVisitStatus.ARRIVED,
          visitType: TruckVisitType.GATE_IN,
          visitCode: ' TV-01 ',
          gateLane: '   ',
          containerNumber: ' MSCU12 ',
        }),
      ),
    ).toEqual({
      icdId: 'icd-1',
      status: 'ARRIVED',
      visitType: 'GATE_IN',
      visitCode: { contains: 'TV-01' },
      AND: [
        { containers: { some: { containerVisit: { container: { containerNumber: { contains: 'MSCU12' } } } } } },
      ],
    });
  });

  it('keeps the legacy search and the plate filter as separate AND entries', () => {
    const where = buildTruckVisitListWhere('icd-1', query({ search: ' An ', plate: '51C' }));
    expect(where.AND).toEqual([
      {
        OR: [
          { visitCode: { contains: 'An' } },
          { vehiclePlate: { contains: 'An' } },
          { trailerPlate: { contains: 'An' } },
          { driverName: { contains: 'An' } },
          { driverPhone: { contains: 'An' } },
        ],
      },
      { OR: [{ vehiclePlate: { contains: '51C' } }, { trailerPlate: { contains: '51C' } }] },
    ]);
    expect(where).not.toHaveProperty('OR');
  });

  it('drops the status condition when asked (status counts)', () => {
    expect(
      buildTruckVisitListWhere('icd-1', query({ status: TruckVisitStatus.CANCELLED, driver: '0909' }), {
        includeStatus: false,
      }),
    ).toEqual({
      icdId: 'icd-1',
      AND: [{ OR: [{ driverName: { contains: '0909' } }, { driverPhone: { contains: '0909' } }] }],
    });
  });
});

describe('buildTruckVisitListOrderBy', () => {
  it('defaults to newest first with an id tiebreaker', () => {
    expect(buildTruckVisitListOrderBy(query({}))).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });

  it('uses the whitelisted column and direction', () => {
    expect(buildTruckVisitListOrderBy(query({ sortBy: 'visitCode', sortOrder: 'asc' }))).toEqual([
      { visitCode: 'asc' },
      { id: 'asc' },
    ]);
  });
});
