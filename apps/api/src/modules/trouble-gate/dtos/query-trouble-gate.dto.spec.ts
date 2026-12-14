import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryTroubleGateDto } from './query-trouble-gate.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryTroubleGateDto, raw);
  return { dto, errors: validateSync(dto).map((error) => error.property) };
}

describe('QueryTroubleGateDto', () => {
  it('accepts the tab, column filters and a whitelisted sort', () => {
    const { dto, errors } = check({
      status: 'READY',
      containerNumber: 'MSCU',
      plate: '51C',
      checkpointCode: 'OPERATIONAL_HOLD',
      sortBy: 'priorityFlag',
      sortOrder: 'asc',
      page: '2',
      pageSize: '50',
    });
    expect(errors).toEqual([]);
    expect(dto.page).toBe(2);
    expect(dto.pageSize).toBe(50);
  });

  it('rejects unknown tabs and sort fields', () => {
    expect(check({ status: 'RESOLVED' }).errors).toEqual(['status']);
    expect(check({ sortBy: 'icdId' }).errors).toEqual(['sortBy']);
  });

  it('caps text filters at 50 characters', () => {
    expect(check({ plate: 'x'.repeat(50) }).errors).toEqual([]);
    expect(check({ plate: 'x'.repeat(51) }).errors).toEqual(['plate']);
  });

  it('defaults to page 1 of 20 rows with no tab and no sort', () => {
    const { dto } = check({});
    expect(dto.page).toBe(1);
    expect(dto.pageSize).toBe(20);
    expect(dto.status).toBeUndefined();
    expect(dto.sortBy).toBeUndefined();
  });
});
