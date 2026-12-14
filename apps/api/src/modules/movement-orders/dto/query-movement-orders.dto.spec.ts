import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryMovementOrdersDto } from './query-movement-orders.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryMovementOrdersDto, raw);
  return { dto, errors: validateSync(dto).map((e) => e.property) };
}

describe('QueryMovementOrdersDto', () => {
  it('nhận đủ 4 bộ lọc cột và sortBy hợp lệ', () => {
    const { dto, errors } = check({
      containerNumber: 'MSCU',
      manifestNo: 'MNF-01',
      hblNumber: 'HBL-01',
      consigneeName: 'Công ty A',
      sortBy: 'expiresAt',
      sortOrder: 'asc',
      page: '1',
      pageSize: '20',
    });
    expect(errors).toEqual([]);
    expect(dto.containerNumber).toBe('MSCU');
    expect(dto.sortBy).toBe('expiresAt');
  });

  it('từ chối sortBy ngoài whitelist', () => {
    expect(check({ sortBy: 'status' }).errors).toEqual(['sortBy']);
  });

  it('từ chối bộ lọc containerNumber dài hơn 50 ký tự', () => {
    expect(check({ containerNumber: 'X'.repeat(51) }).errors).toEqual(['containerNumber']);
  });

  it('giữ search và containerVisitId hợp lệ như cũ', () => {
    const { errors, dto } = check({
      search: 'test',
      containerVisitId: '00000000-0000-4000-8000-000000000001',
    });
    expect(errors).toEqual([]);
    expect(dto.search).toBe('test');
  });
});
