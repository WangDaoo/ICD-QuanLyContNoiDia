import type { Prisma } from '../../../generated/prisma/client';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';

export interface InspectionHoldResolution {
  resolvedAt: Date;
  resolvedById: string;
  /** Display name of the resolver; null when the user record no longer exists. */
  resolvedByName: string | null;
  reason: string;
}

// The append-only event preserves the original completed inspection and finding.
// Callers supply visit IDs already scoped to the actor or locked core operation.
export async function findInspectionHoldResolutions(
  db: Pick<Prisma.TransactionClient, 'containerEvent'>,
  visitIds: string[],
): Promise<Map<string, InspectionHoldResolution>> {
  const resolutions = new Map<string, InspectionHoldResolution>();
  if (visitIds.length === 0) return resolutions;
  const events = await db.containerEvent.findMany({
    where: {
      visitId: { in: [...new Set(visitIds)] },
      eventType: CONTAINER_EVENT_TYPES.INSPECTION_HOLD_RESOLVED,
    },
    orderBy: { createdAt: 'asc' },
    select: { metadata: true, createdAt: true, actor: { select: { name: true } } },
  });
  for (const event of events) {
    const metadata = event.metadata;
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) continue;
    const { inspectionId, reason, resolvedById } = metadata;
    if (
      typeof inspectionId !== 'string' ||
      typeof reason !== 'string' ||
      !reason.trim() ||
      typeof resolvedById !== 'string'
    )
      continue;
    if (!resolutions.has(inspectionId)) {
      resolutions.set(inspectionId, {
        resolvedAt: event.createdAt,
        resolvedById,
        resolvedByName: event.actor?.name ?? null,
        reason,
      });
    }
  }
  return resolutions;
}
