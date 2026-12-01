import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker';
import { Hono } from 'hono';
import { z } from 'zod';
import { PRIORITIES, PROJECT_STATUSES, TODO_STATUSES, type Bootstrap, type HistoryItem, type Milestone, type Project, type Tag, type Todo } from '../shared/types';
import { api } from './api';
import { addDays, localParts } from './db';
import type { AppEnv, Env, UserRow } from './env';
import { errorResponse } from './errors';

/**
 * MCP server for Claude and other MCP clients. Each request builds a fresh server for the
 * signed-in user (stateless streamable HTTP). Tools read and write through the REST API in
 * worker/api.ts, so they share its validation, visibility and role checks.
 */
export async function handleMcp(request: Request, env: Env, user: UserRow, client: string): Promise<Response> {
  const server = createServer(new Organizer(env, user, client));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

const INSTRUCTIONS = `The organizer holds the user's projects (research, art and art-science work). Each project has a status, dates, a summary, a link, tags, milestones and todos.
Tags come in groups. The color group is the category (for example Science, Art-science, Art). Other groups hold themes and outputs (Paper, Talk, Album and so on). A milestone or a todo can name the output it works toward, such as Paper for a submission or Album for a release. The output marks what the item is about and says nothing about the output being finished.
Find a project with list_projects or search, then read it with get_project. Tools that take a project accept its id or its title.
Dates are YYYY-MM-DD in the user's time zone. Every project carries the URL of its page in the organizer.
Projects can be shared between two people. Writes follow the user's role on the project, and viewers cannot change anything.
Every change is recorded with its earlier state. After making changes, tell the user what you changed. If a change was wrong, find it with recent_changes and reverse it with undo_change. There are no delete tools.`;

// ---------------------------------------------------------------- data access

class Organizer {
  private snapshot: Bootstrap | undefined;
  private app: Hono<AppEnv>;

  constructor(
    readonly env: Env,
    readonly user: UserRow,
    client: string,
  ) {
    const app = new Hono<AppEnv>();
    app.use('*', async (c, next) => {
      c.set('user', user);
      c.set('dev', false);
      // The change history marks writes from here as made through this connector.
      c.set('via', client);
      await next();
    });
    app.route('/', api);
    app.onError(errorResponse);
    this.app = app;
  }

  /** Calls the REST API as this user. Errors come back with the API's own message. */
  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    const res = await this.app.request(path, init, this.env);
    const data = (await res.json()) as T & { error?: string };
    if (!res.ok) throw new Error(data.error ?? `Request failed with status ${res.status}`);
    if (method !== 'GET') this.snapshot = undefined;
    return data;
  }

  async data(): Promise<Bootstrap> {
    return (this.snapshot ??= await this.call<Bootstrap>('GET', '/bootstrap'));
  }

  today(): string {
    return localParts(new Date(), this.user.timezone).date;
  }

  url(projectId: string): string {
    return `${this.env.APP_URL}/projects/${projectId}`;
  }
}

/** Finds a project by id, exact title, or a title fragment that matches only one project. */
function findProject(d: Bootstrap, ref: string): Project {
  const byId = d.projects.find((p) => p.id === ref);
  if (byId) return byId;
  const needle = ref.trim().toLowerCase();
  const exact = d.projects.filter((p) => p.title.toLowerCase() === needle);
  if (exact.length === 1) return exact[0]!;
  const partial = d.projects.filter((p) => p.title.toLowerCase().includes(needle));
  if (partial.length === 1) return partial[0]!;
  const candidates = (exact.length ? exact : partial).map((p) => `${p.title} (${p.id})`);
  throw new Error(
    candidates.length
      ? `Several projects match "${ref}": ${candidates.join('; ')}. Use the id.`
      : `No project matches "${ref}". Use list_projects or search to find it.`,
  );
}

