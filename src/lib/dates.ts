// Calendar dates are YYYY-MM-DD strings. Arithmetic runs on UTC day numbers so
// time zones and daylight saving never shift a date.

const DAY_MS = 86_400_000;

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function dayNum(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function fromDayNum(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return fromDayNum(dayNum(iso) + days);
}

export function diffDays(a: string, b: string): number {
  return dayNum(a) - dayNum(b);
}

/** Monday of the week containing `iso`. */
export function startOfWeek(iso: string): string {
  const weekday = (new Date(dayNum(iso) * DAY_MS).getUTCDay() + 6) % 7;
  return addDays(iso, -weekday);
}

export function addMonths(iso: string, months: number): string {
  const [y, m] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`;
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

const utc = (iso: string) => new Date(dayNum(iso) * DAY_MS);

export function fmtDate(iso: string, withYear = false): string {
  return utc(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  });
}

export function fmtMonth(iso: string, withYear = false): string {
  return utc(iso).toLocaleDateString(undefined, { month: 'short', year: withYear ? 'numeric' : undefined, timeZone: 'UTC' });
}

export function fmtRange(start: string | null, end: string | null): string {
  if (!start && !end) return 'No dates';
  if (start && !end) return `From ${fmtMonth(start, true)}`;
  if (!start && end) return `Until ${fmtDate(end, true)}`;
  const sameYear = start!.slice(0, 4) === end!.slice(0, 4);
  return `${fmtMonth(start!, !sameYear)} – ${fmtMonth(end!, true)}`;
}

/** "Today", "Tomorrow", "In 3 days", "2 days late", or a date. */
export function relDue(iso: string, today = todayIso()): string {
  const d = diffDays(iso, today);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return '1 day late';
  if (d < 0) return `${-d} days late`;
  if (d < 7) return `In ${d} days`;
  return fmtDate(iso, iso.slice(0, 4) !== today.slice(0, 4));
}

/** Local date + hour -> ISO instant, for reminder presets. */
export function localInstant(iso: string, hour: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0).toISOString();
}

export function fmtInstant(isoInstant: string): string {
  return new Date(isoInstant).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
