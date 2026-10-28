import { HTTPException } from 'hono/http-exception';
import type { Me, PublicUser, Role } from '../shared/types';
import type { Env, UserRow } from './env';

export const newId = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

/** snake_case row -> camelCase object. */
export function camel<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[key.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase())] = value;
  }
  return out as T;
}

/**
 * Builds the SET clause of an UPDATE from a validated patch. Only keys listed in
 * `columns` reach SQL, so column names never come from the request.
 */
export function setClause(columns: Record<string, string>, patch: Record<string, unknown>) {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(columns)) {
    if (patch[key] === undefined) continue;
    const value = patch[key];
    sets.push(`${column} = ?`);
    values.push(typeof value === 'boolean' ? Number(value) : value);
  }
  return { sets, values };
}

const ROLE_RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };

/** Returns the caller's role on a project, or throws 404 when the project is invisible to them. */
export async function requireRole(db: D1Database, userId: string, projectId: string, min: Role): Promise<Role> {
  const row = await db
    .prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?')
    .bind(projectId, userId)
    .first<{ role: Role }>();
  if (!row) throw new HTTPException(404, { message: 'Project not found' });
  if (ROLE_RANK[row.role] < ROLE_RANK[min]) {
    throw new HTTPException(403, { message: `This needs the ${min} role on the project` });
  }
  return row.role;
}

/** Project id of a todo or milestone, or 404. */
export async function projectIdOf(db: D1Database, table: 'todos' | 'milestones', id: string): Promise<string> {
  const row = await db.prepare(`SELECT project_id FROM ${table} WHERE id = ?`).bind(id).first<{ project_id: string }>();
  if (!row) throw new HTTPException(404, { message: 'Not found' });
  return row.project_id;
}

export function publicUser(row: Pick<UserRow, 'id' | 'email' | 'name'>): PublicUser {
  return { id: row.id, email: row.email, name: row.name };
}

export function meFrom(row: UserRow, env: Env, dev: boolean): Me {
  return {
    ...publicUser(row),
    timezone: row.timezone,
    notifyEmail: row.notify_email === 1,
    digestHour: row.digest_hour,
    calendarUrl: row.calendar_token ? `${env.APP_URL}/cal/${row.calendar_token}.ics` : null,
    dev,
  };
}

/** Today's date (YYYY-MM-DD) and hour in a time zone. */
export function localParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
