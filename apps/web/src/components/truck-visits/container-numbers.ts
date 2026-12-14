// apps/web/src/components/truck-visits/container-numbers.ts
export const CONTAINER_PREVIEW_LIMIT = 2;

/** "A, B +2" style label for the Container column (spec §4.2). */
export function containerNumbersLabel(numbers: readonly string[], limit = CONTAINER_PREVIEW_LIMIT): string {
  if (numbers.length === 0) return '—';
  const shown = numbers.slice(0, limit).join(', ');
  const rest = numbers.length - limit;
  return rest > 0 ? `${shown} +${rest}` : shown;
}

export interface ContainerIdResolution {
  /** Resolved visit IDs in the same order as the matched input numbers. */
  ids: string[];
  /** Input numbers (original form) that had no matching visit, in input order. */
  missing: string[];
}

/**
 * Resolve container numbers to containerVisit IDs.
 * Matching is case- and whitespace-insensitive (trim + toUpperCase on both sides).
 * Returns the resolved ids and any numbers that could not be matched.
 *
 * Pure function: safe to unit-test without React.
 */
export function resolveContainerIds(
  containerNumbers: readonly string[],
  containerVisits: readonly { id: string; containerNumber: string }[],
): ContainerIdResolution {
  const ids: string[] = [];
  const missing: string[] = [];
  for (const n of containerNumbers) {
    const normalized = n.trim().toUpperCase();
    const visit = containerVisits.find((v) => v.containerNumber.trim().toUpperCase() === normalized);
    if (visit) {
      ids.push(visit.id);
    } else {
      missing.push(n);
    }
  }
  return { ids, missing };
}
