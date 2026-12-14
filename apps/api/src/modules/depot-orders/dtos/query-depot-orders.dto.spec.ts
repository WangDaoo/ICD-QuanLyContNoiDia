import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { QueryDepotOrdersDto } from './query-depot-orders.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryDepotOrdersDto, raw);
  return { dto, errors: validateSync(dto).map((e) => e.property) };
}

describe('QueryDepotOrdersDto', () => {
  it('từ chối orderType không thuộc WorkInstructionType', () => {
    expect(check({ orderType: 'UNKNOWN' }).errors).toContain('orderType');
  });

  it('chấp nhận orderType hợp lệ', () => {
    const { errors, dto } = check({ orderType: 'REPAIR' });
    expect(errors).not.toContain('orderType');
    expect(dto.orderType).toBe('REPAIR');
  });

  it('từ chối sortBy ngoài whitelist', () => {
    expect(check({ sortBy: 'status' }).errors).toContain('sortBy');
  });

  it('chấp nhận sortBy hợp lệ', () => {
    const { errors, dto } = check({ sortBy: 'dueDate' });
    expect(errors).not.toContain('sortBy');
    expect(dto.sortBy).toBe('dueDate');
  });

  it('từ chối referenceNumber dài hơn 50 ký tự', () => {
    expect(check({ referenceNumber: 'X'.repeat(51) }).errors).toContain('referenceNumber');
  });

  it('trim referenceNumber trước khi validate', () => {
    const { errors, dto } = check({ referenceNumber: '  DEMO-01  ' });
    expect(errors).not.toContain('referenceNumber');
    expect(dto.referenceNumber).toBe('DEMO-01');
  });
});
