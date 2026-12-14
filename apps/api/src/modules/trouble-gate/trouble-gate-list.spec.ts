import 'reflect-metadata';

import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { PrismaService } from '../../database/prisma.service';
import type { TroubleCaseService } from '../workflow/services/trouble-case.service';
import { QueryTroubleGateDto } from './dtos/query-trouble-gate.dto';
import { TroubleGateService } from './services/trouble-gate.service';
import { TroubleGateController } from './trouble-gate.controller';

const actor = { id: 'manager-1', icdId: 'icd-1' } as AuthenticatedUser;
const query = (values: Partial<QueryTroubleGateDto>) => Object.assign(new QueryTroubleGateDto(), values);
const base = { icdId: 'icd-1', troubleGateAt: { not: null } };
const plateFilter = { truckVisitLinks: { some: { truckVisit: { vehiclePlate: { contains: '51C' } } } } };

function setup(counts: number[] = [0, 0, 0, 0]) {
  const count = jest.fn();
  for (const value of counts) count.mockResolvedValueOnce(value);
  const containerVisit = { count, findMany: jest.fn(async () => [{ id: 'visit-1' }]) };
  const troubleCases = {
    findOpenByVisitIds: jest.fn(async () => new Map([['visit-1', [{ id: 'case-1' }]]])),
  };
  const service = new TroubleGateService(
    { containerVisit } as unknown as PrismaService,
    troubleCases as unknown as TroubleCaseService,
  );
  return { service, containerVisit };
}

describe('TroubleGateService.findAll (table)', () => {
  it('counts every tab with the column filters but without the tab filter', async () => {
    const { service, containerVisit } = setup([4, 3, 4, 1]);
    const result = await service.findAll(actor, query({ status: 'READY', plate: ' 51C ' }));

    expect(containerVisit.count).toHaveBeenCalledTimes(4);
    expect(containerVisit.count).toHaveBeenCalledWith({
      where: { ...base, AND: [plateFilter, { troubleCases: { none: { status: 'OPEN' } } }] },
    });
    expect(containerVisit.count).toHaveBeenCalledWith({
      where: { ...base, AND: [plateFilter, { troubleCases: { some: { status: 'OPEN' } } }] },
    });
    expect(containerVisit.count).toHaveBeenCalledWith({
      where: { ...base, AND: [plateFilter, { priorityFlag: true }] },
    });
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 4,
      totalPages: 1,
      statusCounts: { ALL: 7, STUCK: 3, READY: 4, PRIORITY: 1 },
    });
    expect(result.data).toEqual([{ id: 'visit-1', openCases: [{ id: 'case-1' }] }]);
  });

  it('pages and sorts with an id tiebreaker', async () => {
    const { service, containerVisit } = setup();
    await service.findAll(actor, query({ page: 2, pageSize: 50, sortBy: 'priorityFlag', sortOrder: 'asc' }));
    expect(containerVisit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: base,
        orderBy: [{ priorityFlag: 'asc' }, { id: 'asc' }],
        skip: 50,
        take: 50,
      }),
    );
  });

  it('defaults to 20 rows, newest arrival first', async () => {
    const { service, containerVisit } = setup();
    await service.findAll(actor);
    expect(containerVisit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ troubleGateAt: 'desc' }, { id: 'desc' }], skip: 0, take: 20 }),
    );
  });
});

describe('TroubleGateController.findAll', () => {
  it('declares the query as a DTO class so the ValidationPipe checks it', () => {
    const types = Reflect.getMetadata('design:paramtypes', TroubleGateController.prototype, 'findAll') as unknown[];
    expect(types[0]).toBe(QueryTroubleGateDto);
  });
});
