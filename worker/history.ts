import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { newId, nowIso, requireRole } from './db';
import type { HistoryItem } from '../shared/types';
import type { AppEnv, UserRow } from './env';

/**
 * Change history. Every write to a project, milestone or todo through the REST API, from the app
 * or from an MCP connector, stores the item's state before and after. An undo puts the item back
 * in its earlier state and is itself recorded, so it can be undone too. Nothing is ever pruned.
 */

export type Entity = 'project' | 'milestone' | 'todo';
type Row = Record<string, unknown>;

/** A stored state. Projects carry their tags and members, and on delete their milestones and todos. */
export interface Snapshot {
  row: Row;
  tagIds?: string[];
  members?: { user_id: string; role: string; added_at?: string }[];
  milestones?: Row[];
  todos?: Row[];
  /** For a deleted milestone: the todos that pointed at it, relinked on restore. */
  linkedTodoIds?: string[];
}

// Columns written back on restore. Listed here so stored JSON never names SQL columns.
const COLUMNS: Record<Entity, string[]> = {
  project: ['id', 'owner_id', 'title', 'summary', 'status', 'start_date', 'end_date', 'link', 'created_at', 'updated_at'],
  milestone: ['id', 'project_id', 'title', 'notes', 'date', 'done_at', 'tag_id', 'created_at', 'updated_at'],
  todo: [
    'id', 'project_id', 'milestone_id', 'title', 'notes', 'link', 'due_date', 'priority', 'status',
    'assignee_id', 'tag_id', 'position', 'done_at', 'created_at', 'updated_at',
  ],
};
const TABLE: Record<Entity, string> = { project: 'projects', milestone: 'milestones', todo: 'todos' };

// Fields a summary reports. Position and timestamps change without meaning anything to a person.
const FIELDS: Record<Entity, [string, string][]> = {
  project: [['title', 'title'], ['summary', 'summary'], ['status', 'status'], ['start_date', 'start'], ['end_date', 'end'], ['link', 'link']],
  milestone: [['title', 'title'], ['date', 'date'], ['notes', 'notes'], ['done_at', 'done'], ['tag_id', 'output']],
  todo: [
    ['title', 'title'], ['due_date', 'due date'], ['status', 'status'], ['priority', 'priority'], ['notes', 'notes'],
    ['link', 'link'], ['assignee_id', 'assignee'], ['milestone_id', 'milestone'], ['tag_id', 'output'],
  ],
};
const LONG = new Set(['summary', 'notes']);

// ---------------------------------------------------------------- snapshots

export async function snapshot(db: D1Database, entity: Entity, id: string, deep = false): Promise<Snapshot | null> {
  const row = await db.prepare(`SELECT * FROM ${TABLE[entity]} WHERE id = ?`).bind(id).first<Row>();
  if (!row) return null;
  if (entity === 'todo') return { row };
  if (entity === 'milestone') {
    if (!deep) return { row };
    const linked = await db.prepare('SELECT id FROM todos WHERE milestone_id = ?').bind(id).all<{ id: string }>();
    return { row, linkedTodoIds: linked.results.map((r) => r.id) };
  }
  const [tags, members, milestones, todos] = await db.batch([
    db.prepare('SELECT tag_id FROM project_tags WHERE project_id = ? ORDER BY tag_id').bind(id),
    db.prepare('SELECT user_id, role, added_at FROM project_members WHERE project_id = ? ORDER BY user_id').bind(id),
    db.prepare('SELECT * FROM milestones WHERE project_id = ?').bind(id),
    db.prepare('SELECT * FROM todos WHERE project_id = ?').bind(id),
  ]);
  const snap: Snapshot = {
    row,
    tagIds: (tags.results as { tag_id: string }[]).map((r) => r.tag_id),
    members: members.results as Snapshot['members'],
  };
  if (deep) {
    snap.milestones = milestones.results as Row[];
    snap.todos = todos.results as Row[];
  }
  return snap;
}

