// apps/web/src/components/truck-visits/gate-in-alias.ts
import type { GateInContextResponse } from '../../services/api/gate-in.service';
import { asRecord, asString } from '../../services/mappers/api-response.mapper';

export const GATE_IN_ALIAS_NOT_FOUND = 'Container chưa gắn với chuyến xe đã đến cổng.';

export interface GateInAliasTarget {
  /** The container visit from `/app/gate-in?visitId=`. */
  visitId: string;
  containerNumber: string;
  /** Status tab to open: the truck's status, ARRIVED when no truck is at the gate. */
  status: 'ARRIVED' | 'IN_PROGRESS';
  hasTruck: boolean;
}

/** Where `/app/gate-in?visitId=` lands (spec §2.2). Null only when the container number is unknown. */
export function gateInAliasTarget(
  visitId: string,
  context: Pick<GateInContextResponse, 'containerVisit' | 'eligibleTruckVisits'>,
): GateInAliasTarget | null {
  const containerNumber = asString(asRecord(context.containerVisit.container).containerNumber)
    .trim()
    .toUpperCase();
  if (!containerNumber) return null;
  const truck = context.eligibleTruckVisits.find(
    (visit) =>
      visit.visitType === 'GATE_IN' && (visit.status === 'ARRIVED' || visit.status === 'IN_PROGRESS'),
  );
  return {
    visitId,
    containerNumber,
    status: truck?.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'ARRIVED',
    hasTruck: Boolean(truck),
  };
}
