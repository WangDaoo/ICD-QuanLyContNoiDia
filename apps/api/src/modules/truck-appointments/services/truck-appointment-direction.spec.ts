import { BadRequestException } from '@nestjs/common';
import {
  AppointmentDirection,
  AppointmentStatus,
  ReleaseOrderStatus,
} from '../../../generated/prisma/enums';
import { TRUCK_APPOINTMENT_ERROR_CODES } from '../constants/truck-appointment-error-codes.constants';
import { TruckAppointmentService } from './truck-appointment.service';

const actor = { id: 'user-1', icdId: 'site-1' } as never;
const slot = {
  slotStart: '2026-12-10T08:00:00.000Z',
  slotEnd: '2026-12-10T10:00:00.000Z',
};

function makeMocks() {
  const tx = {
    truckAppointment: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest
        .fn()
        .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'appt-1', ...data }),
        ),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    releaseOrder: { findFirst: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    truckAppointment: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
  };
  return { tx, prisma, service: new TruckAppointmentService(prisma as never) };
}

async function captureError(promise: Promise<unknown>): Promise<BadRequestException> {
  try {
    await promise;
  } catch (error) {
    return error as BadRequestException;
  }
  throw new Error('Expected the promise to reject');
}

describe('TruckAppointmentService – direction & release order', () => {
  it('defaults to an IN appointment without a release order', async () => {
    const { tx, service } = makeMocks();

    await service.create({ ...slot, containerNumber: 'MSCU1234565' }, actor);

    expect(tx.truckAppointment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        direction: AppointmentDirection.IN,
        releaseOrderId: null,
        containerNumber: 'MSCU1234565',
      }),
    });
  });

  it('rejects a release order on an IN appointment before opening a transaction', async () => {
    const { prisma, service } = makeMocks();

    const error = await captureError(
      service.create(
        { ...slot, direction: AppointmentDirection.IN, releaseOrderId: '7f1c2a4e-0000-4000-8000-000000000001' },
        actor,
      ),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_ALLOWED_FOR_IN,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires a container number or a release order for an OUT appointment', async () => {
    const { service } = makeMocks();

    const error = await captureError(
      service.create({ ...slot, direction: AppointmentDirection.OUT }, actor),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: TRUCK_APPOINTMENT_ERROR_CODES.OUT_TARGET_REQUIRED,
    });
  });

  it('rejects an OUT appointment whose release order is not AUTHORIZED in the site', async () => {
    const { tx, service } = makeMocks();
    tx.releaseOrder.findFirst.mockResolvedValue(null);

    const error = await captureError(
      service.create({ ...slot, direction: AppointmentDirection.OUT, releaseOrderId: 'ro-1' }, actor),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: TRUCK_APPOINTMENT_ERROR_CODES.RELEASE_ORDER_NOT_AUTHORIZED,
    });
    expect(tx.releaseOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'ro-1', siteId: 'site-1', status: ReleaseOrderStatus.AUTHORIZED },
      select: { id: true },
    });
    expect(tx.truckAppointment.create).not.toHaveBeenCalled();
  });

  it('creates an OUT appointment linked to an AUTHORIZED release order', async () => {
    const { tx, service } = makeMocks();
    tx.releaseOrder.findFirst.mockResolvedValue({ id: 'ro-1' });

    const created = await service.create(
      { ...slot, direction: AppointmentDirection.OUT, releaseOrderId: 'ro-1', plateNumber: '51C12345' },
      actor,
    );

    expect(created).toMatchObject({ direction: AppointmentDirection.OUT, releaseOrderId: 'ro-1' });
  });

  it('filters the list by direction', async () => {
    const { prisma, service } = makeMocks();

    await service.findAll(actor, { direction: AppointmentDirection.OUT });

    expect(prisma.truckAppointment.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ siteId: 'site-1', direction: AppointmentDirection.OUT }),
    });
  });

  it('completeByTruckVisitInTx completes the CHECKED_IN inbound appointment of a truck visit', async () => {
    const { tx, service } = makeMocks();

    const count = await service.completeByTruckVisitInTx(tx as never, 'tv-1');

    expect(count).toBe(1);
    expect(tx.truckAppointment.updateMany).toHaveBeenCalledWith({
      where: {
        truckVisitId: 'tv-1',
        direction: AppointmentDirection.IN,
        status: AppointmentStatus.CHECKED_IN,
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
  });
});