/** Finds a visible tag by id or name, optionally within one group. */
function findTag(d: Bootstrap, ref: string, groupId?: string): Tag {
  const pool = groupId ? d.tags.filter((t) => t.groupId === groupId) : d.tags;
  const tag = pool.find((t) => t.id === ref) ?? pool.find((t) => t.name.toLowerCase() === ref.trim().toLowerCase());
  if (!tag) throw new Error(`No tag named "${ref}". Use list_tags to see them.`);
  return tag;
}

function findUser(d: Bootstrap, project: Project, ref: string): string {
  const needle = ref.trim().toLowerCase();
  const members = project.members.map((m) => d.users.find((u) => u.id === m.userId)).filter((u) => !!u);
  const user = members.find((u) => u.id === ref || u.email.toLowerCase() === needle || u.name.toLowerCase() === needle);
  if (!user) throw new Error(`"${ref}" is not a member of ${project.title}. Members: ${members.map((u) => u.name).join(', ')}.`);
  return user.id;
}

const colorGroupId = (d: Bootstrap) => d.tagGroups.find((g) => g.marker === 'color')?.id;

/** A project's tags by group name, each group in its own order. */
function tagsByGroup(d: Bootstrap, p: Project): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const g of d.tagGroups) {
    const names = d.tags.filter((t) => t.groupId === g.id && p.tagIds.includes(t.id)).map((t) => t.name);
    if (names.length) out[g.name] = names;
  }
  return out;
}

/** Same rule as the app: the first tag of the color group, in the group's order. */
function category(d: Bootstrap, p: Project): string | undefined {
  const gid = colorGroupId(d);
  return d.tags.find((t) => t.groupId === gid && p.tagIds.includes(t.id))?.name;
}

/** Drops empty strings, nulls and empty lists so results stay short. */
function compact<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)),
  ) as Partial<T>;
}

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);

function milestoneView(d: Bootstrap, m: Milestone) {
  return compact({
    id: m.id,
    title: m.title,
    date: m.date,
    done: !!m.doneAt,
    output: m.tagId ? d.tags.find((t) => t.id === m.tagId)?.name : undefined,
    notes: m.notes,
  });
}

function todoView(d: Bootstrap, t: Todo) {
  return compact({
    id: t.id,
    title: t.title,
    status: t.status,
    dueDate: t.dueDate,
    priority: t.priority === 'normal' ? undefined : t.priority,
    assignee: t.assigneeId ? d.users.find((u) => u.id === t.assigneeId)?.name : undefined,
    milestone: t.milestoneId ? d.milestones.find((m) => m.id === t.milestoneId)?.title : undefined,
    output: t.tagId ? d.tags.find((x) => x.id === t.tagId)?.name : undefined,
    notes: t.notes,
    link: t.link,
  });
}

function projectSummary(o: Organizer, d: Bootstrap, p: Project) {
  const milestones = d.milestones.filter((m) => m.projectId === p.id).sort(byDate);
  const todos = d.todos.filter((t) => t.projectId === p.id);
  const next = milestones.find((m) => !m.doneAt);
  return compact({
    id: p.id,
    title: p.title,
    status: p.status,
    category: category(d, p),
    tags: tagsByGroup(d, p),
    startDate: p.startDate,
    endDate: p.endDate,
    nextMilestone: next ? `${next.date} ${next.title}` : undefined,
    openTodos: todos.filter((t) => t.status !== 'done').length,
    link: p.link,
    url: o.url(p.id),
  });
}

function projectDetail(o: Organizer, d: Bootstrap, p: Project) {
  return compact({
    ...projectSummary(o, d, p),
    summary: p.summary,
    myRole: p.myRole,
    members: p.members.map((m) => {
      const u = d.users.find((x) => x.id === m.userId);
      return `${u?.name ?? 'Unknown'} (${m.role})`;
    }),
    milestones: d.milestones.filter((m) => m.projectId === p.id).sort(byDate).map((m) => milestoneView(d, m)),
    todos: d.todos
      .filter((t) => t.projectId === p.id)
      .sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'))
      .map((t) => todoView(d, t)),
  });
}

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);
const matches = (terms: string[], ...fields: (string | null | undefined)[]) => {
  const text = fields.filter(Boolean).join(' ').toLowerCase();
  return terms.every((w) => text.includes(w));
};

