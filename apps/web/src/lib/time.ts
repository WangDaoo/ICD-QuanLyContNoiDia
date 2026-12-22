const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

export function vietnamDateTimeInput(timestamp = Date.now()): string {
  return new Date(timestamp + VIETNAM_OFFSET_MS).toISOString().slice(0, 16);
}

export function vietnamDateInput(timestamp = Date.now()): string {
  return vietnamDateTimeInput(timestamp).slice(0, 10);
}

export function vietnamDateTimeToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+07:00`);
  if (!Number.isFinite(date.getTime()) || vietnamDateTimeInput(date.getTime()) !== value) return null;
  return date.toISOString();
}

/** A date-only business day starts at midnight in Vietnam, regardless of device timezone. */
export function vietnamBusinessDateToIso(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return vietnamDateTimeToIso(`${value}T00:00`);
  // Preserve instants from callers that already supply an explicit timezone.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** `dd/MM/yyyy HH:mm` in Vietnam time; '—' for empty or unparsable values. */
export function formatVietnamDateTime(value?: string | null): string {
  if (!value) return '—';
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return '—';
  const [date, time] = vietnamDateTimeInput(timestamp).split('T');
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year} ${time}`;
}

/** A duration in minutes as operators read it: "45 phút", "2 giờ 5 phút", "8 ngày 11 giờ". */
export function formatDurationMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const rest = total % 60;
  if (days > 0) return hours > 0 ? `${days} ngày ${hours} giờ` : `${days} ngày`;
  if (hours > 0) return rest > 0 ? `${hours} giờ ${rest} phút` : `${hours} giờ`;
  return `${rest} phút`;
}
