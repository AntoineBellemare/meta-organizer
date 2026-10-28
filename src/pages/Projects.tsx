import { CalendarRange, Flag, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PROJECT_STATUSES, type Project } from '../../shared/types';
import { FilterBar } from '../components/FilterBar';
import { Avatar, Empty, Meter, StatusPill, TagChip, TagMark } from '../components/ui';
import { api, useAct } from '../lib/api';
import { dayNum, fmtDate, fmtRange, todayIso } from '../lib/dates';
import { useFilters } from '../lib/filters';
import { colorVar, filterProjects, isShared, nextMilestone, progress, projectColor, STATUS_LABEL, type Model } from '../lib/model';
import { useStoredState } from '../viz/useWidth';

type Sort = 'start' | 'end' | 'title' | 'updated';

function sortProjects(projects: Project[], sort: Sort) {
  const byDate = (a: string | null, b: string | null) => (a ?? '9999').localeCompare(b ?? '9999');
  return [...projects].sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title);
    if (sort === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
    if (sort === 'end') return byDate(a.endDate, b.endDate);
    return byDate(a.startDate, b.startDate);
  });
}

export function Projects({ model }: { model: Model }) {
  const filters = useFilters();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useStoredState<Sort>('organizer.projects.sort', 'start');
  const creating = params.get('new') === '1';
  const projects = sortProjects(filterProjects(model, filters), sort);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p>
            {projects.length} of {model.data.projects.length} projects
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setParams(creating ? {} : { new: '1' })}>
          <Plus size={15} /> New project
        </button>
      </div>
      {creating && <NewProject model={model} onDone={() => setParams({})} />}
      <div className="row">
        <FilterBar model={model} />
        <span className="spacer" />
        <select className="select" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="start">Sort by start</option>
          <option value="end">Sort by end</option>
          <option value="title">Sort by title</option>
          <option value="updated">Recently updated</option>
        </select>
      </div>
      {projects.length === 0 ? (
        <div className="card">
          <Empty>No projects match these filters.</Empty>
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} model={model} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectCard({ project: p, model }: { project: Project; model: Model }) {
  const prog = progress(model, p.id);
  const next = nextMilestone(model, p.id);
  const today = todayIso();
  let elapsed: number | null = null;
  if (p.startDate && p.endDate && p.endDate > p.startDate) {
    elapsed = Math.min(1, Math.max(0, (dayNum(today) - dayNum(p.startDate)) / (dayNum(p.endDate) - dayNum(p.startDate))));
  }
  const tags = model.groups.flatMap((g) => g.tags.filter((t) => p.tagIds.includes(t.id)));
  const color = colorVar(projectColor(model, p));

  return (
    <Link to={`/projects/${p.id}`} className="card project-card" style={{ color: 'inherit' }} aria-label={p.title}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <span className="dot" style={{ background: color, width: 10, height: 10 }} />
        <h3 style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15 }}>
          {p.title}
        </h3>
        <StatusPill status={p.status} />
      </div>
      <p className="summary">{p.summary || <span className="muted">No summary yet</span>}</p>
      <div className="stack" style={{ gap: 6 }}>
        <div className="row small secondary">
          <CalendarRange size={13} aria-hidden />
          {fmtRange(p.startDate, p.endDate)}
          {elapsed !== null && <span className="muted">· {Math.round(elapsed * 100)}% of time elapsed</span>}
        </div>
        {elapsed !== null && (
          <div className="span-track" aria-hidden>
            <div className="elapsed" style={{ width: `${elapsed * 100}%`, background: color }} />
          </div>
        )}
      </div>
      {tags.length > 0 && (
        <div className="row" style={{ gap: 4 }}>
          {tags.map((t) => (
            <TagChip key={t.id} tag={t} model={model} />
          ))}
        </div>
      )}
      {next && (
        <div className="row small secondary">
          <Flag size={13} aria-hidden /> Next: {next.title}, {fmtDate(next.date)}
        </div>
      )}
      <div className="card-foot">
        {prog.total > 0 ? (
          <>
            <div style={{ flex: 1 }}>
              <Meter value={prog.done} total={prog.total} label="Todos done" />
            </div>
            <span className="nums">
              {prog.done}/{prog.total} todos
            </span>
          </>
        ) : (
          <span className="muted" style={{ flex: 1 }}>
            No todos yet
          </span>
        )}
        {isShared(p) && (
          <span className="avatars" title="Shared">
            <Users size={13} aria-hidden style={{ marginRight: 6, alignSelf: 'center' }} />
            {p.members.map((m) => (
              <Avatar key={m.userId} user={model.userById.get(m.userId)} size={20} />
            ))}
          </span>
        )}
      </div>
    </Link>
  );
}

function NewProject({ model, onDone }: { model: Model; onDone: () => void }) {
  const act = useAct();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<Project['status']>('active');
  const [start, setStart] = useState(todayIso());
  const [end, setEnd] = useState('');
  const [tagIds, setTagIds] = useState<string[]>([]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await act(() =>
      api.createProject({ title: title.trim(), status, startDate: start || null, endDate: end || null, tagIds }),
    );
    if (res) {
      onDone();
      navigate(`/projects/${res.id}`);
    }
  };

  return (
    <form className="card stack" style={{ gap: 12 }} onSubmit={submit}>
      <input className="input" placeholder="Project title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      <div className="row">
        <label className="field">
          <span>Status</span>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value as Project['status'])}>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Start</span>
          <input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          <span>End</span>
          <input type="date" className="input" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {model.groups.map((g) => (
        <div key={g.id} className="row" style={{ gap: 4 }}>
          <span className="small secondary" style={{ width: 72 }}>
            {g.name}
          </span>
          {g.tags.map((t) => {
            const on = tagIds.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                className="chip"
                aria-pressed={on}
                onClick={() => setTagIds(on ? tagIds.filter((id) => id !== t.id) : [...tagIds, t.id])}
              >
                <TagMark tag={t} model={model} />
                {t.name}
              </button>
            );
          })}
        </div>
      ))}
      <div className="row">
        <span className="spacer" />
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
          Create project
        </button>
      </div>
    </form>
  );
}
