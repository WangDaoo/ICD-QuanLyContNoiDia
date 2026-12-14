import 'reflect-metadata';

import { QueryTroubleGateDto } from '../dtos/query-trouble-gate.dto';
import { buildTroubleGateListOrderBy, buildTroubleGateListWhere } from './trouble-gate-list-query.util';

const query = (values: Partial<QueryTroubleGateDto>) => Object.assign(new QueryTroubleGateDto(), values);
const base = { icdId: 'icd-1', troubleGateAt: { not: null } };

describe('buildTroubleGateListWhere', () => {
  it('always scopes to the site and to visits that entered Trouble Gate', () => {
    expect(buildTroubleGateListWhere('icd-1', query({}))).toEqual(base);
  });

  it('maps column filters and the tab, in that order', () => {
    expect(
      buildTroubleGateListWhere(
        'icd-1',
        query({ containerNumber: ' mscu ', plate: ' 51C ', checkpointCode: 'OPERATIONAL_HOLD', status: 'STUCK' }),
      ),
    ).toEqual({
      ...base,
      AND: [
        { container: { containerNumber: { contains: 'MSCU' } } },
        { truckVisitLinks: { some: { truckVisit: { vehiclePlate: { contains: '51C' } } } } },
        { troubleCases: { some: { status: 'OPEN', checkpointCode: 'OPERATIONAL_HOLD' } } },
        { troubleCases: { some: { status: 'OPEN' } } },
      ],
    });
  });

  it('maps READY and PRIORITY tabs', () => {
    expect(buildTroubleGateListWhere('icd-1', query({ status: 'READY' }))).toEqual({
      ...base,
      AND: [{ troubleCases: { none: { status: 'OPEN' } } }],
    });
    expect(buildTroubleGateListWhere('icd-1', query({ status: 'PRIORITY' }))).toEqual({
      ...base,
      AND: [{ priorityFlag: true }],
    });
  });

  it('lets the caller override the tab for status counts', () => {
    expect(buildTroubleGateListWhere('icd-1', query({ status: 'READY' }), null)).toEqual(base);
    expect(buildTroubleGateListWhere('icd-1', query({ status: 'READY' }), 'PRIORITY')).toEqual({
      ...base,
      AND: [{ priorityFlag: true }],
    });
  });
});

describe('buildTroubleGateListOrderBy', () => {
  it('defaults to the latest arrival in Trouble Gate', () => {
    expect(buildTroubleGateListOrderBy(query({}))).toEqual([{ troubleGateAt: 'desc' }, { id: 'desc' }]);
  });

  it('sorts by priority when asked', () => {
    expect(buildTroubleGateListOrderBy(query({ sortBy: 'priorityFlag', sortOrder: 'asc' }))).toEqual([
      { priorityFlag: 'asc' },
      { id: 'asc' },
    ]);
  });
});
