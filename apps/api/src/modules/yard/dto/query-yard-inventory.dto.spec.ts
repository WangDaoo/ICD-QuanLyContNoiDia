// src/modules/yard/dto/query-yard-inventory.dto.spec.ts
import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { QueryYardInventoryDto } from './query-yard-inventory.dto';

async function parse(plain: Record<string, unknown>) {
  const dto = plainToInstance(QueryYardInventoryDto, plain);
  const errors = await validate(dto);
  return { dto, invalid: errors.map((error) => error.property) };
}

describe('QueryYardInventoryDto', () => {
  it('applies defaults: page 1, pageSize 50, sortBy dwellDays, sortOrder desc', async () => {
    const { dto, invalid } = await parse({});
    expect(invalid).toEqual([]);
    expect(dto).toMatchObject({ page: 1, pageSize: 50, sortBy: 'dwellDays', sortOrder: 'desc' });
  });

  it('accepts a full valid query from query-string values', async () => {
    const { dto, invalid } = await parse({
      page: '2',
      pageSize: '100',
      search: 'msku 123',
      blockCode: 'A',
      zoneId: '0b6f8a9e-3c1d-4f2a-9b7e-5d4c3b2a1f00',
      status: 'HOLD',
      overstay: 'true',
      sortBy: 'location',
      sortOrder: 'asc',
    });
    expect(invalid).toEqual([]);
    expect(dto).toMatchObject({ page: 2, pageSize: 100, status: 'HOLD', overstay: true, sortBy: 'location' });
  });

  it('turns overstay "false" into false', async () => {
    const { dto, invalid } = await parse({ overstay: 'false' });
    expect(invalid).toEqual([]);
    expect(dto.overstay).toBe(false);
  });

  const invalidCases: Array<[string, Record<string, unknown>]> = [
    ['pageSize', { pageSize: '201' }],
    ['sortBy', { sortBy: 'createdAt' }],
    ['status', { status: 'BROKEN' }],
    ['overstay', { overstay: 'yes' }],
    ['zoneId', { zoneId: 'zone-1' }],
    ['search', { search: 'X'.repeat(21) }],
    ['blockCode', { blockCode: 'B'.repeat(51) }],
  ];

  it.each(invalidCases)('rejects an invalid %s', async (property, plain) => {
    const { invalid } = await parse(plain);
    expect(invalid).toContain(property);
  });
});
