// apps/web/src/components/data-table/row-tone.ts
export type RowTone = 'neutral' | 'waiting' | 'active' | 'done' | 'muted' | 'alert';

export const ROW_TONE_CLASS: Record<RowTone, string> = {
  neutral: 'bg-white',
  waiting: 'bg-amber-50',
  active: 'bg-sky-50',
  done: 'bg-emerald-50',
  muted: 'bg-slate-50 text-slate-500',
  alert: 'bg-rose-50',
};

// A Map (not an object literal) so names like "toString" never hit the prototype.
const STATUS_TONE = new Map<string, RowTone>([
  ['SCHEDULED', 'neutral'],
  ['BOOKED', 'neutral'],
  ['ARRIVED', 'waiting'],
  ['CONFIRMED', 'waiting'],
  ['PENDING', 'waiting'],
  ['IN_PROGRESS', 'active'],
  ['CHECKED_IN', 'active'],
  ['ACTIVE', 'active'],
  ['AUTHORIZED', 'active'],
  ['COMPLETED', 'done'],
  ['USED', 'done'],
  ['FULFILLED', 'done'],
  ['SUBMITTED', 'done'],
  ['CANCELLED', 'muted'],
  ['EXPIRED', 'muted'],
]);

export function rowToneFor(status: string): RowTone {
  return STATUS_TONE.get(status) ?? 'neutral';
}
