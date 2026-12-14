import 'reflect-metadata';

import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { PrismaService } from '../../database/prisma.service';
import { EirType } from '../../generated/prisma/client';
import { QueryEirDto } from './dtos/query-eir.dto';
import { EirService } from './services/eir.service';

const actor = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;
const query = (values: Partial<QueryEirDto>) => Object.assign(new QueryEirDto(), values);

function setup() {
  const eirRecord = {
    count: jest.fn(async () => 4),
    findMany: jest.fn(async () => []),
    groupBy: jest.fn(async () => [
      { eirType: 'GATE_IN', _count: { _all: 3 } },
      { eirType: 'SURVEY', _count: { _all: 1 } },
    ]),
  };
  const service = new EirService({ eirRecord } as unknown as PrismaService);
  return { service, eirRecord };
}

describe('EirService.findAll (table)', () => {
  it('returns type counts computed without the type filter', async () => {
    const { service, eirRecord } = setup();
    const result = await service.findAll(
      query({ eirType: EirType.SURVEY, containerNumber: 'mscu', pageSize: 50 }),
      actor,
    );

    expect(result.meta).toEqual({
      page: 1,
      pageSize: 50,
      total: 4,
      totalPages: 1,
      statusCounts: { ALL: 4, GATE_IN: 3, GATE_OUT: 0, SURVEY: 1 },
    });
    const containerFilter = { containerVisit: { container: { containerNumber: { contains: 'MSCU' } } } };
    expect(eirRecord.count).toHaveBeenCalledWith({
      where: { siteId: 'icd-1', eirType: 'SURVEY', ...containerFilter },
    });
    expect(eirRecord.groupBy).toHaveBeenCalledWith({
      by: ['eirType'],
      where: { siteId: 'icd-1', ...containerFilter },
      _count: { _all: true },
    });
  });

  it('sorts by condition with an id tiebreaker and pages', async () => {
    const { service, eirRecord } = setup();
    await service.findAll(query({ sortBy: 'conditionCode', sortOrder: 'asc', page: 2 }), actor);
    expect(eirRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ conditionCode: 'asc' }, { id: 'asc' }], skip: 20, take: 20 }),
    );
  });

  it('defaults to newest first', async () => {
    const { service, eirRecord } = setup();
    await service.findAll(query({}), actor);
    expect(eirRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: 0, take: 20 }),
    );
  });
});
