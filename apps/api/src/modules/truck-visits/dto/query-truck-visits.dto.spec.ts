// apps/api/src/modules/truck-visits/dto/query-truck-visits.dto.spec.ts
import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryTruckVisitsDto } from './query-truck-visits.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryTruckVisitsDto, raw);
  return { dto, errors: validateSync(dto).map((error) => error.property) };
}

describe('QueryTruckVisitsDto', () => {
  it('accepts every column filter and a whitelisted sort field', () => {
    const { dto, errors } = check({
      status: 'ARRIVED',
      visitCode: 'TV-01',
      plate: '51C',
      driver: 'An',
      containerNumber: 'MSCU',
      gateLane: 'L1',
      sortBy: 'arrivedAt',
      sortOrder: 'asc',
      page: '2',
      pageSize: '50',
    });
    expect(errors).toEqual([]);
    expect(dto.page).toBe(2);
    expect(dto.sortBy).toBe('arrivedAt');
  });

  it('rejects a sort field outside the whitelist', () => {
    expect(check({ sortBy: 'driverPhone' }).errors).toEqual(['sortBy']);
  });

  it('rejects filters longer than 50 characters', () => {
    expect(check({ plate: 'X'.repeat(51) }).errors).toEqual(['plate']);
  });
});
