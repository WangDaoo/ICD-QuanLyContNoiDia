// apps/api/src/modules/gate-pass/dto/query-gate-passes.dto.spec.ts
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { QueryGatePassesDto } from './query-gate-passes.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryGatePassesDto, raw);
  return { dto, errors: validateSync(dto).map((error) => error.property) };
}

describe('QueryGatePassesDto', () => {
  it('accepts every column filter and a whitelisted sort', () => {
    const { dto, errors } = check({
      status: 'ACTIVE',
      code: 'GP-2026',
      containerNumber: 'MSCU',
      vehiclePlate: '51C',
      receiverName: 'An',
      issuedFrom: '2026-12-11T17:00:00.000Z',
      issuedTo: '2026-12-12T16:59:59.999Z',
      sortBy: 'expiresAt',
      sortOrder: 'asc',
      page: '3',
      pageSize: '100',
    });
    expect(errors).toEqual([]);
    expect(dto.page).toBe(3);
    expect(dto.sortBy).toBe('expiresAt');
  });

  it('leaves sortBy empty when the client does not send it', () => {
    expect(check({}).dto.sortBy).toBeUndefined();
  });

  it('rejects sort fields outside the whitelist, including the token hash', () => {
    expect(check({ sortBy: 'qrTokenHash' }).errors).toEqual(['sortBy']);
  });

  it('rejects an unknown status, a bad date and filters longer than 50 characters', () => {
    expect(check({ status: 'OPEN' }).errors).toEqual(['status']);
    expect(check({ issuedFrom: 'hôm qua' }).errors).toEqual(['issuedFrom']);
    expect(check({ code: 'G'.repeat(51) }).errors).toEqual(['code']);
    expect(check({ receiverName: 'N'.repeat(51) }).errors).toEqual(['receiverName']);
  });
});
