// apps/api/src/modules/truck-appointments/dtos/query-truck-appointments.dto.spec.ts
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { QueryTruckAppointmentsDto } from './query-truck-appointments.dto';

function check(raw: Record<string, unknown>) {
  const dto = plainToInstance(QueryTruckAppointmentsDto, raw);
  return { dto, errors: validateSync(dto).map((error) => error.property) };
}

describe('QueryTruckAppointmentsDto', () => {
  it('accepts column filters and a whitelisted sort', () => {
    const { dto, errors } = check({
      status: 'BOOKED',
      direction: 'OUT',
      plate: '51C',
      containerNumber: 'MSCU',
      dateFrom: '2026-12-11T17:00:00.000Z',
      dateTo: '2026-12-12T16:59:59.999Z',
      sortBy: 'plateNumber',
      sortOrder: 'asc',
      page: '2',
      pageSize: '20',
    });
    expect(errors).toEqual([]);
    expect(dto.page).toBe(2);
    expect(dto.sortBy).toBe('plateNumber');
    expect(dto.plate).toBe('51C');
  });

  it('leaves sortBy empty when the client does not send it', () => {
    const { dto, errors } = check({});
    expect(errors).toEqual([]);
    expect(dto.sortBy).toBeUndefined();
  });

  it('rejects a sort field outside the whitelist', () => {
    expect(check({ sortBy: 'notes' }).errors).toEqual(['sortBy']);
  });

  it('rejects filters longer than 50 characters', () => {
    expect(check({ plate: 'A'.repeat(51) }).errors).toEqual(['plate']);
    expect(check({ containerNumber: 'A'.repeat(51) }).errors).toEqual(['containerNumber']);
  });
});
