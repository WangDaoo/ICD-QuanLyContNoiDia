import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryReleaseOrdersDto } from './query-release-orders.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryReleaseOrdersDto, raw);
  return { dto, errors: validateSync(dto).map((error) => error.property) };
}

describe('QueryReleaseOrdersDto', () => {
  it('accepts containerNumber filter and a whitelisted sortBy', () => {
    const { dto, errors } = check({
      containerNumber: 'MSCU1234565',
      sortBy: 'validUntil',
      sortOrder: 'asc',
      page: '1',
      pageSize: '20',
    });
    expect(errors).toEqual([]);
    expect(dto.containerNumber).toBe('MSCU1234565');
    expect(dto.sortBy).toBe('validUntil');
  });

  it('rejects sortBy outside the whitelist', () => {
    expect(check({ sortBy: 'status' }).errors).toEqual(['sortBy']);
  });

  it('rejects containerNumber longer than 50 characters', () => {
    expect(check({ containerNumber: 'X'.repeat(51) }).errors).toEqual(['containerNumber']);
  });

  it('rejects consigneeId that is not a UUID', () => {
    expect(check({ consigneeId: 'not-a-uuid' }).errors).toEqual(['consigneeId']);
  });

  it('accepts referenceNumber up to 50 characters', () => {
    const { errors } = check({ referenceNumber: 'R'.repeat(50) });
    expect(errors).toEqual([]);
  });

  it('rejects referenceNumber longer than 50 characters', () => {
    expect(check({ referenceNumber: 'R'.repeat(51) }).errors).toEqual(['referenceNumber']);
  });
});
