import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AppointmentStatus } from '../../../generated/prisma/enums';
import { TruckAppointmentService } from './truck-appointment.service';

const actor = { id: 'user-1', icdId: 'site-1' } as never;

function makeAppt(overrides: Partial<{ id: string; status: AppointmentStatus; transporterId: string | null }> = {}) {
  return {
    id: 'appt-1',
    siteId: 'site-1',
    slotStart: new Date('2026-12-10T08:00:00Z'),
    slotEnd: new Date('2026-12-10T09:00:00Z'),
    transporterId: 'trans-1',
    plateNumber: '51A-12345',
    containerNumber: null,
    truckVisitId: null,
    notes: null,
    status: AppointmentStatus.BOOKED,
    createdAt: new Date(),
    createdById: 'user-1',
    ...overrides,
  };
}

describe('TruckAppointmentService', () => {
  describe('create', () => {
    it('prevents double-booking for same transporter + overlapping slot', async () => {
      const truckAppointment = {
        findFirst: jest.fn().mockResolvedValue(makeAppt()),
        create: jest.fn(),
      };
      const prisma = {
        $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb({ truckAppointment })),
      };
      const service = new TruckAppointmentService(prisma as never);
      await expect(service.create({
        slotStart: '2026-12-10T08:30:00Z',
        slotEnd: '2026-12-10T09:30:00Z',
        transporterId: 'trans-1',
      }, actor)).rejects.toBeInstanceOf(ConflictException);
      expect(truckAppointment.create).not.toHaveBeenCalled();
    });

    it('creates appointment without transporter without conflict check', async () => {
      const created = makeAppt({ transporterId: null });
      const truckAppointment = {
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue(created),
      };
      const prisma = {
        $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb({ truckAppointment })),
      };
      const service = new TruckAppointmentService(prisma as never);
      const result = await service.create({
        slotStart: '2026-12-10T08:00:00Z',
        slotEnd: '2026-12-10T09:00:00Z',
      }, actor);
      expect(result.id).toBe('appt-1');
      expect(truckAppointment.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('confirm', () => {
    it('transitions BOOKED → CONFIRMED', async () => {
      const appt = makeAppt();
      const updated = { ...appt, status: AppointmentStatus.CONFIRMED };
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn().mockResolvedValue(updated),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      const result = await service.confirm('appt-1', actor);
      expect(result.status).toBe(AppointmentStatus.CONFIRMED);
    });

    it('rejects if not BOOKED', async () => {
      const appt = makeAppt({ status: AppointmentStatus.CONFIRMED });
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn(),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      await expect(service.confirm('appt-1', actor)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('checkIn', () => {
    it('transitions CONFIRMED → CHECKED_IN', async () => {
      const appt = makeAppt({ status: AppointmentStatus.CONFIRMED });
      const updated = { ...appt, status: AppointmentStatus.CHECKED_IN };
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn().mockResolvedValue(updated),
        },
        truckVisit: {
          findFirst: jest.fn().mockResolvedValue(null),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      const result = await service.checkIn('appt-1', actor);
      expect(result.status).toBe(AppointmentStatus.CHECKED_IN);
    });

    it('links matched TruckVisit on checkIn when plate matches', async () => {
      const appt = makeAppt({ status: AppointmentStatus.CONFIRMED });
      const updated = { ...appt, status: AppointmentStatus.CHECKED_IN, truckVisitId: 'tv-1' };
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn().mockResolvedValue(updated),
        },
        truckVisit: {
          findFirst: jest.fn().mockResolvedValue({ id: 'tv-1' }),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      const result = await service.checkIn('appt-1', actor);
      expect(result.status).toBe(AppointmentStatus.CHECKED_IN);
      expect(tx.truckAppointment.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ truckVisitId: 'tv-1' }) }),
      );
    });
  });

  describe('cancel', () => {
    it('cancels a BOOKED appointment', async () => {
      const appt = makeAppt();
      const updated = { ...appt, status: AppointmentStatus.CANCELLED };
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn().mockResolvedValue(updated),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      const result = await service.cancel('appt-1', actor);
      expect(result.status).toBe(AppointmentStatus.CANCELLED);
    });

    it('rejects double-cancel', async () => {
      const appt = makeAppt({ status: AppointmentStatus.CANCELLED });
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn(),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      await expect(service.cancel('appt-1', actor)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NOT_FOUND when not in site', async () => {
      const tx = { truckAppointment: { findFirst: jest.fn().mockResolvedValue(null) } };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      await expect(service.cancel('appt-999', actor)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects cancelling a COMPLETED appointment', async () => {
      const appt = makeAppt({ status: AppointmentStatus.COMPLETED });
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn(),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      await expect(service.cancel('appt-1', actor)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.truckAppointment.update).not.toHaveBeenCalled();
    });

    it('rejects cancelling a CHECKED_IN appointment', async () => {
      const appt = makeAppt({ status: AppointmentStatus.CHECKED_IN });
      const tx = {
        truckAppointment: {
          findFirst: jest.fn().mockResolvedValue(appt),
          update: jest.fn(),
        },
      };
      const prisma = { $transaction: async (cb: (tx: unknown) => unknown) => cb(tx) };
      const service = new TruckAppointmentService(prisma as never);
      await expect(service.cancel('appt-1', actor)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.truckAppointment.update).not.toHaveBeenCalled();
    });
  });
});

describe('TruckAppointmentService workflow hooks', () => {
  function makeTx(appointment: unknown, linkedElsewhere: { id: string } | null = null) {
    return {
      truckAppointment: {
        findFirst: jest.fn().mockResolvedValueOnce(appointment).mockResolvedValueOnce(linkedElsewhere),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
  }

  const service = new TruckAppointmentService({} as never);

  it('marks the matched appointment CHECKED_IN and links the truck visit', async () => {
    const tx = makeTx(makeAppt());

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'appt-1' },
      select: { status: true, truckVisitId: true },
    });
    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(2, {
      where: { truckVisitId: 'truck-1', id: { not: 'appt-1' } },
      select: { id: true },
    });
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN, truckVisitId: 'truck-1' },
    });
  });

  it('does not link a truck visit that already belongs to another appointment', async () => {
    const tx = makeTx(makeAppt(), { id: 'appt-2' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('keeps the truck visit already linked to the appointment', async () => {
    const tx = makeTx({ ...makeAppt({ status: AppointmentStatus.CHECKED_IN }), truckVisitId: 'truck-0' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenCalledTimes(1);
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('ignores an appointment that is already closed', async () => {
    const tx = makeTx(makeAppt({ status: AppointmentStatus.COMPLETED }));

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).not.toHaveBeenCalled();
  });

  it('completes only an appointment that is still open', async () => {
    const tx = makeTx(null);

    await service.completeInTx(tx as never, 'appt-1');

    expect(tx.truckAppointment.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'appt-1',
        status: { in: [AppointmentStatus.BOOKED, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN] },
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
  });
});

describe('TruckAppointmentService workflow hooks', () => {
  function makeTx(appointment: unknown, linkedElsewhere: { id: string } | null = null) {
    return {
      truckAppointment: {
        findFirst: jest.fn().mockResolvedValueOnce(appointment).mockResolvedValueOnce(linkedElsewhere),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
  }

  const service = new TruckAppointmentService({} as never);

  it('marks the matched appointment CHECKED_IN and links the truck visit', async () => {
    const tx = makeTx(makeAppt());

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'appt-1' },
      select: { status: true, truckVisitId: true },
    });
    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(2, {
      where: { truckVisitId: 'truck-1', id: { not: 'appt-1' } },
      select: { id: true },
    });
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN, truckVisitId: 'truck-1' },
    });
  });

  it('does not link a truck visit that already belongs to another appointment', async () => {
    const tx = makeTx(makeAppt(), { id: 'appt-2' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('keeps the truck visit already linked to the appointment', async () => {
    const tx = makeTx({ ...makeAppt({ status: AppointmentStatus.CHECKED_IN }), truckVisitId: 'truck-0' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenCalledTimes(1);
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('ignores an appointment that is already closed', async () => {
    const tx = makeTx(makeAppt({ status: AppointmentStatus.COMPLETED }));

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).not.toHaveBeenCalled();
  });

  it('completes only an appointment that is still open', async () => {
    const tx = makeTx(null);

    await service.completeInTx(tx as never, 'appt-1');

    expect(tx.truckAppointment.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'appt-1',
        status: { in: [AppointmentStatus.BOOKED, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN] },
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
  });
});

describe('TruckAppointmentService workflow hooks', () => {
  function makeTx(appointment: unknown, linkedElsewhere: { id: string } | null = null) {
    return {
      truckAppointment: {
        findFirst: jest.fn().mockResolvedValueOnce(appointment).mockResolvedValueOnce(linkedElsewhere),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
  }

  const service = new TruckAppointmentService({} as never);

  it('marks the matched appointment CHECKED_IN and links the truck visit', async () => {
    const tx = makeTx(makeAppt());

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'appt-1' },
      select: { status: true, truckVisitId: true },
    });
    expect(tx.truckAppointment.findFirst).toHaveBeenNthCalledWith(2, {
      where: { truckVisitId: 'truck-1', id: { not: 'appt-1' } },
      select: { id: true },
    });
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN, truckVisitId: 'truck-1' },
    });
  });

  it('does not link a truck visit that already belongs to another appointment', async () => {
    const tx = makeTx(makeAppt(), { id: 'appt-2' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('keeps the truck visit already linked to the appointment', async () => {
    const tx = makeTx({ ...makeAppt({ status: AppointmentStatus.CHECKED_IN }), truckVisitId: 'truck-0' });

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.findFirst).toHaveBeenCalledTimes(1);
    expect(tx.truckAppointment.update).toHaveBeenCalledWith({
      where: { id: 'appt-1' },
      data: { status: AppointmentStatus.CHECKED_IN },
    });
  });

  it('ignores an appointment that is already closed', async () => {
    const tx = makeTx(makeAppt({ status: AppointmentStatus.COMPLETED }));

    await service.markCheckedInInTx(tx as never, 'appt-1', 'truck-1');

    expect(tx.truckAppointment.update).not.toHaveBeenCalled();
  });

  it('completes only an appointment that is still open', async () => {
    const tx = makeTx(null);

    await service.completeInTx(tx as never, 'appt-1');

    expect(tx.truckAppointment.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'appt-1',
        status: { in: [AppointmentStatus.BOOKED, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN] },
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
  });
});
