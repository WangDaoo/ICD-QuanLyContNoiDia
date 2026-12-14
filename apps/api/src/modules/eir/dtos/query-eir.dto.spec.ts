import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryEirDto } from './query-eir.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryEirDto, raw);
  return { dto, errors: validateSync(dto).map((error) => error.property) };
}

describe('QueryEirDto', () => {
  it('accepts a partial container number in any case', () => {
    expect(check({ containerNumber: 'MSCU12' }).errors).toEqual([]);
    expect(check({ containerNumber: 'mscu1234567' }).errors).toEqual([]);
  });

  it('rejects odd characters and numbers longer than 11', () => {
    expect(check({ containerNumber: 'MSCU-123' }).errors).toEqual(['containerNumber']);
    expect(check({ containerNumber: 'MSCU12345678' }).errors).toEqual(['containerNumber']);
  });

  it('only sorts by whitelisted fields', () => {
    expect(check({ sortBy: 'conditionCode', sortOrder: 'asc' }).errors).toEqual([]);
    expect(check({ sortBy: 'id' }).errors).toEqual(['sortBy']);
  });

  it('keeps the visit filter used by mobile and leaves sortBy unset by default', () => {
    const { dto, errors } = check({ containerVisitId: '9b2f5c1e-2d4a-4c6b-8e1f-0a3b5c7d9e11', eirType: 'SURVEY' });
    expect(errors).toEqual([]);
    expect(dto.sortBy).toBeUndefined();
    expect(dto.pageSize).toBe(20);
  });
});
