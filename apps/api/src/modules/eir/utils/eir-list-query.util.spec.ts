import 'reflect-metadata';

import { ContainerConditionCode, EirType } from '../../../generated/prisma/client';
import { QueryEirDto } from '../dtos/query-eir.dto';
import { buildEirListOrderBy, buildEirListWhere } from './eir-list-query.util';

const query = (values: Partial<QueryEirDto>) => Object.assign(new QueryEirDto(), values);

describe('buildEirListWhere', () => {
  it('maps every filter, upper-cases the container and keeps the site condition', () => {
    expect(
      buildEirListWhere(
        'icd-1',
        query({
          eirType: EirType.SURVEY,
          conditionCode: ContainerConditionCode.MAJOR_DAMAGE,
          containerNumber: ' mscu12 ',
          fromDate: '2026-11-30T17:00:00.000Z',
          toDate: '2026-12-01T16:59:59.999Z',
        }),
      ),
    ).toEqual({
      siteId: 'icd-1',
      eirType: 'SURVEY',
      conditionCode: 'MAJOR_DAMAGE',
      createdAt: { gte: new Date('2026-11-30T17:00:00.000Z'), lte: new Date('2026-12-01T16:59:59.999Z') },
      containerVisit: { container: { containerNumber: { contains: 'MSCU12' } } },
    });
  });

  it('drops the type for status counts and ignores dates that do not parse', () => {
    expect(
      buildEirListWhere('icd-1', query({ eirType: EirType.GATE_IN, fromDate: 'không phải ngày' }), {
        includeType: false,
      }),
    ).toEqual({ siteId: 'icd-1' });
  });

  it('keeps the visit filter used by mobile', () => {
    expect(buildEirListWhere('icd-1', query({ containerVisitId: 'visit-1' }))).toEqual({
      siteId: 'icd-1',
      containerVisitId: 'visit-1',
    });
  });
});

describe('buildEirListOrderBy', () => {
  it('defaults to newest first with an id tiebreaker', () => {
    expect(buildEirListOrderBy(query({}))).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });

  it('sorts by condition when asked', () => {
    expect(buildEirListOrderBy(query({ sortBy: 'conditionCode', sortOrder: 'asc' }))).toEqual([
      { conditionCode: 'asc' },
      { id: 'asc' },
    ]);
  });
});
