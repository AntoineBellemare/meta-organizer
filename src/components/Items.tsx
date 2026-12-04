import { ArrowUp, ChevronDown, ChevronRight, ExternalLink, Flag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { PRIORITIES, TODO_STATUSES, type Bootstrap, type Milestone, type Todo } from '../../shared/types';
import { api, useAct } from '../lib/api';
import { fmtDate, relDue, todayIso } from '../lib/dates';
import { colorVar, outputOf, projectColor, type Model } from '../lib/model';
import { ReminderButton } from './ReminderButton';
import { Avatar, CommitDate, CommitInput, CommitTextarea, LateBadge, TagMark } from './ui';

const patchTodo = (id: string, patch: Partial<Todo>) => (d: Bootstrap): Bootstrap => ({
  ...d,
  todos: d.todos.map((t) => (t.id === id ? { ...t, ...patch } : t)),
});
const patchMilestone = (id: string, patch: Partial<Milestone>) => (d: Bootstrap): Bootstrap => ({
  ...d,
  milestones: d.milestones.map((m) => (m.id === id ? { ...m, ...patch } : m)),
});

function ProjectLink({ model, projectId }: { model: Model; projectId: string }) {
  const project = model.projectById.get(projectId);
  if (!project) return null;
  return (
    <Link to={`/projects/${projectId}`} className="chip" style={{ textDecoration: 'none' }} title={project.title}>
      <span className="dot" style={{ background: colorVar(projectColor(model, project)) }} />
      <span className="chip-text" style={{ maxWidth: 140 }}>{project.title}</span>
    </Link>
  );
}

/**
 * Picks the output a milestone or todo works toward, or none. The project's own outputs come
 * first, then the other tags of each output group.
 */
export function OutputSelect({
  model,
  projectId,
  value,
  onChange,
  empty = 'None',
}: {
  model: Model;
  projectId: string;
  value: string | null;
  onChange: (tagId: string | null) => void;
  empty?: string;
}) {
  const project = model.projectById.get(projectId);
  const groups = model.groups.filter((g) => g.marker === 'icon' && g.badge === 'square');
  const mine = groups.flatMap((g) => g.tags.filter((t) => project?.tagIds.includes(t.id)));
  const mineIds = new Set(mine.map((t) => t.id));
  const option = (t: { id: string; name: string }) => (
    <option key={t.id} value={t.id}>
      {t.name}
    </option>
  );
  return (
    <select className="select" aria-label="Output" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{empty}</option>
      {mine.length > 0 && <optgroup label="This project">{mine.map(option)}</optgroup>}
      {groups.map((g) => {
        const rest = g.tags.filter((t) => !mineIds.has(t.id));
        return rest.length ? (
          <optgroup key={g.id} label={mine.length ? `Other ${g.name.toLowerCase()}` : g.name}>
            {rest.map(option)}
          </optgroup>
        ) : null;
      })}
    </select>
  );
}

function DueLabel({ date, done }: { date: string | null; done: boolean }) {
  if (!date) return null;
  const today = todayIso();
  if (done) return <span className="when">{fmtDate(date, date.slice(0, 4) !== today.slice(0, 4))}</span>;
  const text = relDue(date, today);
  if (date < today) return <span className="when"><LateBadge text={text} /></span>;
  return <span className="when">{text}</span>;
}

export function TodoRow({ todo, model, showProject = false }: { todo: Todo; model: Model; showProject?: boolean }) {
  const act = useAct();
  const [open, setOpen] = useState(false);
  const project = model.projectById.get(todo.projectId);
  const canEdit = project?.myRole !== 'viewer';
  const done = todo.status === 'done';
  const members = project?.members.map((m) => model.userById.get(m.userId)).filter(Boolean) ?? [];
  const milestones = model.milestonesByProject.get(todo.projectId) ?? [];
  const output = outputOf(model, todo);
  const update = (patch: Parameters<typeof api.updateTodo>[1]) =>
    act(() => api.updateTodo(todo.id, patch), patchTodo(todo.id, patch as Partial<Todo>));

  return (
    <>
      <div className={`list-row item-row ${done ? 'done' : ''}`}>
        <input
          type="checkbox"
          className="check"
          checked={done}
          disabled={!canEdit}
          aria-label={done ? `Reopen ${todo.title}` : `Complete ${todo.title}`}
          onChange={(e) => update({ status: e.target.checked ? 'done' : 'todo' })}
        />
        {output && <TagMark tag={output} model={model} />}
        <span className="title" title={todo.title}>
          {output && <span className="sr-only">{output.name}: </span>}
          {todo.title}
          {todo.status === 'doing' && <span className="muted small"> · in progress</span>}
        </span>
        {todo.priority === 'high' && !done && (
          <span title="High priority" className="row" style={{ gap: 2, color: 'var(--text-2)' }}>
            <ArrowUp size={13} aria-hidden />
            <span className="sr-only">High priority</span>
          </span>
        )}
        {todo.link && (
          <a href={todo.link} target="_blank" rel="noreferrer" className="icon-btn" aria-label="Open link">
            <ExternalLink size={14} />
          </a>
        )}
        <span className="row-meta">
          {showProject && <ProjectLink model={model} projectId={todo.projectId} />}
          <DueLabel date={todo.dueDate} done={done} />
          {todo.assigneeId && <Avatar user={model.userById.get(todo.assigneeId)} size={22} />}
          <span className="row-meta-gap" />
          <ReminderButton projectId={todo.projectId} todoId={todo.id} date={todo.dueDate} reminders={model.data.reminders} />
          {canEdit && (
            <button className="icon-btn" aria-expanded={open} aria-label="Edit todo" onClick={() => setOpen((o) => !o)}>
              {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
          )}
        </span>
      </div>
      {open && canEdit && (
        <div className="editor">
          <label className="field wide">
            <span>Title</span>
            <CommitInput value={todo.title} onCommit={(title) => title.trim() && update({ title })} />
          </label>
          <label className="field">
            <span>Due</span>
            <CommitDate value={todo.dueDate} onCommit={(dueDate) => update({ dueDate })} />
          </label>
          <label className="field">
            <span>Status</span>
            <select className="select" value={todo.status} onChange={(e) => update({ status: e.target.value as Todo['status'] })}>
              {TODO_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s === 'todo' ? 'To do' : s === 'doing' ? 'In progress' : 'Done'}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Priority</span>
            <select className="select" value={todo.priority} onChange={(e) => update({ priority: e.target.value as Todo['priority'] })}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p[0].toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Assignee</span>
            <select
              className="select"
              value={todo.assigneeId ?? ''}
              onChange={(e) => update({ assigneeId: e.target.value || null })}
            >
              <option value="">Unassigned</option>
              {members.map((u) => (
                <option key={u!.id} value={u!.id}>
                  {u!.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Milestone</span>
            <select
              className="select"
              value={todo.milestoneId ?? ''}
              onChange={(e) => update({ milestoneId: e.target.value || null })}
            >
              <option value="">None</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Output</span>
            <OutputSelect model={model} projectId={todo.projectId} value={todo.tagId} onChange={(tagId) => update({ tagId })} />
          </label>
          <label className="field wide">
            <span>Link</span>
            <CommitInput value={todo.link} placeholder="https://" onCommit={(link) => update({ link })} />
          </label>
          <label className="field wide">
            <span>Notes</span>
            <CommitTextarea value={todo.notes} onCommit={(notes) => update({ notes })} />
          </label>
          <div className="wide row">
            <span className="spacer" />
            <button
              className="btn btn-ghost btn-danger"
              onClick={() => {
                if (confirm(`Delete "${todo.title}"?`)) act(() => api.deleteTodo(todo.id));
              }}
            >
              <Trash2 size={14} /> Delete todo
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function MilestoneRow({ milestone, model, showProject = false }: { milestone: Milestone; model: Model; showProject?: boolean }) {
  const act = useAct();
  const [open, setOpen] = useState(false);
  const project = model.projectById.get(milestone.projectId);
  const canEdit = project?.myRole !== 'viewer';
  const done = Boolean(milestone.doneAt);
  const linked = (model.todosByProject.get(milestone.projectId) ?? []).filter((t) => t.milestoneId === milestone.id);
  const linkedDone = linked.filter((t) => t.status === 'done').length;
  const output = outputOf(model, milestone);

  return (
    <>
      <div className={`list-row item-row ${done ? 'done' : ''}`}>
        <input
          type="checkbox"
          className="check"
          checked={done}
          disabled={!canEdit}
          aria-label={done ? `Reopen ${milestone.title}` : `Mark ${milestone.title} reached`}
          onChange={(e) => {
            // Read the box now. act awaits before it writes, and by then React has put the
            // controlled checkbox back to its old state, so a later read sends the wrong value.
            const reached = e.target.checked;
            act(
              () => api.updateMilestone(milestone.id, { done: reached }),
              patchMilestone(milestone.id, { doneAt: reached ? new Date().toISOString() : null }),
            );
          }}
        />
        {output ? (
          <TagMark tag={output} model={model} />
        ) : (
          <Flag size={14} aria-hidden style={{ flex: 'none', color: 'var(--text-2)' }} />
        )}
        <span className="title" title={milestone.title}>
          {output && <span className="sr-only">{output.name}: </span>}
          {milestone.title}
          {linked.length > 0 && (
            <span className="muted small">
              {' '}
              · {linkedDone}/{linked.length} todos
            </span>
          )}
        </span>
        <span className="row-meta">
          {showProject && <ProjectLink model={model} projectId={milestone.projectId} />}
          <DueLabel date={milestone.date} done={done} />
          <span className="row-meta-gap" />
          <ReminderButton
            projectId={milestone.projectId}
            milestoneId={milestone.id}
            date={milestone.date}
            reminders={model.data.reminders}
          />
          {canEdit && (
            <button className="icon-btn" aria-expanded={open} aria-label="Edit milestone" onClick={() => setOpen((o) => !o)}>
              {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
          )}
        </span>
      </div>
      {open && canEdit && (
        <div className="editor">
          <label className="field wide">
            <span>Title</span>
            <CommitInput
              value={milestone.title}
              onCommit={(title) => title.trim() && act(() => api.updateMilestone(milestone.id, { title }))}
            />
          </label>
          <label className="field">
            <span>Date</span>
            <CommitDate
              value={milestone.date}
              required
              onCommit={(date) => date && act(() => api.updateMilestone(milestone.id, { date }), patchMilestone(milestone.id, { date }))}
            />
          </label>
          <label className="field">
            <span>Output</span>
            <OutputSelect
              model={model}
              projectId={milestone.projectId}
              value={milestone.tagId}
              onChange={(tagId) => act(() => api.updateMilestone(milestone.id, { tagId }), patchMilestone(milestone.id, { tagId }))}
            />
          </label>
          <label className="field wide">
            <span>Notes</span>
            <CommitTextarea value={milestone.notes} onCommit={(notes) => act(() => api.updateMilestone(milestone.id, { notes }))} />
          </label>
          <div className="wide row">
            <span className="spacer" />
            <button
              className="btn btn-ghost btn-danger"
              onClick={() => {
                if (confirm(`Delete milestone "${milestone.title}"? Its todos stay in the project.`)) {
                  act(() => api.deleteMilestone(milestone.id));
                }
              }}
            >
              <Trash2 size={14} /> Delete milestone
            </button>
          </div>
        </div>
      )}
    </>
  );
}
