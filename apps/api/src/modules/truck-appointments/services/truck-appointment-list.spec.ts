// apps/api/src/modules/truck-appointments/services/truck-appointment-list.spec.ts
import { AppointmentStatus } from '../../../generated/prisma/enums';
import { TruckAppointmentService } from './truck-appointment.service';

const actor = { id: 'user-1', icdId: 'site-1' } as never;

const LIST_INCLUDE = {
  transporter: true,
  truckVisit: true,
  releaseOrder: { select: { id: true, referenceNumber: true, status: true } },
  createdBy: { select: { id: true, name: true, email: true } },
};

function setup() {
  const truckAppointment = {
    count: jest.fn(async () => 4),
    findMany: jest.fn(async () => []),
    groupBy: jest.fn(async () => [
      { status: 'BOOKED', _count: { _all: 4 } },
      { status: 'CONFIRMED', _count: { _all: 1 } },
    ]),
  };
  const service = new TruckAppointmentService({ truckAppointment } as never);
  return { service, truckAppointment };
}

describe('TruckAppointmentService.findAll', () => {
  it('returns zero-filled status counts over the filters without status', async () => {
    const { service, truckAppointment } = setup();

    const result = await service.findAll(actor, { status: AppointmentStatus.BOOKED, plate: '51C' });

    expect(result.meta).toEqual({
      page: 1,
      pageSize: 50,
      total: 4,
      totalPages: 1,
      statusCounts: { ALL: 5, BOOKED: 4, CONFIRMED: 1, CHECKED_IN: 0, COMPLETED: 0, CANCELLED: 0 },
    });
    expect(truckAppointment.count).toHaveBeenCalledWith({
      where: { siteId: 'site-1', status: 'BOOKED', plateNumber: { contains: '51C' } },
    });
    expect(truckAppointment.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { siteId: 'site-1', plateNumber: { contains: '51C' } },
      _count: { _all: true },
    });
  });

  it('keeps the legacy slot order and includes the release order reference', async () => {
    const { service, truckAppointment } = setup();

    await service.findAll(actor);

    expect(truckAppointment.findMany).toHaveBeenCalledWith({
      where: { siteId: 'site-1' },
      skip: 0,
      take: 50,
      orderBy: [{ slotStart: 'asc' }, { id: 'asc' }],
      include: LIST_INCLUDE,
    });
  });

  it('pages and sorts by a whitelisted column', async () => {
    const { service, truckAppointment } = setup();

    await service.findAll(actor, { page: 2, pageSize: 20, sortBy: 'plateNumber', sortOrder: 'asc' });

    expect(truckAppointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 20, orderBy: [{ plateNumber: 'asc' }, { id: 'asc' }] }),
    );
  });
});