/** Puts an item into a stored state, or removes it when the state is null. */
async function applyState(db: D1Database, entity: Entity, id: string, state: Snapshot | null) {
  if (!state) {
    await db.prepare(`DELETE FROM ${TABLE[entity]} WHERE id = ?`).bind(id).run();
    return;
  }
  if (entity === 'project') return restoreProject(db, id, state);

  const row = { ...state.row };
  const project = await db.prepare('SELECT 1 FROM projects WHERE id = ?').bind(row.project_id).first();
  if (!project) throw new HTTPException(409, { message: 'Its project no longer exists. Undo the project\'s deletion first.' });
  if (entity === 'todo') {
    if (row.milestone_id && !(await exists(db, 'SELECT 1 FROM milestones WHERE id = ? AND project_id = ?', row.milestone_id, row.project_id))) {
      row.milestone_id = null;
    }
    if (row.assignee_id && !(await exists(db, 'SELECT 1 FROM project_members WHERE user_id = ? AND project_id = ?', row.assignee_id, row.project_id))) {
      row.assignee_id = null;
    }
  }
  if (row.tag_id && !(await exists(db, 'SELECT 1 FROM tags WHERE id = ?', row.tag_id))) row.tag_id = null;
  await upsert(db, entity, row).run();
  if (entity === 'milestone' && state.linkedTodoIds?.length) {
    await db
      .prepare('UPDATE todos SET milestone_id = ?1 WHERE milestone_id IS NULL AND project_id = ?2 AND id IN (SELECT value FROM json_each(?3))')
      .bind(id, row.project_id, JSON.stringify(state.linkedTodoIds))
      .run();
  }
}

