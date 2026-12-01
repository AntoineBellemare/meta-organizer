import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import * as s from '../shared/schemas';
import { HUES, STEPS, hueOf, type Bootstrap, type Milestone, type Project, type ProjectMember, type Reminder, type Tag, type TagGroup, type Todo, type Hue } from '../shared/types';
import { listHistory, recordHistory, undoEntry } from './history';
import { camel, meFrom, newId, nowIso, projectIdOf, publicUser, requireRole, setClause } from './db';
import type { AppEnv, UserRow } from './env';

export const api = new Hono<AppEnv>();

// Every successful write to a project, milestone or todo goes into the change history.
api.use('*', recordHistory);

// Invalid bodies get a 400 with the first issue as a readable message.
const json = <T extends Parameters<typeof zValidator>[1]>(schema: T) =>
  zValidator('json', schema, (result, c) => {
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = issue?.path.join('.') || 'body';
      return c.json({ error: `${field}: ${issue?.message ?? 'invalid'}` }, 400);
    }
  });

/** Projects the user is a member of, as a SQL subquery bound to ?1. */
const VISIBLE = 'SELECT project_id FROM project_members WHERE user_id = ?1';

/**
 * Tags the user sees, as a SQL condition on the alias t bound to ?1. These are the common tags,
 * their own, the ones they added by name, and any tag on a project, milestone or todo they can see.
 */
const TAG_VISIBLE = `(t.owner_id IS NULL OR t.owner_id = ?1
  OR EXISTS (SELECT 1 FROM tag_users u WHERE u.tag_id = t.id AND u.user_id = ?1)
  OR EXISTS (SELECT 1 FROM project_tags pt WHERE pt.tag_id = t.id AND pt.project_id IN (${VISIBLE}))
  OR EXISTS (SELECT 1 FROM milestones ms WHERE ms.tag_id = t.id AND ms.project_id IN (${VISIBLE}))
  OR EXISTS (SELECT 1 FROM todos td WHERE td.tag_id = t.id AND td.project_id IN (${VISIBLE})))`;

/** The subset of tagIds the user can see, so a request cannot attach someone else's private tag. */
async function visibleTagIds(db: D1Database, userId: string, tagIds: string[] = []): Promise<string[]> {
  if (!tagIds.length) return [];
  const rows = await db
    .prepare(`SELECT t.id FROM tags t WHERE t.id IN (SELECT value FROM json_each(?2)) AND ${TAG_VISIBLE}`)
    .bind(userId, JSON.stringify(tagIds))
    .all<{ id: string }>();
  return rows.results.map((r) => r.id);
}

// ---------------------------------------------------------------- bootstrap

api.get('/bootstrap', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const [projects, members, projectTags, groups, tags, milestones, todos, users, reminders] = await db.batch([
    db
      .prepare(
        `SELECT p.*, m.role AS my_role FROM projects p
         JOIN project_members m ON m.project_id = p.id AND m.user_id = ?1
         ORDER BY p.start_date IS NULL, p.start_date, p.title`,
      )
      .bind(me.id),
    db.prepare(`SELECT project_id, user_id, role FROM project_members WHERE project_id IN (${VISIBLE})`).bind(me.id),
    db.prepare(`SELECT project_id, tag_id FROM project_tags WHERE project_id IN (${VISIBLE})`).bind(me.id),
    db.prepare('SELECT id, name, position, marker, badge FROM tag_groups ORDER BY position, name'),
    db
      .prepare(
        `SELECT t.id, t.group_id, t.name, t.color, t.icon, t.position, t.owner_id,
           EXISTS (SELECT 1 FROM tag_users u WHERE u.tag_id = t.id AND u.user_id = ?1) AS picked
         FROM tags t WHERE ${TAG_VISIBLE} ORDER BY t.position, t.name`,
      )
      .bind(me.id),
    db
      .prepare(`SELECT id, project_id, title, notes, date, done_at, tag_id FROM milestones WHERE project_id IN (${VISIBLE}) ORDER BY date`)
      .bind(me.id),
    db.prepare(`SELECT * FROM todos WHERE project_id IN (${VISIBLE}) ORDER BY position, created_at`).bind(me.id),
    db.prepare('SELECT id, email, name FROM users ORDER BY name'),
    db
      .prepare('SELECT * FROM reminders WHERE user_id = ?1 AND sent_at IS NULL ORDER BY remind_at')
      .bind(me.id),
  ]);

  const membersBy = new Map<string, ProjectMember[]>();
  for (const r of members.results as { project_id: string; user_id: string; role: ProjectMember['role'] }[]) {
    const list = membersBy.get(r.project_id) ?? [];
    list.push({ userId: r.user_id, role: r.role });
    membersBy.set(r.project_id, list);
  }
  const tagsBy = new Map<string, string[]>();
  for (const r of projectTags.results as { project_id: string; tag_id: string }[]) {
    const list = tagsBy.get(r.project_id) ?? [];
    list.push(r.tag_id);
    tagsBy.set(r.project_id, list);
  }

  const body: Bootstrap = {
    me: meFrom(me, c.env, c.get('dev')),
    users: (users.results as UserRow[]).map(publicUser),
    projects: (projects.results as Record<string, unknown>[]).map((row) => ({
      ...camel<Omit<Project, 'members' | 'tagIds'>>(row),
      members: membersBy.get(row.id as string) ?? [],
      tagIds: tagsBy.get(row.id as string) ?? [],
    })),
    tagGroups: (groups.results as Record<string, unknown>[]).map((r) => camel<TagGroup>(r)),
    tags: (tags.results as Record<string, unknown>[]).map((r) => camel<Tag>({ ...r, picked: r.picked === 1 })),
    milestones: (milestones.results as Record<string, unknown>[]).map((r) => camel<Milestone>(r)),
    todos: (todos.results as Record<string, unknown>[]).map((r) => camel<Todo>(r)),
    reminders: (reminders.results as Record<string, unknown>[]).map((r) => camel<Reminder>(r)),
  };
  return c.json(body);
});

