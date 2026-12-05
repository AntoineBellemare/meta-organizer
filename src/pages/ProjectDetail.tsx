import { ArrowLeft, ExternalLink, History as HistoryIcon, LogOut, Plus, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { PROJECT_STATUSES, type Bootstrap, type Project } from '../../shared/types';
import { MilestoneRow, OutputSelect, TodoRow } from '../components/Items';
import { ReminderButton } from '../components/ReminderButton';
import { useTooltip } from '../components/Tooltip';
import { Avatar, CommitDate, CommitInput, CommitTextarea, Empty, Meter, TagMark } from '../components/ui';
import { api, useAct } from '../lib/api';
import { dayNum, fmtDate, relDue, todayIso } from '../lib/dates';
import { colorVar, outputOf, progress, projectColor, STATUS_LABEL, type Model } from '../lib/model';
import { itemState, MilestoneMark } from '../viz/marks';

const patchProject = (id: string, patch: Partial<Project>) => (d: Bootstrap): Bootstrap => ({
  ...d,
  projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
});

export function ProjectDetail({ model }: { model: Model }) {
  const { id = '' } = useParams();
  const project = model.projectById.get(id);
  if (!project) {
    return (
      <div className="page">
        <Link to="/projects" className="row secondary">
          <ArrowLeft size={14} /> Projects
        </Link>
        <div className="card">
          <Empty>This project does not exist, or it is not shared with you.</Empty>
        </div>
      </div>
    );
  }
  return <ProjectView key={project.id} project={project} model={model} />;
}

function ProjectView({ project: p, model }: { project: Project; model: Model }) {
  const act = useAct();
  const canEdit = p.myRole !== 'viewer';
  const update = (patch: Parameters<typeof api.updateProject>[1]) =>
    act(() => api.updateProject(p.id, patch), patchProject(p.id, patch as Partial<Project>));
  const prog = progress(model, p.id);

  return (
    <div className="page">
      <Link to="/projects" className="row secondary small" style={{ textDecoration: 'none' }}>
        <ArrowLeft size={14} /> Projects
      </Link>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
        <span className="dot" style={{ background: colorVar(projectColor(model, p)), width: 12, height: 12 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {canEdit ? (
            <CommitInput
              className="input-bare title-input"
              value={p.title}
              aria-label="Project title"
              onCommit={(title) => title.trim() && update({ title: title.trim() })}
            />
          ) : (
            <h1>{p.title}</h1>
          )}
        </div>
        <ReminderButton projectId={p.id} date={p.endDate} reminders={model.data.reminders} />
        <Link to={`/history?project=${p.id}`} className="icon-btn" title="Change history" aria-label="Change history">
          <HistoryIcon size={16} />
        </Link>
      </div>
      {prog.total > 0 && (
        <div className="row small secondary" style={{ flexWrap: 'nowrap' }}>
          <div style={{ width: 160 }}>
            <Meter value={prog.done} total={prog.total} label="Todos done" />
          </div>
          {prog.done} of {prog.total} todos done
        </div>
      )}

      <div className="grid-3-1">
        <div className="stack" style={{ gap: 20 }}>
          <section className="card">
            <h2 style={{ marginBottom: 8 }}>Summary</h2>
            {canEdit ? (
              <CommitTextarea value={p.summary} placeholder="What is this project, and what does done look like?" onCommit={(summary) => update({ summary })} />
            ) : (
              <p className="secondary">{p.summary || 'No summary.'}</p>
            )}
          </section>
          <Milestones project={p} model={model} canEdit={canEdit} />
          <Todos project={p} model={model} canEdit={canEdit} />
        </div>

        <div className="stack" style={{ gap: 20 }}>
          <section className="card stack" style={{ gap: 10 }}>
            <h2>Details</h2>
            <label className="field">
              <span>Status</span>
              <select
                className="select"
                value={p.status}
                disabled={!canEdit}
                onChange={(e) => update({ status: e.target.value as Project['status'] })}
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <label className="field" style={{ flex: 1 }}>
                <span>Start</span>
                <CommitDate disabled={!canEdit} value={p.startDate} onCommit={(startDate) => update({ startDate })} />
              </label>
              <label className="field" style={{ flex: 1 }}>
                <span>End</span>
                <CommitDate
                  disabled={!canEdit}
                  value={p.endDate}
                  min={p.startDate ?? undefined}
                  onCommit={(endDate) => update({ endDate })}
                />
              </label>
            </div>
            <label className="field">
              <span>Link</span>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <CommitInput
                  value={p.link}
                  placeholder="https://"
                  disabled={!canEdit}
                  style={{ flex: 1 }}
                  onCommit={(link) => update({ link })}
                />
                {p.link && (
                  <a className="icon-btn" href={p.link} target="_blank" rel="noreferrer" aria-label="Open link">
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>
            </label>
          </section>
          <TagsCard project={p} model={model} canEdit={canEdit} />
          <SharingCard project={p} model={model} />
        </div>
      </div>
    </div>
  );
}

function TagsCard({ project: p, model, canEdit }: { project: Project; model: Model; canEdit: boolean }) {
  const act = useAct();
  const toggle = (tagId: string) => {
    const tagIds = p.tagIds.includes(tagId) ? p.tagIds.filter((id) => id !== tagId) : [...p.tagIds, tagId];
    act(() => api.setProjectTags(p.id, tagIds), patchProject(p.id, { tagIds }));
  };
  return (
    <section className="card stack" style={{ gap: 12 }}>
      <div className="row">
        <h2>Tags</h2>
        <span className="spacer" />
        <Link to="/tags" className="small secondary">
          Edit tags
        </Link>
      </div>
      {model.groups.map((g) => (
        <div key={g.id} className="stack" style={{ gap: 6 }}>
          <span className="small secondary">{g.name}</span>
          <div className="row" style={{ gap: 4 }}>
            {g.tags.map((t) => (
              <button
                key={t.id}
                type="button"
                className="chip"
                aria-pressed={p.tagIds.includes(t.id)}
                disabled={!canEdit}
                onClick={() => toggle(t.id)}
              >
                <TagMark tag={t} model={model} />
                {t.name}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function SharingCard({ project: p, model }: { project: Project; model: Model }) {
  const act = useAct();
  const navigate = useNavigate();
  const meId = model.data.me.id;
  const isOwner = p.myRole === 'owner';
  const candidates = model.data.users.filter((u) => !p.members.some((m) => m.userId === u.id));
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');

  return (
    <section className="card stack" style={{ gap: 10 }}>
      <h2>People</h2>
      <div className="list">
        {p.members.map((m) => {
          const user = model.userById.get(m.userId);
          return (
            <div key={m.userId} className="list-row">
              <Avatar user={user} />
              <span className="title">
                {user?.name ?? 'Unknown'}
                {m.userId === meId && <span className="muted"> (you)</span>}
              </span>
              {isOwner && m.role !== 'owner' ? (
                <select
                  className="select"
                  value={m.role}
                  aria-label={`Role of ${user?.name}`}
                  onChange={(e) => act(() => api.shareProject(p.id, { userId: m.userId, role: e.target.value as 'editor' | 'viewer' }))}
                >
                  <option value="editor">Can edit</option>
                  <option value="viewer">Can view</option>
                </select>
              ) : (
                <span className="small secondary">{m.role === 'owner' ? 'Owner' : m.role === 'editor' ? 'Can edit' : 'Can view'}</span>
              )}
              {isOwner && m.role !== 'owner' && (
                <button
                  className="icon-btn"
                  aria-label={`Remove ${user?.name}`}
                  onClick={() => act(() => api.removeMember(p.id, m.userId))}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {isOwner && candidates.length > 0 && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (userId) act(() => api.shareProject(p.id, { userId, role })).then(() => setUserId(''));
          }}
        >
          <select className="select" style={{ flex: 1 }} value={userId} onChange={(e) => setUserId(e.target.value)} aria-label="Person">
            <option value="">Share with…</option>
            {candidates.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <select className="select" value={role} onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')} aria-label="Role">
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </select>
          <button className="btn" type="submit" disabled={!userId}>
            <UserPlus size={14} /> Share
          </button>
        </form>
      )}
      {isOwner && candidates.length === 0 && p.members.length === 1 && (
        <p className="small muted" style={{ margin: 0 }}>
          Other people appear here after their first sign-in.
        </p>
      )}
      <div className="row">
        {isOwner ? (
          <button
            className="btn btn-ghost btn-danger"
            onClick={async () => {
              if (!confirm(`Delete "${p.title}" with all its milestones and todos? This cannot be undone.`)) return;
              await act(() => api.deleteProject(p.id));
              navigate('/projects');
            }}
          >
            <Trash2 size={14} /> Delete project
          </button>
        ) : (
          <button
            className="btn btn-ghost"
            onClick={async () => {
              if (!confirm(`Leave "${p.title}"? The owner can share it with you again.`)) return;
              await act(() => api.removeMember(p.id, meId));
              navigate('/projects');
            }}
          >
            <LogOut size={14} /> Leave project
          </button>
        )}
      </div>
    </section>
  );
}

function Milestones({ project: p, model, canEdit }: { project: Project; model: Model; canEdit: boolean }) {
  const act = useAct();
  const { bind, element: tooltip } = useTooltip();
  const milestones = model.milestonesByProject.get(p.id) ?? [];
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [output, setOutput] = useState<string | null>(null);
  const today = todayIso();

  // The strip spans the milestones, today and the end date. A start years back would squeeze
  // every milestone into the strip's last pixels, so the start date stays out.
  const dates = [today, p.endDate, ...milestones.map((m) => m.date)].filter(Boolean) as string[];
  const lo = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
  const hi = dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null;
  const span = lo && hi ? Math.max(1, dayNum(hi) - dayNum(lo)) : 1;
  // A small margin keeps the first and last marks off the edges.
  const pct = (iso: string) => (lo ? 3 + ((dayNum(iso) - dayNum(lo)) / span) * 94 : 0);

  return (
    <section className="card">
      <div className="card-head">
        <h2>Milestones</h2>
      </div>
      {lo && hi && milestones.length > 0 && (
        <div className="ms-strip" aria-hidden>
          <div className="line" />
          {today > lo && <div className="elapsed" style={{ width: `${Math.min(100, pct(today))}%`, background: colorVar(projectColor(model, p)) }} />}
          {milestones.map((m) => {
            const output = outputOf(model, m);
            const state = itemState(m.date, Boolean(m.doneAt), today);
            return (
              <span
                key={m.id}
                className="ms-strip-mark"
                style={{ left: `${pct(m.date)}%` }}
                {...bind(
                  <>
                    <strong>{m.title}</strong>
                    <div>
                      {fmtDate(m.date, true)} · {state === 'done' ? 'Reached' : relDue(m.date, today)}
                    </div>
                    {output && <div>Output: {output.name}</div>}
                  </>,
                )}
              >
                <MilestoneMark state={state} color={projectColor(model, p)} output={output} />
              </span>
            );
          })}
          <span className="edge" style={{ left: 0 }}>
            {fmtDate(lo, true)}
          </span>
          <span className="edge" style={{ right: 0 }}>
            {fmtDate(hi, true)}
          </span>
        </div>
      )}
      <div className="list">
        {milestones.map((m) => (
          <MilestoneRow key={m.id} milestone={m} model={model} />
        ))}
        {milestones.length === 0 && <Empty>No milestones yet.</Empty>}
      </div>
      {canEdit && (
        <form
          className="row create-form"
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim() || !date) return;
            act(() => api.createMilestone(p.id, { title: title.trim(), date, tagId: output })).then((created) => {
              if (!created) return;
              setTitle('');
              setDate('');
              setOutput(null);
            });
          }}
        >
          <input className="input create-title" placeholder="New milestone" value={title} onChange={(e) => setTitle(e.target.value)} />
          <span className="row create-extras">
            <input type="date" className="input" aria-label="Milestone date" value={date} onChange={(e) => setDate(e.target.value)} />
            <OutputSelect model={model} projectId={p.id} value={output} onChange={setOutput} empty="No output" />
            <button className="btn" type="submit" disabled={!title.trim() || !date}>
              <Plus size={14} /> Add
            </button>
          </span>
        </form>
      )}
      {tooltip}
    </section>
  );
}

function Todos({ project: p, model, canEdit }: { project: Project; model: Model; canEdit: boolean }) {
  const act = useAct();
  // By due date, undated last. The sort is stable, so ties keep the order they were created in.
  const todos = [...(model.todosByProject.get(p.id) ?? [])].sort((a, b) =>
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
  );
  const [showDone, setShowDone] = useState(false);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [assignee, setAssignee] = useState(model.data.me.id);
  const [output, setOutput] = useState<string | null>(null);
  const open = todos.filter((t) => t.status !== 'done');
  const done = todos.filter((t) => t.status === 'done');
  const shared = p.members.length > 1;

  return (
    <section className="card">
      <div className="card-head">
        <h2>Todos</h2>
        {done.length > 0 && (
          <label className="row small secondary">
            <input type="checkbox" className="check" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
            Show {done.length} done
          </label>
        )}
      </div>
      {canEdit && (
        <form
          className="row create-form"
          style={{ marginBottom: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            act(() =>
              api.createTodo(p.id, {
                title: title.trim(),
                dueDate: due || null,
                assigneeId: shared ? assignee || null : model.data.me.id,
                tagId: output,
              }),
            ).then((created) => {
              if (!created) return;
              setTitle('');
              setDue('');
              setOutput(null);
            });
          }}
        >
          <input className="input create-title" placeholder="Add a todo" value={title} onChange={(e) => setTitle(e.target.value)} />
          <span className="row create-extras">
            <input type="date" className="input" aria-label="Due date" value={due} onChange={(e) => setDue(e.target.value)} />
            <OutputSelect model={model} projectId={p.id} value={output} onChange={setOutput} empty="No output" />
            {shared && (
              <select className="select" aria-label="Assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">Unassigned</option>
                {p.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {model.userById.get(m.userId)?.name}
                  </option>
                ))}
              </select>
            )}
            <button className="btn" type="submit" disabled={!title.trim()}>
              <Plus size={14} /> Add
            </button>
          </span>
        </form>
      )}
      <div className="list">
        {open.map((t) => (
          <TodoRow key={t.id} todo={t} model={model} />
        ))}
        {open.length === 0 && <Empty>Nothing open.</Empty>}
        {showDone && done.map((t) => <TodoRow key={t.id} todo={t} model={model} />)}
      </div>
    </section>
  );
}