async function restoreProject(db: D1Database, id: string, state: Snapshot) {
  const existed = await exists(db, 'SELECT 1 FROM projects WHERE id = ?', id);
  const users = new Set(
    (await db.prepare('SELECT id FROM users').all<{ id: string }>()).results.map((u) => u.id),
  );
  const tags = new Set(
    (await db.prepare('SELECT id FROM tags WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(state.tagIds ?? [])).all<{ id: string }>())
      .results.map((t) => t.id),
  );
  const members = (state.members ?? []).filter((m) => users.has(m.user_id));
  const stmts = [
    upsert(db, 'project', state.row),
    db.prepare('DELETE FROM project_tags WHERE project_id = ?').bind(id),
    ...[...tags].map((tagId) => db.prepare('INSERT INTO project_tags (project_id, tag_id) VALUES (?, ?)').bind(id, tagId)),
    db.prepare('DELETE FROM project_members WHERE project_id = ?').bind(id),
    ...members.map((m) =>
      db.prepare('INSERT INTO project_members (project_id, user_id, role, added_at) VALUES (?, ?, ?, ?)').bind(id, m.user_id, m.role, m.added_at ?? nowIso()),
    ),
  ];
  // A deleted project comes back with its milestones and todos.
  if (!existed) {
    const milestoneIds = new Set((state.milestones ?? []).map((m) => m.id));
    for (const m of state.milestones ?? []) {
      stmts.push(upsert(db, 'milestone', { ...m, tag_id: m.tag_id && (await exists(db, 'SELECT 1 FROM tags WHERE id = ?', m.tag_id)) ? m.tag_id : null }));
    }
    const memberIds = new Set(members.map((m) => m.user_id));
    for (const t of state.todos ?? []) {
      stmts.push(
        upsert(db, 'todo', {
          ...t,
          milestone_id: milestoneIds.has(t.milestone_id) ? t.milestone_id : null,
          assignee_id: memberIds.has(t.assignee_id as string) ? t.assignee_id : null,
          tag_id: t.tag_id && (await exists(db, 'SELECT 1 FROM tags WHERE id = ?', t.tag_id)) ? t.tag_id : null,
        }),
      );
    }
  }
  await db.batch(stmts);
}

/** INSERT that updates the existing row in place, so children on cascading keys stay put. */
function upsert(db: D1Database, entity: Entity, row: Row) {
  const cols = COLUMNS[entity];
  const sets = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`);
  return db
    .prepare(`INSERT INTO ${TABLE[entity]} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT (id) DO UPDATE SET ${sets.join(', ')}`)
    .bind(...cols.map((c) => row[c] ?? null));
}

async function exists(db: D1Database, sql: string, ...args: unknown[]) {
  return !!(await db.prepare(sql).bind(...args).first());
}

// ---------------------------------------------------------------- summaries

/** Names for ids that appear in summaries: users, milestones and tags. */
async function names(db: D1Database, ids: unknown[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter((v): v is string => typeof v === 'string' && v.length > 0))];
  if (!list.length) return new Map();
  const json = JSON.stringify(list);
  const [users, milestones, tags] = await db.batch([
    db.prepare('SELECT id, name FROM users WHERE id IN (SELECT value FROM json_each(?))').bind(json),
    db.prepare('SELECT id, title AS name FROM milestones WHERE id IN (SELECT value FROM json_each(?))').bind(json),
    db.prepare('SELECT id, name FROM tags WHERE id IN (SELECT value FROM json_each(?))').bind(json),
  ]);
  return new Map([...users.results, ...milestones.results, ...tags.results].map((r) => [(r as Row).id as string, (r as Row).name as string]));
}

/** The fields that differ between two states, ignoring order-only and timestamp fields. */
export function changedFields(entity: Entity, a: Snapshot | null, b: Snapshot | null): string[] {
  if (!a || !b) return a === b ? [] : ['existence'];
  const out = FIELDS[entity].filter(([col]) => (a.row[col] ?? null) !== (b.row[col] ?? null)).map(([col]) => col);
  if (entity === 'project') {
    if ((a.tagIds ?? []).join() !== (b.tagIds ?? []).join()) out.push('tags');
    const m = (s: Snapshot) => (s.members ?? []).map((x) => `${x.user_id}:${x.role}`).join();
    if (m(a) !== m(b)) out.push('members');
  }
  return out;
}

async function describe(db: D1Database, entity: Entity, action: string, before: Snapshot | null, after: Snapshot | null): Promise<string> {
  const state = after ?? before;
  const title = String(state?.row.title ?? '');
  const label = `${entity} "${title}"`;
  const undo = action === 'undo';
  if (!before) return `${undo ? 'Brought back' : 'Created'} ${label}`;
  if (!after) return `${undo ? 'Removed' : 'Deleted'} ${label}`;
  const changed = changedFields(entity, before, after);
  const lookup = await names(db, [
    ...changed.flatMap((col) => [before.row[col], after.row[col]]),
    ...(before.tagIds ?? []), ...(after.tagIds ?? []),
    ...(before.members ?? []).map((m) => m.user_id), ...(after.members ?? []).map((m) => m.user_id),
  ]);
  const show = (col: string, v: unknown) => {
    if (v === null || v === undefined || v === '') return 'none';
    if (col === 'done_at') return 'done';
    if (col.endsWith('_id')) return lookup.get(String(v)) ?? 'unknown';
    return String(v);
  };
  const parts = changed.map((col) => {
    const name = FIELDS[entity].find(([c]) => c === col)?.[1] ?? col;
    if (col === 'tags') {
      const added = (after.tagIds ?? []).filter((t) => !(before.tagIds ?? []).includes(t)).map((t) => `+${lookup.get(t) ?? t}`);
      const removed = (before.tagIds ?? []).filter((t) => !(after.tagIds ?? []).includes(t)).map((t) => `-${lookup.get(t) ?? t}`);
      return `tags ${[...added, ...removed].join(' ')}`;
    }
    if (col === 'members') return 'sharing';
    if (col === 'done_at') return after.row.done_at ? 'marked done' : 'marked not done';
    if (LONG.has(col)) return `${name} edited`;
    return `${name} ${show(col, before.row[col])} → ${show(col, after.row[col])}`;
  });
  const verb = undo ? 'Restored' : 'Changed';
  return parts.length ? `${verb} ${label}: ${parts.join('; ')}` : `${verb} ${label}`;
}

// ---------------------------------------------------------------- recording

interface Entry {
  user: UserRow;
  via: string | undefined;
  entity: Entity;
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'undo';
  before: Snapshot | null;
  after: Snapshot | null;
  undoOf?: string;
}

async function write(db: D1Database, e: Entry) {
  if (e.action === 'update' && !changedFields(e.entity, e.before, e.after).length) return;
  const state = e.after ?? e.before;
  const projectId = (e.entity === 'project' ? e.entityId : state?.row.project_id) as string | undefined;
  const project = projectId
    ? (e.entity === 'project' ? state?.row.title : (await db.prepare('SELECT title FROM projects WHERE id = ?').bind(projectId).first<{ title: string }>())?.title)
    : '';
  await db
    .prepare(
      `INSERT INTO history (id, user_id, project_id, project_title, entity, entity_id, action, source, client, summary, before_state, after_state, undo_of)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      newId(),
      e.user.id,
      projectId ?? null,
      String(project ?? ''),
      e.entity,
      e.entityId,
      e.action,
      e.via ? 'connector' : 'app',
      e.via ?? null,
      await describe(db, e.entity, e.action, e.before, e.after),
      e.before ? JSON.stringify(e.before) : null,
      e.after ? JSON.stringify(e.after) : null,
      e.undoOf ?? null,
    )
    .run();
}

/** Which item a write route changes. Paths match with or without the /api prefix. */
function targetOf(method: string, path: string): { entity: Entity; id?: string; action: Entry['action'] } | null {
  let m: RegExpMatchArray | null;
  if (method === 'POST' && /\/projects$/.test(path)) return { entity: 'project', action: 'create' };
  if ((m = path.match(/\/projects\/([^/]+)$/)) && (method === 'PATCH' || method === 'DELETE')) {
    return { entity: 'project', id: m[1], action: method === 'PATCH' ? 'update' : 'delete' };
  }
  if ((m = path.match(/\/projects\/([^/]+)\/(tags|members)(\/[^/]+)?$/)) && method !== 'GET') return { entity: 'project', id: m[1], action: 'update' };
  if (method === 'POST' && /\/projects\/[^/]+\/milestones$/.test(path)) return { entity: 'milestone', action: 'create' };
  if (method === 'POST' && /\/projects\/[^/]+\/todos$/.test(path)) return { entity: 'todo', action: 'create' };
  if ((m = path.match(/\/(milestones|todos)\/([^/]+)$/)) && (method === 'PATCH' || method === 'DELETE')) {
    return { entity: m[1] === 'todos' ? 'todo' : 'milestone', id: m[2], action: method === 'PATCH' ? 'update' : 'delete' };
  }
  return null;
}

/** Records successful writes. A failed write leaves no entry. */
export const recordHistory = createMiddleware<AppEnv>(async (c, next) => {
  const target = targetOf(c.req.method, c.req.path);
  if (!target) return next();
  const db = c.env.DB;
  const before = target.id ? await snapshot(db, target.entity, target.id, target.action === 'delete') : null;
  await next();
  if (c.res.status >= 300) return;
  const id = target.id ?? ((await c.res.clone().json().catch(() => ({}))) as { id?: string }).id;
  if (!id) return;
  const after = target.action === 'delete' ? null : await snapshot(db, target.entity, id);
  try {
    await write(db, { user: c.get('user'), via: c.get('via'), entity: target.entity, entityId: id, action: target.action, before, after });
  } catch (err) {
    // The change itself went through. A missing entry is logged and the response stays a success.
    console.error('history', err);
  }
});

// ---------------------------------------------------------------- reading and undo

const VISIBLE = 'SELECT project_id FROM project_members WHERE user_id = ?1';


/** Entries on projects the user can see, plus their own (a project they deleted or left). */
export async function listHistory(
  db: D1Database,
  user: UserRow,
  opts: { projectId?: string; source?: 'app' | 'connector'; before?: string; limit: number },
): Promise<HistoryItem[]> {
  const where = ['(h.project_id IN (' + VISIBLE + ') OR h.user_id = ?1)'];
  const args: unknown[] = [user.id];
  if (opts.projectId) {
    args.push(opts.projectId);
    where.push(`h.project_id = ?${args.length}`);
  }
  if (opts.source) {
    args.push(opts.source);
    where.push(`h.source = ?${args.length}`);
  }
  if (opts.before) {
    args.push(opts.before);
    where.push(`h.created_at < ?${args.length}`);
  }
  args.push(opts.limit);
  const rows = await db
    .prepare(
      `SELECT h.id, h.created_at, u.name AS user_name, h.source, h.client, h.entity, h.entity_id, h.action, h.summary,
              h.project_id, COALESCE(p.title, h.project_title) AS project_title, h.undo_of, h.undone_at
       FROM history h LEFT JOIN users u ON u.id = h.user_id LEFT JOIN projects p ON p.id = h.project_id
       WHERE ${where.join(' AND ')} ORDER BY h.created_at DESC LIMIT ?${args.length}`,
    )
    .bind(...args)
    .all<Row>();
  return rows.results.map((r) => ({
    id: r.id as string,
    createdAt: r.created_at as string,
    userName: (r.user_name as string) ?? null,
    source: r.source as 'app' | 'connector',
    client: (r.client as string) ?? null,
    entity: r.entity as Entity,
    entityId: r.entity_id as string,
    action: r.action as Entry['action'],
    summary: r.summary as string,
    projectId: (r.project_id as string) ?? null,
    projectTitle: r.project_title as string,
    undoOf: (r.undo_of as string) ?? null,
    undoneAt: (r.undone_at as string) ?? null,
  }));
}

/**
 * Puts the item back in the state it had before an entry. Refuses with 409 when the item changed
 * again afterwards, unless forced, since those later changes would be overwritten (they stay in
 * the history either way).
 */
export async function undoEntry(db: D1Database, user: UserRow, via: string | undefined, id: string, force: boolean) {
  const entry = await db.prepare('SELECT * FROM history WHERE id = ?').bind(id).first<Row>();
  if (!entry) throw new HTTPException(404, { message: 'No such change' });
  if (entry.undone_at) throw new HTTPException(409, { message: 'This change was already undone' });
  const entity = entry.entity as Entity;
  const entityId = entry.entity_id as string;
  const target: Snapshot | null = entry.before_state ? JSON.parse(entry.before_state as string) : null;
  const recorded: Snapshot | null = entry.after_state ? JSON.parse(entry.after_state as string) : null;

  // Rights: editors undo item changes. Removing or bringing back a whole project takes its owner.
  const projectId = (entity === 'project' ? entityId : (target ?? recorded)?.row.project_id) as string;
  const projectExists = await exists(db, 'SELECT 1 FROM projects WHERE id = ?', projectId);
  if (entity === 'project' && !projectExists) {
    const owner = target?.members?.some((m) => m.user_id === user.id && m.role === 'owner');
    if (!owner) throw new HTTPException(403, { message: 'Only the project\'s owner can bring it back' });
  } else if (projectExists) {
    await requireRole(db, user.id, projectId, entity === 'project' && !target ? 'owner' : 'editor');
  }

  const current = await snapshot(db, entity, entityId, true);
  if (!force && changedFields(entity, recorded, current).length) {
    throw new HTTPException(409, { message: 'This item changed again after this edit. Undoing now overwrites those later changes, which stay in the history.' });
  }
  await applyState(db, entity, entityId, target);
  const after = await snapshot(db, entity, entityId);
  await db.prepare('UPDATE history SET undone_at = ? WHERE id = ?').bind(nowIso(), id).run();
  await write(db, { user, via, entity, entityId, action: 'undo', before: current, after, undoOf: id });
  return { ok: true as const, summary: `Undid: ${entry.summary as string}` };
}