// ---------------------------------------------------------------- me

api.patch('/me', json(s.mePatch), async (c) => {
  const patch = c.req.valid('json');
  if (patch.timezone) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: patch.timezone });
    } catch {
      throw new HTTPException(400, { message: 'Unknown time zone' });
    }
  }
  const { sets, values } = setClause(
    { name: 'name', timezone: 'timezone', notifyEmail: 'notify_email', digestHour: 'digest_hour' },
    patch,
  );
  if (sets.length) {
    await c.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...values, c.get('user').id).run();
  }
  return c.json({ ok: true });
});

/** Creates or rotates the secret calendar feed URL. */
api.post('/me/calendar-token', async (c) => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  await c.env.DB.prepare('UPDATE users SET calendar_token = ? WHERE id = ?').bind(token, c.get('user').id).run();
  return c.json({ calendarUrl: `${c.env.APP_URL}/cal/${token}.ics` });
});

api.delete('/me/calendar-token', async (c) => {
  await c.env.DB.prepare('UPDATE users SET calendar_token = NULL WHERE id = ?').bind(c.get('user').id).run();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- projects

const PROJECT_COLUMNS = {
  title: 'title',
  summary: 'summary',
  status: 'status',
  startDate: 'start_date',
  endDate: 'end_date',
  link: 'link',
};

api.post('/projects', json(s.projectCreate), async (c) => {
  const body = c.req.valid('json');
  const db = c.env.DB;
  const me = c.get('user');
  const id = newId();
  const tagIds = await visibleTagIds(db, me.id, body.tagIds);
  const stmts = [
    db
      .prepare(
        `INSERT INTO projects (id, owner_id, title, summary, status, start_date, end_date, link)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        me.id,
        body.title,
        body.summary ?? '',
        body.status ?? 'active',
        body.startDate ?? null,
        body.endDate ?? null,
        body.link ?? '',
      ),
    db.prepare(`INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'owner')`).bind(id, me.id),
    ...tagIds.map((tagId) => db.prepare('INSERT OR IGNORE INTO project_tags (project_id, tag_id) VALUES (?, ?)').bind(id, tagId)),
  ];
  await db.batch(stmts);
  return c.json({ id }, 201);
});

api.patch('/projects/:id', json(s.projectPatch), async (c) => {
  const id = c.req.param('id');
  await requireRole(c.env.DB, c.get('user').id, id, 'editor');
  const { sets, values } = setClause(PROJECT_COLUMNS, c.req.valid('json'));
  if (sets.length) {
    await c.env.DB.prepare(`UPDATE projects SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`)
      .bind(...values, nowIso(), id)
      .run();
  }
  return c.json({ ok: true });
});

api.delete('/projects/:id', async (c) => {
  const id = c.req.param('id');
  await requireRole(c.env.DB, c.get('user').id, id, 'owner');
  await c.env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

api.put('/projects/:id/tags', json(s.projectTagsPut), async (c) => {
  const id = c.req.param('id');
  const db = c.env.DB;
  await requireRole(db, c.get('user').id, id, 'editor');
  // Checked before the delete, since a tag can be visible only through this project.
  const tagIds = await visibleTagIds(db, c.get('user').id, c.req.valid('json').tagIds);
  await db.batch([
    db.prepare('DELETE FROM project_tags WHERE project_id = ?').bind(id),
    ...tagIds.map((tagId) => db.prepare('INSERT OR IGNORE INTO project_tags (project_id, tag_id) VALUES (?, ?)').bind(id, tagId)),
  ]);
  return c.json({ ok: true });
});

/** Shares a project with another user, or changes their role. Owner only. */
api.put('/projects/:id/members', json(s.memberPut), async (c) => {
  const id = c.req.param('id');
  const db = c.env.DB;
  await requireRole(db, c.get('user').id, id, 'owner');
  const { userId, role } = c.req.valid('json');
  if (userId === c.get('user').id) throw new HTTPException(400, { message: 'The owner keeps the owner role' });
  const exists = await db.prepare('SELECT 1 FROM users WHERE id = ?').bind(userId).first();
  if (!exists) throw new HTTPException(404, { message: 'User not found' });
  await db
    .prepare(
      `INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = excluded.role`,
    )
    .bind(id, userId, role)
    .run();
  return c.json({ ok: true });
});

api.delete('/projects/:id/members/:userId', async (c) => {
  const id = c.req.param('id');
  const userId = c.req.param('userId');
  const db = c.env.DB;
  const me = c.get('user');
  // Owners remove anyone else. Members may remove themselves (leave the project).
  if (userId !== me.id) await requireRole(db, me.id, id, 'owner');
  await db.batch([
    db.prepare(`DELETE FROM project_members WHERE project_id = ? AND user_id = ? AND role != 'owner'`).bind(id, userId),
    db.prepare('UPDATE todos SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?').bind(id, userId),
    db.prepare('DELETE FROM reminders WHERE project_id = ? AND user_id = ?').bind(id, userId),
  ]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- milestones

api.post('/projects/:id/milestones', json(s.milestoneCreate), async (c) => {
  const projectId = c.req.param('id');
  await requireRole(c.env.DB, c.get('user').id, projectId, 'editor');
  const body = c.req.valid('json');
  await checkOutputTag(c.env.DB, c.get('user').id, body.tagId);
  const id = newId();
  await c.env.DB.prepare('INSERT INTO milestones (id, project_id, title, notes, date, tag_id) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, projectId, body.title, body.notes ?? '', body.date, body.tagId ?? null)
    .run();
  return c.json({ id }, 201);
});

api.patch('/milestones/:id', json(s.milestonePatch), async (c) => {
  const id = c.req.param('id');
  const db = c.env.DB;
  await requireRole(db, c.get('user').id, await projectIdOf(db, 'milestones', id), 'editor');
  const { done, ...rest } = c.req.valid('json');
  await checkOutputTag(db, c.get('user').id, rest.tagId);
  const patch: Record<string, unknown> = { ...rest };
  if (done !== undefined) patch.doneAt = done ? nowIso() : null;
  const { sets, values } = setClause({ title: 'title', notes: 'notes', date: 'date', doneAt: 'done_at', tagId: 'tag_id' }, patch);
  if (sets.length) {
    await db.prepare(`UPDATE milestones SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...values, nowIso(), id).run();
  }
  return c.json({ ok: true });
});

api.delete('/milestones/:id', async (c) => {
  const id = c.req.param('id');
  const db = c.env.DB;
  await requireRole(db, c.get('user').id, await projectIdOf(db, 'milestones', id), 'editor');
  await db.prepare('DELETE FROM milestones WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

/** A milestone's or todo's output must be a tag the user can see. */
async function checkOutputTag(db: D1Database, userId: string, tagId?: string | null) {
  if (!tagId) return;
  if (!(await visibleTagIds(db, userId, [tagId])).length) throw new HTTPException(400, { message: 'Unknown tag' });
}

// ---------------------------------------------------------------- todos

/** An assignee must be a member of the project. A milestone must belong to it. */
async function checkTodoRefs(db: D1Database, projectId: string, assigneeId?: string | null, milestoneId?: string | null) {
  if (assigneeId) {
    const member = await db
      .prepare('SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?')
      .bind(projectId, assigneeId)
      .first();
    if (!member) throw new HTTPException(400, { message: 'The assignee is not a member of this project' });
  }
  if (milestoneId) {
    const milestone = await db
      .prepare('SELECT 1 FROM milestones WHERE id = ? AND project_id = ?')
      .bind(milestoneId, projectId)
      .first();
    if (!milestone) throw new HTTPException(400, { message: 'The milestone belongs to another project' });
  }
}

const TODO_COLUMNS = {
  title: 'title',
  notes: 'notes',
  link: 'link',
  dueDate: 'due_date',
  priority: 'priority',
  status: 'status',
  assigneeId: 'assignee_id',
  milestoneId: 'milestone_id',
  tagId: 'tag_id',
  position: 'position',
  doneAt: 'done_at',
};

api.post('/projects/:id/todos', json(s.todoCreate), async (c) => {
  const projectId = c.req.param('id');
  const db = c.env.DB;
  await requireRole(db, c.get('user').id, projectId, 'editor');
  const body = c.req.valid('json');
  await checkTodoRefs(db, projectId, body.assigneeId, body.milestoneId);
  await checkOutputTag(db, c.get('user').id, body.tagId);
  const last = await db
    .prepare('SELECT MAX(position) AS p FROM todos WHERE project_id = ?')
    .bind(projectId)
    .first<{ p: number | null }>();
  const id = newId();
  const status = body.status ?? 'todo';
  await db
    .prepare(
      `INSERT INTO todos (id, project_id, milestone_id, title, notes, link, due_date, priority, status, assignee_id, tag_id, position, done_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      projectId,
      body.milestoneId ?? null,
      body.title,
      body.notes ?? '',
      body.link ?? '',
      body.dueDate ?? null,
      body.priority ?? 'normal',
      status,
      body.assigneeId ?? null,
      body.tagId ?? null,
      (last?.p ?? 0) + 1,
      status === 'done' ? nowIso() : null,
    )
    .run();
  return c.json({ id }, 201);
});

api.patch('/todos/:id', json(s.todoPatch), async (c) => {
  const id = c.req.param('id');
  const db = c.env.DB;
  const projectId = await projectIdOf(db, 'todos', id);
  await requireRole(db, c.get('user').id, projectId, 'editor');
  const body = c.req.valid('json');
  await checkTodoRefs(db, projectId, body.assigneeId, body.milestoneId);
  await checkOutputTag(db, c.get('user').id, body.tagId);
  const patch: Record<string, unknown> = { ...body };
  if (body.status !== undefined) patch.doneAt = body.status === 'done' ? nowIso() : null;
  const { sets, values } = setClause(TODO_COLUMNS, patch);
  if (sets.length) {
    await db.prepare(`UPDATE todos SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...values, nowIso(), id).run();
  }
  return c.json({ ok: true });
});

api.delete('/todos/:id', async (c) => {
  const id = c.req.param('id');
  const db = c.env.DB;
  await requireRole(db, c.get('user').id, await projectIdOf(db, 'todos', id), 'editor');
  await db.prepare('DELETE FROM todos WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- history

api.get('/history', async (c) => {
  const source = c.req.query('source');
  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
  const items = await listHistory(c.env.DB, c.get('user'), {
    projectId: c.req.query('project') || undefined,
    source: source === 'app' || source === 'connector' ? source : undefined,
    before: c.req.query('before') || undefined,
    limit,
  });
  return c.json({ items });
});

api.post('/history/:id/undo', async (c) => {
  const force = c.req.query('force') === '1';
  return c.json(await undoEntry(c.env.DB, c.get('user'), c.get('via'), c.req.param('id'), force));
});

// ---------------------------------------------------------------- reminders

api.post('/reminders', json(s.reminderCreate), async (c) => {
  const body = c.req.valid('json');
  const db = c.env.DB;
  const me = c.get('user');
  await requireRole(db, me.id, body.projectId, 'viewer');
  if (body.todoId && (await projectIdOf(db, 'todos', body.todoId)) !== body.projectId) {
    throw new HTTPException(400, { message: 'The todo belongs to another project' });
  }
  if (body.milestoneId && (await projectIdOf(db, 'milestones', body.milestoneId)) !== body.projectId) {
    throw new HTTPException(400, { message: 'The milestone belongs to another project' });
  }
  const id = newId();
  await db
    .prepare(
      'INSERT INTO reminders (id, user_id, project_id, todo_id, milestone_id, remind_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(id, me.id, body.projectId, body.todoId ?? null, body.milestoneId ?? null, body.remindAt, body.note ?? '')
    .run();
  return c.json({ id }, 201);
});

api.delete('/reminders/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM reminders WHERE id = ? AND user_id = ?').bind(c.req.param('id'), c.get('user').id).run();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- tags
// Groups are shared by everyone. Each tag belongs to the person who made it, and a tag
// without an owner is common.

interface TagOwnerRow {
  id: string;
  owner_id: string | null;
  owner_name: string | null;
}

/** Loads a tag with its owner's name. */
async function tagOwner(db: D1Database, tagId: string): Promise<TagOwnerRow> {
  const tag = await db
    .prepare('SELECT t.id, t.owner_id, u.name AS owner_name FROM tags t LEFT JOIN users u ON u.id = t.owner_id WHERE t.id = ?')
    .bind(tagId)
    .first<TagOwnerRow>();
  if (!tag) throw new HTTPException(404, { message: 'Tag not found' });
  return tag;
}

/**
 * Stops a delete that would strip tags from projects, milestones or todos the user cannot see.
 * `tagIds` is a subquery bound to ?2.
 */
async function checkUnseenUse(db: D1Database, userId: string, tagIds: string, param: string, what: string) {
  const used = await db
    .prepare(
      `SELECT 1 FROM project_tags WHERE tag_id IN (${tagIds}) AND project_id NOT IN (${VISIBLE})
       UNION ALL
       SELECT 1 FROM milestones WHERE tag_id IN (${tagIds}) AND project_id NOT IN (${VISIBLE})
       UNION ALL
       SELECT 1 FROM todos WHERE tag_id IN (${tagIds}) AND project_id NOT IN (${VISIBLE})
       LIMIT 1`,
    )
    .bind(userId, param)
    .first();
  if (used) throw new HTTPException(409, { message: `Another person uses ${what} on their projects, so it stays` });
}

api.post('/tag-groups', json(s.tagGroupCreate), async (c) => {
  const body = c.req.valid('json');
  const db = c.env.DB;
  const last = await db
    .prepare("SELECT MAX(position) AS p, SUM(marker = 'color') AS colored FROM tag_groups")
    .first<{ p: number | null; colored: number | null }>();
  // The first group takes color; later groups take icons unless asked otherwise.
  const marker = body.marker ?? (last?.colored ? 'icon' : 'color');
  const id = newId();
  await db.batch([
    ...(marker === 'color' ? [db.prepare("UPDATE tag_groups SET marker = 'icon'")] : []),
    db.prepare('INSERT INTO tag_groups (id, name, position, marker, badge) VALUES (?, ?, ?, ?, ?)')
      .bind(id, body.name, body.position ?? (last?.p ?? -1) + 1, marker, body.badge ?? 'square'),
  ]);
  return c.json({ id }, 201);
});

api.patch('/tag-groups/:id', json(s.tagGroupPatch), async (c) => {
  const db = c.env.DB;
  const body = c.req.valid('json');
  const { sets, values } = setClause({ name: 'name', position: 'position', marker: 'marker', badge: 'badge' }, body);
  if (sets.length) {
    // Only one group carries color at a time.
    await db.batch([
      ...(body.marker === 'color' ? [db.prepare("UPDATE tag_groups SET marker = 'icon' WHERE id != ?").bind(c.req.param('id'))] : []),
      db.prepare(`UPDATE tag_groups SET ${sets.join(', ')} WHERE id = ?`).bind(...values, c.req.param('id')),
    ]);
  }
  return c.json({ ok: true });
});

api.delete('/tag-groups/:id', async (c) => {
  const db = c.env.DB;
  const id = c.req.param('id');
  const me = c.get('user').id;
  const other = await db
    .prepare('SELECT u.name FROM tags t JOIN users u ON u.id = t.owner_id WHERE t.group_id = ? AND t.owner_id != ? LIMIT 1')
    .bind(id, me)
    .first<{ name: string }>();
  if (other) throw new HTTPException(409, { message: `This group holds tags that belong to ${other.name}, so it stays` });
  await checkUnseenUse(db, me, 'SELECT id FROM tags WHERE group_id = ?2', id, 'tags in this group');
  await db.prepare('DELETE FROM tag_groups WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

api.post('/tags', json(s.tagCreate), async (c) => {
  const body = c.req.valid('json');
  const db = c.env.DB;
  const me = c.get('user').id;
  const group = await db
    .prepare('SELECT name, marker FROM tag_groups WHERE id = ?')
    .bind(body.groupId)
    .first<{ name: string; marker: string }>();
  if (!group) throw new HTTPException(404, { message: 'Tag group not found' });
  // A name another person already uses in this group adds their tag to this user's menus.
  const existing = await db
    .prepare(
      `SELECT t.id, u.name AS owner_name, ${TAG_VISIBLE} AS visible
       FROM tags t LEFT JOIN users u ON u.id = t.owner_id
       WHERE t.group_id = ?2 AND t.name = ?3 COLLATE NOCASE`,
    )
    .bind(me, body.groupId, body.name)
    .first<{ id: string; owner_name: string | null; visible: number }>();
  if (existing?.visible) throw new HTTPException(409, { message: `${group.name} already has a tag named ${body.name}` });
  if (existing) {
    await db.prepare('INSERT OR IGNORE INTO tag_users (tag_id, user_id) VALUES (?, ?)').bind(existing.id, me).run();
    return c.json({ id: existing.id, ownerName: existing.owner_name });
  }
  const last = await db
    .prepare('SELECT MAX(position) AS p FROM tags WHERE group_id = ?')
    .bind(body.groupId)
    .first<{ p: number | null }>();
  // A new tag takes a free shade of a hue its group already owns. A color group with no hue yet
  // takes the first hue no other group owns. Badge groups without a hue start in ink.
  let color = body.color;
  if (!color) {
    const used = await db
      .prepare("SELECT group_id, color FROM tags WHERE color != 'neutral'")
      .all<{ group_id: string; color: string }>();
    const usedKeys = new Set(used.results.map((r) => r.color));
    const own = new Set(used.results.filter((r) => r.group_id === body.groupId).map((r) => hueOf(r.color)));
    const others = new Set(used.results.filter((r) => r.group_id !== body.groupId).map((r) => hueOf(r.color)));
    const free = (hues: Hue[]) => hues.flatMap((h) => STEPS.map((s) => `${h}-${s}` as const)).find((k) => !usedKeys.has(k));
    color = free(HUES.filter((h) => own.has(h))) ?? (group.marker === 'color' ? free(HUES.filter((h) => !others.has(h))) : undefined);
  }
  const id = newId();
  await db
    .prepare('INSERT INTO tags (id, group_id, name, color, icon, position, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(
      id,
      body.groupId,
      body.name,
      color ?? 'neutral',
      body.icon ?? null,
      body.position ?? (last?.p ?? -1) + 1,
      me,
    )
    .run();
  return c.json({ id }, 201);
});

api.patch('/tags/:id', json(s.tagPatch), async (c) => {
  const db = c.env.DB;
  const tag = await tagOwner(db, c.req.param('id'));
  if (tag.owner_id && tag.owner_id !== c.get('user').id) throw new HTTPException(403, { message: `This tag belongs to ${tag.owner_name}` });
  const { sets, values } = setClause({ name: 'name', color: 'color', icon: 'icon', position: 'position' }, c.req.valid('json'));
  if (sets.length) {
    await db.prepare(`UPDATE tags SET ${sets.join(', ')} WHERE id = ?`).bind(...values, tag.id).run();
  }
  return c.json({ ok: true });
});

api.delete('/tags/:id', async (c) => {
  const db = c.env.DB;
  const me = c.get('user').id;
  const tag = await tagOwner(db, c.req.param('id'));
  // Another person's tag leaves only this user's menus.
  if (tag.owner_id && tag.owner_id !== me) {
    await db.prepare('DELETE FROM tag_users WHERE tag_id = ? AND user_id = ?').bind(tag.id, me).run();
    return c.json({ ok: true });
  }
  await checkUnseenUse(db, me, 'SELECT ?2', tag.id, 'this tag');
  await db.prepare('DELETE FROM tags WHERE id = ?').bind(tag.id).run();
  return c.json({ ok: true });
});
