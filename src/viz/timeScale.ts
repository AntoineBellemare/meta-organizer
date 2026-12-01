import { addMonths, dayNum, fromDayNum, startOfWeek } from '../lib/dates';

/** A position on the time axis as a UTC day number (see dayNum), with its label. */
export interface Tick {
  day: number;
  label: string;
}

/**
 * Two tiers of ticks for a zoom level. Fine ticks carry the small labels and the light grid,
 * coarse ticks name the larger unit (month or year) and draw the stronger grid lines.
 */
export interface Ticks {
  coarse: Tick[];
  fine: Tick[];
}

const DAY_MS = 86_400_000;
const fmt = (day: number, opts: Intl.DateTimeFormatOptions) =>
  new Date(day * DAY_MS).toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });

function monthStarts(from: number, to: number, every = 1): number[] {
  const out: number[] = [];
  let m = fromDayNum(Math.floor(from)).slice(0, 7) + '-01';
  // Align to the step, so quarters start in January, April, July and October.
  const index = (+m.slice(5, 7) - 1) % every;
  if (index) m = addMonths(m, -index);
  for (let d = dayNum(m); d <= to; m = addMonths(m, every), d = dayNum(m)) out.push(d);
  return out;
}

function yearStarts(from: number, to: number): number[] {
  const out: number[] = [];
  for (let y = +fromDayNum(Math.floor(from)).slice(0, 4); ; y++) {
    const d = Date.UTC(y, 0, 1) / DAY_MS;
    if (d > to) break;
    out.push(d);
  }
  return out;
}

/** Ticks for the window [from, to] drawn at `pxPerDay`. The finest level whose labels fit wins. */
export function ticksFor(from: number, to: number, pxPerDay: number): Ticks {
  const years = () => yearStarts(from, to).map((day) => ({ day, label: fmt(day, { year: 'numeric' }) }));
  const months = (long: boolean) =>
    monthStarts(from, to).map((day) => ({ day, label: fmt(day, long ? { month: 'long', year: 'numeric' } : { month: 'short', year: 'numeric' }) }));

  if (pxPerDay >= 24) {
    const fine: Tick[] = [];
    for (let d = Math.floor(from); d <= to; d++) fine.push({ day: d, label: String(new Date(d * DAY_MS).getUTCDate()) });
    return { coarse: months(true), fine };
  }
  if (pxPerDay >= 4) {
    const fine: Tick[] = [];
    for (let d = dayNum(startOfWeek(fromDayNum(Math.floor(from)))); d <= to; d += 7) {
      fine.push({ day: d, label: String(new Date(d * DAY_MS).getUTCDate()) });
    }
    return { coarse: months(pxPerDay >= 6), fine };
  }
  if (pxPerDay >= 1.2) {
    return { coarse: years(), fine: monthStarts(from, to).map((day) => ({ day, label: fmt(day, { month: 'short' }) })) };
  }
  if (pxPerDay >= 0.3) {
    return {
      coarse: years(),
      fine: monthStarts(from, to, 3).map((day) => ({ day, label: `Q${Math.floor(new Date(day * DAY_MS).getUTCMonth() / 3) + 1}` })),
    };
  }
  return { coarse: [], fine: years() };
}
