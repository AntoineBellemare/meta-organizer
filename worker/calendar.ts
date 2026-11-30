import type { Context } from 'hono';
import { CALENDAR_KINDS, CALENDAR_MARK, calendarColor, NO_CATEGORY, tagEmoji, type CalendarKind } from '../shared/calendar';
import { addDays } from './db';
import type { AppEnv } from './env';

interface Category {
  id: string;
  name: string;
  color: string;
  icon: string | null;
}

/**
 * Private iCalendar feed of milestones and dated todos, for Google, Apple or Outlook Calendar.
 * The unguessable token in the path is the only credential, so this route sits
 * outside Access (see the README for the bypass rule).
 *
 * Calendar apps color and toggle whole calendars, so the feed splits on request.
 * `?kind=milestones|todos` keeps one kind, and `?category=<tag id>|none` keeps the projects
 * whose color comes from that tag of the color group. Without them the feed holds everything.
 */
export async function calendarFeed(c: Context<AppEnv>) {
  const token = (c.req.param('file') ?? '').replace(/\.ics$/, '');
  if (!/^[a-f0-9]{64}$/.test(token)) return c.text('Not found', 404);

  const kindParam = c.req.query('kind');
  if (kindParam !== undefined && !CALENDAR_KINDS.includes(kindParam as CalendarKind)) return c.text('Unknown kind', 400);
  const kind = kindParam as CalendarKind | undefined;
  const categoryParam = c.req.query('category');
  if (categoryParam !== undefined && !/^[\w-]{1,64}$/.test(categoryParam)) return c.text('Unknown category', 400);

  const db = c.env.DB;
  const user = await db.prepare('SELECT id, name FROM users WHERE calendar_token = ?').bind(token).first<{ id: string; name: string }>();
  if (!user) return c.text('Not found', 404);

  let only: Category | null | undefined;
  if (categoryParam === NO_CATEGORY) only = null;
  else if (categoryParam !== undefined) {
    only = await db
      .prepare(
        `SELECT t.id, t.name, t.color, t.icon FROM tags t JOIN tag_groups g ON g.id = t.group_id
         WHERE t.id = ? AND g.marker = 'color'`,
      )
      .bind(categoryParam)
      .first<Category>();
    if (!only) return c.text('Unknown category', 404);
  }

  const [milestones, todos, tagged] = await db.batch([
    db.prepare(
      `SELECT m.id, m.title, m.notes, m.date, m.done_at, m.project_id, p.title AS project_title FROM milestones m
       JOIN projects p ON p.id = m.project_id
       JOIN project_members pm ON pm.project_id = m.project_id AND pm.user_id = ?1
       WHERE p.status != 'archived'`,
    ).bind(user.id),
    db.prepare(
      `SELECT t.id, t.title, t.notes, t.due_date, t.project_id, p.title AS project_title FROM todos t
       JOIN projects p ON p.id = t.project_id
       JOIN project_members pm ON pm.project_id = t.project_id AND pm.user_id = ?1
       WHERE t.due_date IS NOT NULL AND t.status != 'done' AND p.status != 'archived'
         AND (t.assignee_id = ?1 OR t.assignee_id IS NULL)`,
    ).bind(user.id),
    // Same rule as the app: a project takes its first tag of the color group, in the group's order.
    db.prepare(
      `SELECT pt.project_id, t.id, t.name, t.color, t.icon FROM project_tags pt
       JOIN tags t ON t.id = pt.tag_id
       JOIN tag_groups g ON g.id = t.group_id
       JOIN project_members pm ON pm.project_id = pt.project_id AND pm.user_id = ?1
       WHERE g.marker = 'color'
       ORDER BY g.position, t.position, t.name`,
    ).bind(user.id),
  ]);

  const categoryOf = new Map<string, Category>();
  for (const row of tagged.results as (Category & { project_id: string })[]) {
    if (!categoryOf.has(row.project_id)) categoryOf.set(row.project_id, { id: row.id, name: row.name, color: row.color, icon: row.icon });
  }
  const keep = (projectId: string) => only === undefined || (categoryOf.get(projectId)?.id ?? null) === (only?.id ?? null);

  const kindLabel = kind === 'milestones' ? 'Milestones' : kind === 'todos' ? 'Todos' : null;
  const scopeLabel = only === undefined ? (kindLabel ? 'All projects' : null) : only ? only.name : 'No category';
  const calName = [scopeLabel, kindLabel].filter(Boolean).join(' · ') || `Organizer (${user.name})`;
  // Hue from the category, lightness from the kind. All projects of one kind are gray at that kind's lightness.
  const calColor = only === undefined && !kind ? null : calendarColor(only?.color, kind);

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//meta-organizer//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(calName)}`,
    `X-WR-CALDESC:${escapeText(`${calName}, from the organizer of ${user.name}`)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  if (calColor) lines.push(`X-APPLE-CALENDAR-COLOR:${calColor}`);

  const event = (uid: string, date: string, mark: string, item: Record<string, string | null>, label: string) => {
    const project = item.project_title ?? '';
    const category = categoryOf.get(item.project_id!);
    const link = `${c.env.APP_URL}/projects/${item.project_id}`;
    // Google hides the URL property, so the description carries the link that opens the project for editing.
    const about = `${label} of ${project}${category ? ` (${category.name})` : ''}\n${link}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@meta-organizer`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(date, 1).replace(/-/g, '')}`,
      // Calendar cells cut long titles, so the kind and category emoji and the project name come first.
      `SUMMARY:${escapeText(`${mark}${tagEmoji(category?.icon)} ${project} · ${item.title}`)}`,
      `DESCRIPTION:${escapeText(item.notes ? `${about}\n\n${item.notes}` : about)}`,
      `CATEGORIES:${[category?.name ?? 'No category', label].map(escapeText).join(',')}`,
      `URL:${link}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  };

  if (kind !== 'todos') {
    for (const m of milestones.results as Record<string, string | null>[]) {
      if (!keep(m.project_id!)) continue;
      event(`m-${m.id}`, m.date!, m.done_at ? CALENDAR_MARK.done : CALENDAR_MARK.milestones, m, 'Milestone');
    }
  }
  if (kind !== 'milestones') {
    for (const t of todos.results as Record<string, string | null>[]) {
      if (!keep(t.project_id!)) continue;
      event(`t-${t.id}`, t.due_date!, CALENDAR_MARK.todos, t, 'Todo');
    }
  }
  lines.push('END:VCALENDAR');

  return new Response(lines.map(fold).join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=900',
    },
  });
}

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** RFC 5545 line folding at 75 octets, without splitting a UTF-8 character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}
