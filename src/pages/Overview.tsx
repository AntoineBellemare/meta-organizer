import { AlertCircle, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { FilterBar } from '../components/FilterBar';
import { MilestoneRow, TodoRow } from '../components/Items';
import { Empty } from '../components/ui';
import { addDays, todayIso } from '../lib/dates';
import { useFilters } from '../lib/filters';
import { filterProjects, type Model } from '../lib/model';
import { FacetMatrix } from '../viz/FacetMatrix';
import { PortfolioTimeline } from '../viz/PortfolioTimeline';
import { WorkloadChart } from '../viz/WorkloadChart';

export function Overview({ model }: { model: Model }) {
  const filters = useFilters();
  const projects = filterProjects(model, filters);
  const ids = new Set(projects.map((p) => p.id));
  const today = todayIso();
  const soon = addDays(today, 14);
  const meId = model.data.me.id;

  const myOpen = model.data.todos.filter(
    (t) => ids.has(t.projectId) && t.status !== 'done' && (t.assigneeId === meId || t.assigneeId === null),
  );
  const late = myOpen.filter((t) => t.dueDate && t.dueDate < today);
  const openMilestones = model.data.milestones.filter((m) => ids.has(m.projectId) && !m.doneAt);
  const next30 = openMilestones.filter((m) => m.date >= today && m.date <= addDays(today, 30));

  const upcoming = [
    ...openMilestones.filter((m) => m.date <= soon).map((m) => ({ date: m.date, kind: 'milestone' as const, item: m })),
    ...myOpen.filter((t) => t.dueDate && t.dueDate <= soon).map((t) => ({ date: t.dueDate!, kind: 'todo' as const, item: t })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p>
            {projects.length} projects in view, {model.data.projects.filter((p) => p.members.length > 1).length} shared
          </p>
        </div>
        <Link to="/projects?new=1" className="btn btn-primary">
          <Plus size={15} /> New project
        </Link>
      </div>

      <FilterBar model={model} showRange />

      <div className="stats">
        <div className="card stat">
          <div className="label">Active projects</div>
          <div className="value">{projects.filter((p) => p.status === 'active').length}</div>
        </div>
        <div className="card stat">
          <div className="label">Open todos, mine or unassigned</div>
          <div className="value">{myOpen.length}</div>
        </div>
        <div className="card stat">
          <div className="label">
            {late.length > 0 && <AlertCircle size={13} color="var(--critical)" aria-hidden />}
            Late todos
          </div>
          <div className="value">{late.length}</div>
        </div>
        <div className="card stat">
          <div className="label">Milestones in the next 30 days</div>
          <div className="value">{next30.length}</div>
        </div>
      </div>

      <PortfolioTimeline model={model} projects={projects} range={filters.range} />

      <div className="grid-2">
        <WorkloadChart model={model} projects={projects} />
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Next two weeks</h2>
              <div className="sub">Milestones and your todos, late ones first</div>
            </div>
            <Link to="/agenda" className="btn btn-ghost">
              Agenda
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <Empty>Nothing due in the next two weeks.</Empty>
          ) : (
            <div className="list">
              {upcoming.slice(0, 12).map((u) =>
                u.kind === 'todo' ? (
                  <TodoRow key={u.item.id} todo={u.item} model={model} showProject />
                ) : (
                  <MilestoneRow key={u.item.id} milestone={u.item} model={model} showProject />
                ),
              )}
            </div>
          )}
        </section>
      </div>

      <FacetMatrix model={model} projects={projects} />
    </div>
  );
}
