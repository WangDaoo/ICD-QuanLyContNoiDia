// apps/api/src/modules/truck-visits/truck-visit-list.spec.ts
import 'reflect-metadata';

import { TruckVisitStatus } from '../../generated/prisma/client';
import { QueryTruckVisitsDto } from './dto/query-truck-visits.dto';
import { TruckVisitStatePolicy } from './policies/truck-visit-state.policy';
import { TruckVisitService } from './truck-visit.service';

function setup() {
  const truckVisit = {
    count: jest.fn(async () => 3),
    findMany: jest.fn(async () => []),
    groupBy: jest.fn(async () => [
      { status: 'SCHEDULED', _count: { _all: 2 } },
      { status: 'ARRIVED', _count: { _all: 3 } },
    ]),
  };
  const service = Reflect.construct(TruckVisitService, [
    { truckVisit },
    new TruckVisitStatePolicy(),
    {},
    {},
  ]) as TruckVisitService;
  return { service, truckVisit };
}

const query = (values: Partial<QueryTruckVisitsDto>) => Object.assign(new QueryTruckVisitsDto(), values);
const plateFilter = { OR: [{ vehiclePlate: { contains: '51C' } }, { trailerPlate: { contains: '51C' } }] };

describe('TruckVisitService.findAll', () => {
  it('returns status counts computed without the status filter', async () => {
    const { service, truckVisit } = setup();
    const result = await service.findAll(
      'icd-1',
      query({ status: TruckVisitStatus.ARRIVED, plate: ' 51C ', pageSize: 50 }),
    );

    expect(result.meta).toEqual({
      page: 1,
      pageSize: 50,
      total: 3,
      totalPages: 1,
      statusCounts: { ALL: 5, SCHEDULED: 2, ARRIVED: 3, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 },
    });
    expect(truckVisit.count).toHaveBeenCalledWith({
      where: { icdId: 'icd-1', status: 'ARRIVED', AND: [plateFilter] },
    });
    expect(truckVisit.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { icdId: 'icd-1', AND: [plateFilter] },
      _count: { _all: true },
    });
  });

  it('sorts by the requested column with an id tiebreaker', async () => {
    const { service, truckVisit } = setup();
    await service.findAll('icd-1', query({ sortBy: 'visitCode', sortOrder: 'asc' }));
    expect(truckVisit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ visitCode: 'asc' }, { id: 'asc' }], skip: 0, take: 20 }),
    );
  });
});
