// apps/api/src/modules/truck-appointments/utils/truck-appointment-list-query.util.spec.ts
import { AppointmentDirection, AppointmentStatus } from '../../../generated/prisma/enums';
import {
  buildTruckAppointmentListOrderBy,
  buildTruckAppointmentListWhere,
} from './truck-appointment-list-query.util';

describe('buildTruckAppointmentListWhere', () => {
  it('always scopes to the site', () => {
    expect(buildTruckAppointmentListWhere('site-1', {})).toEqual({ siteId: 'site-1' });
  });

  it('maps every filter', () => {
    expect(
      buildTruckAppointmentListWhere('site-1', {
        status: AppointmentStatus.BOOKED,
        direction: AppointmentDirection.OUT,
        transporterId: 'tr-1',
        dateFrom: '2026-12-11T17:00:00.000Z',
        dateTo: '2026-12-12T16:59:59.999Z',
        plate: ' 51C ',
        containerNumber: 'MSCU',
      }),
    ).toEqual({
      siteId: 'site-1',
      status: AppointmentStatus.BOOKED,
      direction: AppointmentDirection.OUT,
      transporterId: 'tr-1',
      slotStart: { gte: new Date('2026-12-11T17:00:00.000Z'), lte: new Date('2026-12-12T16:59:59.999Z') },
      plateNumber: { contains: '51C' },
      containerNumber: { contains: 'MSCU' },
    });
  });

  it('drops the status for the tab counts', () => {
    expect(
      buildTruckAppointmentListWhere(
        'site-1',
        { status: AppointmentStatus.CONFIRMED, plate: '51C' },
        { includeStatus: false },
      ),
    ).toEqual({ siteId: 'site-1', plateNumber: { contains: '51C' } });
  });

  it('ignores blank text filters and keeps a one-sided date range', () => {
    expect(
      buildTruckAppointmentListWhere('site-1', { plate: '   ', containerNumber: '', dateFrom: '2026-12-11T17:00:00.000Z' }),
    ).toEqual({ siteId: 'site-1', slotStart: { gte: new Date('2026-12-11T17:00:00.000Z') } });
  });
});

describe('buildTruckAppointmentListOrderBy', () => {
  it('keeps the legacy slot order when no sort is sent', () => {
    expect(buildTruckAppointmentListOrderBy({ sortOrder: 'desc' })).toEqual([{ slotStart: 'asc' }, { id: 'asc' }]);
  });

  it('sorts by a whitelisted field with an id tiebreaker', () => {
    expect(buildTruckAppointmentListOrderBy({ sortBy: 'plateNumber', sortOrder: 'asc' })).toEqual([
      { plateNumber: 'asc' },
      { id: 'asc' },
    ]);
  });

  it('defaults to descending when only sortBy is sent', () => {
    expect(buildTruckAppointmentListOrderBy({ sortBy: 'createdAt' })).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });
});