// ---------------------------------------------------------------- tools

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const projectRef = z.string().min(1).describe('Project id or title');
const READ = { readOnlyHint: true, openWorldHint: false } as const;
const CREATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const UPDATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

/** Runs a tool body and returns its value as JSON text, or the error message as a tool error. */
async function run(fn: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await fn(), null, 1) }] };
  } catch (err) {
    return { content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }], isError: true };
  }
}

function createServer(o: Organizer): McpServer {
  const server = new McpServer(
    { name: 'organizer', title: 'Organizer', version: '1.0.0' },
    { instructions: INSTRUCTIONS, jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
  );

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description:
        'Lists projects with their status, category, tags, dates, next milestone, open todo count, link and organizer URL. By default only open projects (idea, active, paused).',
      inputSchema: {
        status: z.enum(['open', 'all', ...PROJECT_STATUSES]).optional().describe('open (default), all, or one status'),
        tag: z.string().optional().describe('Keep projects carrying this tag name, in any group (for example Art or Paper)'),
        query: z.string().optional().describe('Words that must all appear in the title, summary or tags'),
      },
      annotations: READ,
    },
    ({ status = 'open', tag, query }) =>
      run(async () => {
        const d = await o.data();
        const tagId = tag ? findTag(d, tag).id : undefined;
        const terms = query ? words(query) : [];
        return d.projects
          .filter((p) => (status === 'all' ? true : status === 'open' ? ['idea', 'active', 'paused'].includes(p.status) : p.status === status))
          .filter((p) => !tagId || p.tagIds.includes(tagId))
          .filter((p) => !terms.length || matches(terms, p.title, p.summary, ...Object.values(tagsByGroup(d, p)).flat()))
          .map((p) => projectSummary(o, d, p));
      }),
  );

  server.registerTool(
    'get_project',
    {
      title: 'Get a project',
      description: 'Returns one project in full: summary, link, dates, tags by group, members, every milestone and every todo with their ids.',
      inputSchema: { project: projectRef },
      annotations: READ,
    },
    ({ project }) =>
      run(async () => {
        const d = await o.data();
        return projectDetail(o, d, findProject(d, project));
      }),
  );

  server.registerTool(
    'search',
    {
      title: 'Search the organizer',
      description:
        'Finds projects, milestones and todos whose title, notes, summary or tags contain all the given words. Returns ids and the project each item belongs to.',
      inputSchema: { query: z.string().min(1).describe('Words to look for') },
      annotations: READ,
    },
    ({ query }) =>
      run(async () => {
        const d = await o.data();
        const terms = words(query);
        const projectTitle = (id: string) => d.projects.find((p) => p.id === id)?.title;
        return compact({
          projects: d.projects
            .filter((p) => matches(terms, p.title, p.summary, p.link, ...Object.values(tagsByGroup(d, p)).flat()))
            .map((p) => projectSummary(o, d, p)),
          milestones: d.milestones
            .filter((m) => matches(terms, m.title, m.notes))
            .map((m) => ({ ...milestoneView(d, m), project: projectTitle(m.projectId), projectId: m.projectId })),
          todos: d.todos
            .filter((t) => matches(terms, t.title, t.notes, t.link))
            .map((t) => ({ ...todoView(d, t), project: projectTitle(t.projectId), projectId: t.projectId })),
        });
      }),
  );

  server.registerTool(
    'upcoming',
    {
      title: 'Upcoming and late items',
      description:
        'Lists open milestones and open dated todos across all projects, from late items through the next N days, sorted by date. Todos are those assigned to the user or to nobody.',
      inputSchema: { days: z.number().int().min(1).max(365).optional().describe('How many days ahead (default 14)') },
      annotations: READ,
    },
    ({ days = 14 }) =>
      run(async () => {
        const d = await o.data();
        const today = o.today();
        const until = addDays(today, days);
        const projectTitle = (id: string) => d.projects.find((p) => p.id === id)?.title;
        const open = new Set(d.projects.filter((p) => p.status !== 'archived').map((p) => p.id));
        const items = [
          ...d.milestones
            .filter((m) => open.has(m.projectId) && !m.doneAt && m.date <= until)
            .map((m) => ({ date: m.date, kind: 'milestone', title: m.title, id: m.id, project: projectTitle(m.projectId), projectId: m.projectId })),
          ...d.todos
            .filter((t) => open.has(t.projectId) && t.status !== 'done' && t.dueDate && t.dueDate <= until)
            .filter((t) => !t.assigneeId || t.assigneeId === o.user.id)
            .map((t) => ({ date: t.dueDate!, kind: 'todo', title: t.title, id: t.id, project: projectTitle(t.projectId), projectId: t.projectId })),
        ].sort(byDate);
        return { today, until, items: items.map((i) => ({ ...i, late: i.date < today || undefined })) };
      }),
  );

  server.registerTool(
    'list_tags',
    {
      title: 'List tags',
      description: 'Lists tag groups and their tags. The group marked "color" is the category; others hold themes and outputs.',
      annotations: READ,
    },
    () =>
      run(async () => {
        const d = await o.data();
        return d.tagGroups.map((g) => ({
          group: g.name,
          marker: g.marker,
          tags: d.tags.filter((t) => t.groupId === g.id).map((t) => ({ id: t.id, name: t.name })),
        }));
      }),
  );

  server.registerTool(
    'create_project',
    {
      title: 'Create a project',
      description: 'Creates a project owned by the user and returns it. Tags are given by name.',
      inputSchema: {
        title: z.string().min(1).max(200),
        summary: z.string().max(10_000).optional(),
        status: z.enum(PROJECT_STATUSES).optional().describe('Defaults to active'),
        startDate: dateStr.optional(),
        endDate: dateStr.optional(),
        link: z.string().max(1000).optional().describe('A URL for the project, such as its Drive folder'),
        tags: z.array(z.string()).optional().describe('Tag names, for example ["Art", "Album"]'),
      },
      annotations: CREATE,
    },
    ({ tags, ...body }) =>
      run(async () => {
        const d = await o.data();
        const tagIds = (tags ?? []).map((name) => findTag(d, name).id);
        const { id } = await o.call<{ id: string }>('POST', '/projects', { ...body, tagIds });
        const fresh = await o.data();
        return projectDetail(o, fresh, findProject(fresh, id));
      }),
  );

  server.registerTool(
    'update_project',
    {
      title: 'Update a project',
      description:
        'Changes a project\'s title, summary, status, dates or link, and adds or removes tags by name. Pass null to clear a date. Returns the updated project.',
      inputSchema: {
        project: projectRef,
        title: z.string().min(1).max(200).optional(),
        summary: z.string().max(10_000).optional(),
        status: z.enum(PROJECT_STATUSES).optional(),
        startDate: dateStr.nullable().optional(),
        endDate: dateStr.nullable().optional(),
        link: z.string().max(1000).optional().describe('A URL for the project, such as its Drive folder'),
        addTags: z.array(z.string()).optional().describe('Tag names to add, for example ["Paper"]'),
        removeTags: z.array(z.string()).optional().describe('Tag names to remove'),
      },
      annotations: UPDATE,
    },
    ({ project, addTags, removeTags, ...patch }) =>
      run(async () => {
        const d = await o.data();
        const p = findProject(d, project);
        if (Object.values(patch).some((v) => v !== undefined)) await o.call('PATCH', `/projects/${p.id}`, patch);
        if (addTags?.length || removeTags?.length) {
          const add = (addTags ?? []).map((name) => findTag(d, name).id);
          const remove = new Set((removeTags ?? []).map((name) => findTag(d, name).id));
          const tagIds = [...new Set([...p.tagIds, ...add])].filter((id) => !remove.has(id));
          await o.call('PUT', `/projects/${p.id}/tags`, { tagIds });
        }
        const fresh = await o.data();
        return projectDetail(o, fresh, findProject(fresh, p.id));
      }),
  );

  server.registerTool(
    'create_milestone',
    {
      title: 'Create a milestone',
      description: 'Adds a dated milestone to a project. output names the output tag it works toward, such as Paper for a submission or Album for a release.',
      inputSchema: {
        project: projectRef,
        title: z.string().min(1).max(200),
        date: dateStr,
        notes: z.string().max(10_000).optional(),
        output: z.string().optional().describe('Name of the output tag this milestone works toward, such as Paper'),
      },
      annotations: CREATE,
    },
    ({ project, output, ...body }) =>
      run(async () => {
        const d = await o.data();
        const p = findProject(d, project);
        const tagId = output ? findTag(d, output).id : undefined;
        const { id } = await o.call<{ id: string }>('POST', `/projects/${p.id}/milestones`, { ...body, tagId });
        const fresh = await o.data();
        return { project: p.title, url: o.url(p.id), milestone: milestoneView(fresh, fresh.milestones.find((m) => m.id === id)!) };
      }),
  );

  server.registerTool(
    'update_milestone',
    {
      title: 'Update a milestone',
      description: 'Changes a milestone\'s title, date, notes or output, or marks it done. Use the milestone id from get_project or search.',
      inputSchema: {
        milestoneId: z.string().min(1),
        title: z.string().min(1).max(200).optional(),
        date: dateStr.optional(),
        notes: z.string().max(10_000).optional(),
        done: z.boolean().optional(),
        output: z.string().nullable().optional().describe('Output tag name, or null to clear it'),
      },
      annotations: UPDATE,
    },
    ({ milestoneId, output, ...patch }) =>
      run(async () => {
        const d = await o.data();
        const body: Record<string, unknown> = { ...patch };
        if (output !== undefined) body.tagId = output === null ? null : findTag(d, output).id;
        await o.call('PATCH', `/milestones/${milestoneId}`, body);
        const fresh = await o.data();
        const m = fresh.milestones.find((x) => x.id === milestoneId)!;
        return { project: fresh.projects.find((p) => p.id === m.projectId)?.title, url: o.url(m.projectId), milestone: milestoneView(fresh, m) };
      }),
  );

  const todoFields = {
    title: z.string().min(1).max(200),
    notes: z.string().max(10_000).optional(),
    link: z.string().max(1000).optional().describe('A URL, such as a note or a Drive document'),
    dueDate: dateStr.nullable().optional().describe('YYYY-MM-DD, or null to clear it'),
    priority: z.enum(PRIORITIES).optional(),
    status: z.enum(TODO_STATUSES).optional(),
    assignee: z.string().nullable().optional().describe('Name or email of a project member, or null for nobody'),
    milestone: z.string().nullable().optional().describe('Id or title of a milestone in the same project, or null for none'),
    output: z.string().nullable().optional().describe('Name of the output tag this todo works toward, such as Paper, or null to clear it'),
  };

  /** Turns names into ids for a todo body: assignee among members, milestone within the project, output among tags. */
  function todoBody(d: Bootstrap, p: Project, args: { assignee?: string | null; milestone?: string | null; output?: string | null }) {
    const body: Record<string, unknown> = {};
    if (args.assignee !== undefined) body.assigneeId = args.assignee === null ? null : findUser(d, p, args.assignee);
    if (args.output !== undefined) body.tagId = args.output === null ? null : findTag(d, args.output).id;
    if (args.milestone !== undefined) {
      if (args.milestone === null) body.milestoneId = null;
      else {
        const needle = args.milestone.trim().toLowerCase();
        const m = d.milestones.find((x) => x.projectId === p.id && (x.id === args.milestone || x.title.toLowerCase() === needle));
        if (!m) throw new Error(`No milestone "${args.milestone}" in ${p.title}.`);
        body.milestoneId = m.id;
      }
    }
    return body;
  }

  server.registerTool(
    'create_todo',
    {
      title: 'Create a todo',
      description: 'Adds a todo to a project and returns it.',
      inputSchema: { project: projectRef, ...todoFields },
      annotations: CREATE,
    },
    ({ project, assignee, milestone, output, ...rest }) =>
      run(async () => {
        const d = await o.data();
        const p = findProject(d, project);
        const body = { ...rest, ...todoBody(d, p, { assignee, milestone, output }) };
        const { id } = await o.call<{ id: string }>('POST', `/projects/${p.id}/todos`, body);
        const fresh = await o.data();
        return { project: p.title, url: o.url(p.id), todo: todoView(fresh, fresh.todos.find((t) => t.id === id)!) };
      }),
  );

  server.registerTool(
    'update_todo',
    {
      title: 'Update a todo',
      description: 'Changes a todo\'s title, notes, link, due date, priority, status, assignee, milestone or output. Set status to done to complete it.',
      inputSchema: { todoId: z.string().min(1), ...todoFields, title: todoFields.title.optional() },
      annotations: UPDATE,
    },
    ({ todoId, assignee, milestone, output, ...rest }) =>
      run(async () => {
        const d = await o.data();
        const todo = d.todos.find((t) => t.id === todoId);
        if (!todo) throw new Error(`No todo with id ${todoId}.`);
        const p = findProject(d, todo.projectId);
        await o.call('PATCH', `/todos/${todoId}`, { ...rest, ...todoBody(d, p, { assignee, milestone, output }) });
        const fresh = await o.data();
        return { project: p.title, url: o.url(p.id), todo: todoView(fresh, fresh.todos.find((t) => t.id === todoId)!) };
      }),
  );

  server.registerTool(
    'recent_changes',
    {
      title: 'Recent changes',
      description:
        'Lists recorded changes to projects, milestones and todos, newest first, with who made them, whether through the app or a connector, and whether they were undone. Use the ids with undo_change.',
      inputSchema: {
        project: z.string().optional().describe('Only changes to this project (id or title)'),
        source: z.enum(['all', 'connector', 'app']).optional().describe('all (default), connector or app'),
        limit: z.number().int().min(1).max(200).optional().describe('How many (default 20)'),
      },
      annotations: READ,
    },
    ({ project, source = 'all', limit = 20 }) =>
      run(async () => {
        const q = new URLSearchParams({ limit: String(limit) });
        if (source !== 'all') q.set('source', source);
        if (project) q.set('project', findProject(await o.data(), project).id);
        const { items } = await o.call<{ items: HistoryItem[] }>('GET', `/history?${q}`);
        return items.map((h) =>
          compact({
            id: h.id,
            when: h.createdAt,
            who: h.userName,
            via: h.source === 'connector' ? h.client ?? 'connector' : 'app',
            summary: h.summary,
            project: h.projectTitle,
            undone: h.undoneAt ? true : undefined,
          }),
        );
      }),
  );

  server.registerTool(
    'undo_change',
    {
      title: 'Undo a change',
      description:
        'Puts a project, milestone or todo back in the state it had before a recorded change: an edit is reverted, a created item is removed, a deleted item comes back. The undo is recorded too. If the item changed again later, the call fails unless force is true, since those later changes would be overwritten.',
      inputSchema: {
        changeId: z.string().min(1).describe('Id from recent_changes'),
        force: z.boolean().optional().describe('Undo even though the item changed again afterwards'),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    ({ changeId, force }) => run(() => o.call('POST', `/history/${encodeURIComponent(changeId)}/undo${force ? '?force=1' : ''}`)),
  );

  return server;
}
