// Calendar feed options shared by the Worker feed and the Settings card.

export const CALENDAR_KINDS = ['milestones', 'todos'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

/** Value of `?category=` for projects without a tag in the color group. */
export const NO_CATEGORY = 'none';

/** Leading mark of each event title, so the kind reads at a glance when calendars share a color. */
export const CALENDAR_MARK = {
  milestones: '◆',
  done: '✓',
  todos: '○',
} as const;

/** Feed URL for one kind and one category. `category` is a tag id or NO_CATEGORY; leave either out to keep everything. */
export function calendarFeedUrl(base: string, opts: { kind?: CalendarKind; category?: string } = {}): string {
  const params = new URLSearchParams();
  if (opts.kind) params.set('kind', opts.kind);
  if (opts.category) params.set('category', opts.category);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
