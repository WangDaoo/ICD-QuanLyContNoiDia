import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryManifestsDto } from './query-manifests.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryManifestsDto, raw);
  return { dto, errors: validateSync(dto).map((e) => e.property) };
}

describe('QueryManifestsDto', () => {
  it('nhận manifestNo, vessel và sortBy hợp lệ', () => {
    const { dto, errors } = check({
      manifestNo: 'MNF-01',
      vessel: 'EVER GIVEN',
      sortBy: 'eta',
      sortOrder: 'asc',
      page: '1',
      pageSize: '20',
    });
    expect(errors).toEqual([]);
    expect(dto.manifestNo).toBe('MNF-01');
    expect(dto.vessel).toBe('EVER GIVEN');
    expect(dto.sortBy).toBe('eta');
  });

  it('từ chối sortBy ngoài whitelist', () => {
    expect(check({ sortBy: 'vesselName' }).errors).toEqual(['sortBy']);
  });

  it('từ chối manifestNo dài hơn 50 ký tự', () => {
    expect(check({ manifestNo: 'X'.repeat(51) }).errors).toEqual(['manifestNo']);
  });

  it('từ chối vessel dài hơn 50 ký tự', () => {
    expect(check({ vessel: 'X'.repeat(51) }).errors).toEqual(['vessel']);
  });

  it('giữ search, status, shippingLineId, etaFrom, etaTo hợp lệ như cũ', () => {
    const { errors, dto } = check({
      search: 'test',
      status: 'DRAFT',
      shippingLineId: '00000000-0000-4000-8000-000000000001',
      etaFrom: '2026-01-01T00:00:00.000Z',
      etaTo: '2026-12-31T00:00:00.000Z',
    });
    expect(errors).toEqual([]);
    expect(dto.status).toBe('DRAFT');
  });

  it('sortBy = manifestNo là hợp lệ', () => {
    expect(check({ sortBy: 'manifestNo' }).errors).toEqual([]);
  });

  it('sortBy = createdAt là hợp lệ', () => {
    expect(check({ sortBy: 'createdAt' }).errors).toEqual([]);
  });
});
