// src/modules/workflow/services/appointment-matcher.ts
import {
  AppointmentDirection,
  AppointmentStatus,
  ReleaseOrderItemStatus,
  type Prisma,
} from '../../../generated/prisma/client';
import type { AppointmentMatch, WorkflowDb } from '../types/checkpoint.types';
import { normalizePlate } from '../utils/plate.util';

export const MINUTE_MS = 60_000;
export const APPOINTMENT_LOOKUP_HORIZON_MS = 24 * 60 * MINUTE_MS;
export const OPEN_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.BOOKED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
];

export type MatchInboundArgs = {
  icdId: string;
  truckVisitId?: string;
  containerNumber: string;
  now: Date;
  graceMinutes: number;
};

export type MatchOutboundArgs = {
  icdId: string;
  containerVisitId: string;
  containerNumber: string;
  now: Date;
  graceMinutes: number;
  checkWindow: boolean;
  gatePassPlate?: string | null;
};

const CANDIDATE_SELECT = {
  id: true,
  slotStart: true,
  slotEnd: true,
  containerNumber: true,
  plateNumber: true,
} satisfies Prisma.TruckAppointmentSelect;

type Candidate = Prisma.TruckAppointmentGetPayload<{ select: typeof CANDIDATE_SELECT }>;

/** Item Release Order trỏ tới visit này, hoặc chưa gắn visit nhưng ghi đúng số container. */
export function releaseItemFilter(containerVisitId: string, containerNumber: string): Prisma.ReleaseOrderItemWhereInput {
  return {
    status: { in: [ReleaseOrderItemStatus.PENDING, ReleaseOrderItemStatus.MATCHED] },
    OR: [{ containerVisitId }, { containerVisitId: null, containerNumber }],
  };
}

function missing(): AppointmentMatch {
  return { status: 'MISSING', appointmentId: null };
}

function inWindow(candidate: Candidate, now: Date, graceMinutes: number): boolean {
  const graceMs = graceMinutes * MINUTE_MS;
  const time = now.getTime();
  return candidate.slotStart.getTime() - graceMs <= time && time <= candidate.slotEnd.getTime() + graceMs;
}

function pickBest(candidates: Candidate[], containerNumber: string, now: Date): Candidate | null {
  let best: Candidate | null = null;
  for (const current of candidates) {
    if (best === null) {
      best = current;
      continue;
    }
    const currentExact = current.containerNumber === containerNumber;
    const bestExact = best.containerNumber === containerNumber;
    if (currentExact !== bestExact) {
      if (currentExact) best = current;
      continue;
    }
    const currentDistance = Math.abs(current.slotStart.getTime() - now.getTime());
    const bestDistance = Math.abs(best.slotStart.getTime() - now.getTime());
    if (currentDistance < bestDistance) best = current;
  }
  return best;
}

function classify(candidates: Candidate[], containerNumber: string, now: Date, graceMinutes: number): AppointmentMatch {
  const matched = pickBest(
    candidates.filter((candidate) => inWindow(candidate, now, graceMinutes)),
    containerNumber,
    now,
  );
  if (matched) return { status: 'MATCHED', appointmentId: matched.id };
  const nearest = pickBest(candidates, containerNumber, now);
  if (nearest) return { status: 'OUT_OF_WINDOW', appointmentId: nearest.id };
  return missing();
}

export async function matchInbound(db: WorkflowDb, args: MatchInboundArgs): Promise<AppointmentMatch> {
  if (!args.truckVisitId) return missing();

  const linked = await db.truckAppointment.findFirst({
    where: {
      siteId: args.icdId,
      direction: AppointmentDirection.IN,
      truckVisitId: args.truckVisitId,
      status: AppointmentStatus.CHECKED_IN,
    },
    select: { id: true },
  });
  if (linked) return { status: 'MATCHED', appointmentId: linked.id };

  const truck = await db.truckVisit.findFirst({
    where: { id: args.truckVisitId, icdId: args.icdId },
    select: { vehiclePlate: true },
  });
  const plate = normalizePlate(truck?.vehiclePlate);
  if (!plate) return missing();

  const graceMs = args.graceMinutes * MINUTE_MS;
  const candidates = await db.truckAppointment.findMany({
    where: {
      siteId: args.icdId,
      direction: AppointmentDirection.IN,
      status: { in: OPEN_APPOINTMENT_STATUSES },
      plateNumber: { not: null },
      AND: [
        { OR: [{ truckVisitId: null }, { truckVisitId: args.truckVisitId }] },
        { OR: [{ containerNumber: null }, { containerNumber: args.containerNumber }] },
      ],
      slotStart: { lte: new Date(args.now.getTime() + graceMs + APPOINTMENT_LOOKUP_HORIZON_MS) },
      slotEnd: { gte: new Date(args.now.getTime() - graceMs - APPOINTMENT_LOOKUP_HORIZON_MS) },
    },
    select: CANDIDATE_SELECT,
    orderBy: { slotStart: 'asc' },
  });

  return classify(
    candidates.filter((candidate) => normalizePlate(candidate.plateNumber) === plate),
    args.containerNumber,
    args.now,
    args.graceMinutes,
  );
}

export async function matchOutbound(db: WorkflowDb, args: MatchOutboundArgs): Promise<AppointmentMatch> {
  const graceMs = args.graceMinutes * MINUTE_MS;
  const horizonMs = args.checkWindow ? APPOINTMENT_LOOKUP_HORIZON_MS : 0;
  const candidates = await db.truckAppointment.findMany({
    where: {
      siteId: args.icdId,
      direction: AppointmentDirection.OUT,
      status: { in: OPEN_APPOINTMENT_STATUSES },
      slotEnd: { gte: new Date(args.now.getTime() - graceMs - horizonMs) },
      OR: [
        { containerNumber: args.containerNumber },
        {
          releaseOrder: {
            siteId: args.icdId,
            items: { some: releaseItemFilter(args.containerVisitId, args.containerNumber) },
          },
        },
      ],
    },
    select: CANDIDATE_SELECT,
    orderBy: { slotStart: 'asc' },
  });

  const gatePassPlate = normalizePlate(args.gatePassPlate);
  const eligible = gatePassPlate
    ? candidates.filter((candidate) => {
        const plate = normalizePlate(candidate.plateNumber);
        return plate === null || plate === gatePassPlate;
      })
    : candidates;

  if (!args.checkWindow) {
    const best = pickBest(eligible, args.containerNumber, args.now);
    return best ? { status: 'MATCHED', appointmentId: best.id } : missing();
  }
  return classify(eligible, args.containerNumber, args.now, args.graceMinutes);
}
