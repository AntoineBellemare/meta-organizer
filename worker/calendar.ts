import type { Context } from 'hono';
import { addDays } from './db';
import type { AppEnv } from './env';

/**
 * Private iCalendar feed of milestones and dated todos, for Google or Apple Calendar.
 * The unguessable token in the path is the only credential, so this route sits
 * outside Access (see the README for the bypass rule).
 */
export async function calendarFeed(c: Context<AppEnv>) {
  const token = (c.req.param('file') ?? '').replace(/\.ics$/, '');
  if (!/^[a-f0-9]{64}$/.test(token)) return c.text('Not found', 404);

  const db = c.env.DB;
  const user = await db.prepare('SELECT id, name FROM users WHERE calendar_token = ?').bind(token).first<{ id: string; name: string }>();
  if (!user) return c.text('Not found', 404);

  const [milestones, todos] = await db.batch([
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
  ]);

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//meta-organizer//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(`Organizer (${user.name})`)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
  ];
  const event = (uid: string, date: string, summary: string, description: string, url: string) => {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@meta-organizer`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(date, 1).replace(/-/g, '')}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(description)}`,
      `URL:${url}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  };

  for (const m of milestones.results as Record<string, string | null>[]) {
    const mark = m.done_at ? 'Done: ' : '';
    event(`m-${m.id}`, m.date!, `${mark}${m.title} (${m.project_title})`, m.notes ?? '', `${c.env.APP_URL}/projects/${m.project_id}`);
  }
  for (const t of todos.results as Record<string, string | null>[]) {
    event(`t-${t.id}`, t.due_date!, `Due: ${t.title} (${t.project_title})`, t.notes ?? '', `${c.env.APP_URL}/projects/${t.project_id}`);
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
