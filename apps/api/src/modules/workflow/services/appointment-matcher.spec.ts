// src/modules/workflow/services/appointment-matcher.spec.ts
import { AppointmentDirection, AppointmentStatus } from '../../../generated/prisma/client';
import { matchInbound, matchOutbound, releaseItemFilter } from './appointment-matcher';

type Candidate = {
  id: string;
  slotStart: Date;
  slotEnd: Date;
  containerNumber: string | null;
  plateNumber: string | null;
};

const now = new Date('2026-12-09T08:00:00.000Z');
const at = (iso: string) => new Date(iso);

function candidate(id: string, start: string, end: string, extra: Partial<Candidate> = {}): Candidate {
  return { id, slotStart: at(start), slotEnd: at(end), containerNumber: null, plateNumber: '51C-123.45', ...extra };
}

function mockDb(options: { linked?: { id: string } | null; vehiclePlate?: string | null; candidates?: Candidate[] } = {}) {
  const vehiclePlate = options.vehiclePlate === undefined ? '51C 12345' : options.vehiclePlate;
  return {
    truckAppointment: {
      findFirst: jest.fn().mockResolvedValue(options.linked ?? null),
      findMany: jest.fn().mockResolvedValue(options.candidates ?? []),
    },
    truckVisit: {
      findFirst: jest.fn().mockResolvedValue(vehiclePlate === null ? null : { vehiclePlate }),
    },
  };
}

const inbound = { icdId: 'icd-1', truckVisitId: 'truck-1', containerNumber: 'MSCU1234565', now, graceMinutes: 60 };
const outbound = {
  icdId: 'icd-1',
  containerVisitId: 'visit-1',
  containerNumber: 'MSCU1234565',
  now,
  graceMinutes: 60,
  checkWindow: true,
};

describe('matchInbound', () => {
  it('is MISSING without a truck visit and does not query', async () => {
    const db = mockDb();
    await expect(matchInbound(db as never, { ...inbound, truckVisitId: undefined })).resolves.toEqual({
      status: 'MISSING',
      appointmentId: null,
    });
    expect(db.truckAppointment.findFirst).not.toHaveBeenCalled();
  });

  it('reuses the appointment already checked in for this truck visit', async () => {
    const db = mockDb({ linked: { id: 'appt-linked' } });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MATCHED', appointmentId: 'appt-linked' });
    expect(db.truckAppointment.findFirst).toHaveBeenCalledWith({
      where: {
        siteId: 'icd-1',
        direction: AppointmentDirection.IN,
        truckVisitId: 'truck-1',
        status: AppointmentStatus.CHECKED_IN,
      },
      select: { id: true },
    });
    expect(db.truckAppointment.findMany).not.toHaveBeenCalled();
  });

  it('matches an in-window appointment by normalized plate', async () => {
    const db = mockDb({ candidates: [candidate('appt-1', '2026-12-09T08:30:00.000Z', '2026-12-09T09:00:00.000Z')] });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MATCHED', appointmentId: 'appt-1' });
    const where = db.truckAppointment.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ siteId: 'icd-1', direction: AppointmentDirection.IN, plateNumber: { not: null } });
    expect(where.slotStart.lte.toISOString()).toBe('2026-12-10T09:00:00.000Z');
    expect(where.slotEnd.gte.toISOString()).toBe('2026-12-08T07:00:00.000Z');
  });

  it('prefers the appointment booked for this exact container', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-any', '2026-12-09T08:00:00.000Z', '2026-12-09T08:30:00.000Z'),
        candidate('appt-exact', '2026-12-09T08:45:00.000Z', '2026-12-09T09:15:00.000Z', { containerNumber: 'MSCU1234565' }),
      ],
    });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MATCHED', appointmentId: 'appt-exact' });
  });

  it('reports OUT_OF_WINDOW with the nearest candidate', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-far', '2026-12-09T20:00:00.000Z', '2026-12-09T21:00:00.000Z'),
        candidate('appt-near', '2026-12-09T11:00:00.000Z', '2026-12-09T12:00:00.000Z'),
      ],
    });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({
      status: 'OUT_OF_WINDOW',
      appointmentId: 'appt-near',
    });
  });

  it('ignores appointments for another plate', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-other', '2026-12-09T08:00:00.000Z', '2026-12-09T09:00:00.000Z', { plateNumber: '29H-999.99' }),
      ],
    });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MISSING', appointmentId: null });
  });

  it('is MISSING when the truck visit cannot be found', async () => {
    const db = mockDb({ vehiclePlate: null });
    await expect(matchInbound(db as never, inbound)).resolves.toEqual({ status: 'MISSING', appointmentId: null });
    expect(db.truckAppointment.findMany).not.toHaveBeenCalled();
  });
});

describe('matchOutbound', () => {
  it('only needs an unexpired appointment when the window is not checked', async () => {
    const db = mockDb({ candidates: [candidate('appt-out', '2026-12-10T08:00:00.000Z', '2026-12-10T09:00:00.000Z')] });
    await expect(matchOutbound(db as never, { ...outbound, checkWindow: false })).resolves.toEqual({
      status: 'MATCHED',
      appointmentId: 'appt-out',
    });
    const where = db.truckAppointment.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      siteId: 'icd-1',
      direction: AppointmentDirection.OUT,
      OR: [
        { containerNumber: 'MSCU1234565' },
        { releaseOrder: { siteId: 'icd-1', items: { some: releaseItemFilter('visit-1', 'MSCU1234565') } } },
      ],
    });
    expect(where.slotEnd.gte.toISOString()).toBe('2026-12-09T07:00:00.000Z');
  });

  it('is MISSING without candidates', async () => {
    await expect(matchOutbound(mockDb() as never, { ...outbound, checkWindow: false })).resolves.toEqual({
      status: 'MISSING',
      appointmentId: null,
    });
  });

  it('classifies a late truck as OUT_OF_WINDOW when the window is checked', async () => {
    const db = mockDb({ candidates: [candidate('appt-late', '2026-12-09T04:00:00.000Z', '2026-12-09T05:00:00.000Z')] });
    await expect(matchOutbound(db as never, outbound)).resolves.toEqual({
      status: 'OUT_OF_WINDOW',
      appointmentId: 'appt-late',
    });
    expect(db.truckAppointment.findMany.mock.calls[0][0].where.slotEnd.gte.toISOString()).toBe(
      '2026-12-08T07:00:00.000Z',
    );
  });

  it('filters by gate pass plate only when both plates exist', async () => {
    const db = mockDb({
      candidates: [
        candidate('appt-other', '2026-12-09T08:00:00.000Z', '2026-12-09T09:00:00.000Z', { plateNumber: '29H-999.99' }),
        candidate('appt-noplate', '2026-12-09T08:10:00.000Z', '2026-12-09T09:10:00.000Z', { plateNumber: null }),
      ],
    });
    await expect(matchOutbound(db as never, { ...outbound, gatePassPlate: '51C-123.45' })).resolves.toEqual({
      status: 'MATCHED',
      appointmentId: 'appt-noplate',
    });
  });
});
