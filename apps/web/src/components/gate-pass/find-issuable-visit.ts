import type { ContainerState, ContainerVisit } from '../../types';

/**
 * States that the old issue form offered as eligible for gate-pass issuance.
 * The server only issues from IN_YARD; STRIPPED / IN_STRIPPING / UNDER_INSPECTION are
 * legacy web aliases kept for parity with the old view — readiness blocks them anyway.
 */
export const ISSUABLE_STATES: readonly ContainerState[] = ['IN_YARD', 'STRIPPED', 'UNDER_INSPECTION', 'IN_STRIPPING'];

type VisitLike = Pick<ContainerVisit, 'id' | 'containerNumber' | 'state'>;

/** Remove internal spaces and hyphens then upper-case — tolerates copy-paste formatting. */
export function normalizeNumber(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

export function issuableVisits<V extends VisitLike>(visits: readonly V[]): V[] {
  return visits
    .filter((item) => ISSUABLE_STATES.includes(item.state))
    .sort((a, b) => a.containerNumber.localeCompare(b.containerNumber));
}

export interface IssuableVisitLookup<V> {
  visit: V | null;
  /** Empty while the input is empty or the visit was found. */
  message: string;
}

function notIssuableMessage(state: ContainerState, number: string): string {
  if (state === 'GATE_PASS_ISSUED') return `Container ${number} đã có phiếu ra cổng còn hiệu lực.`;
  if (state === 'EXITED') return `Container ${number} đã ra khỏi bãi.`;
  if (state === 'PENDING' || state === 'AUTHORIZED') return `Container ${number} chưa vào bãi.`;
  return `Container ${number} không ở trạng thái trong bãi nên chưa thể cấp phiếu ra cổng.`;
}

export function findIssuableVisit<V extends VisitLike>(
  visits: readonly V[],
  containerNumber: string,
): IssuableVisitLookup<V> {
  const number = normalizeNumber(containerNumber);
  if (!number) return { visit: null, message: '' };
  const matches = visits.filter((item) => normalizeNumber(item.containerNumber) === number);
  const visit = matches.find((item) => ISSUABLE_STATES.includes(item.state)) ?? null;
  if (visit) return { visit, message: '' };
  if (matches.length === 0) return { visit: null, message: `Không tìm thấy container ${number} trong bãi.` };
  return {
    visit: null,
    message: notIssuableMessage(matches[0].state, number),
  };
}
