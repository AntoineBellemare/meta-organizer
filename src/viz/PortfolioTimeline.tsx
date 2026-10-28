import { useNavigate } from 'react-router';
import type { CSSProperties } from 'react';
import { PROJECT_STATUSES, type Project } from '../../shared/types';
import { StatusPill, TagMark } from '../components/ui';
import { useTooltip } from '../components/Tooltip';
import { addDays, addMonths, dayNum, fmtDate, fmtMonth, fmtRange, startOfMonth, todayIso } from '../lib/dates';
import type { Filters } from '../lib/filters';
import { colorVar, milestoneOutput, nextMilestone, progress, projectColor, projectTagsIn, STATUS_LABEL, type Model } from '../lib/model';
import { useStoredState, useWidth } from './useWidth';

interface Lane {
  key: string;
  label: React.ReactNode;
  projects: Project[];
}

function windowFor(range: Filters['range'], today: string, projects: Project[]): [string, string] {
  const month = startOfMonth(today);
  if (range === '6m') return [addMonths(month, -1), addMonths(month, 5)];
  if (range === '24m') return [addMonths(month, -6), addMonths(month, 18)];
  if (range === 'all' && projects.length) {
    const starts = projects.map((p) => p.startDate!).sort();
    const ends = projects.map((p) => p.endDate ?? p.startDate!).concat(today).sort();
    return [startOfMonth(starts[0]), addMonths(startOfMonth(ends[ends.length - 1]), 1)];
  }
  return [addMonths(month, -3), addMonths(month, 9)];
}

/**
 * Gantt-style portfolio: one bar per project, lanes by a tag group or status,
 * bar color from the color tag group, milestones as diamonds.
 */
export function PortfolioTimeline({ model, projects, range }: { model: Model; projects: Project[]; range: Filters['range'] }) {
  const navigate = useNavigate();
  const { bind, element: tooltip } = useTooltip();
  const [ref, width] = useWidth<HTMLDivElement>();
  // Default view: icon tags as lanes, color tags as bar color.
  const iconGroup = model.groups.find((g) => g.marker === 'icon');
  const [laneBy, setLaneBy] = useStoredState('organizer.timeline.lanes', iconGroup?.id ?? 'status');
  const laneGroup = model.groups.find((g) => g.id === laneBy);
  const colorGroup = model.colorGroup;

  const today = todayIso();
  const dated = projects.filter((p) => p.startDate);
  const [from, to] = windowFor(range, today, dated);
  const span = dayNum(to) - dayNum(from);
  const pct = (iso: string) => ((dayNum(iso) - dayNum(from)) / span) * 100;
  const endOf = (p: Project) => p.endDate ?? [addDays(p.startDate!, 30), today].sort()[1];
  const visible = dated.filter((p) => endOf(p) >= from && p.startDate! < to).sort((a, b) => a.startDate!.localeCompare(b.startDate!));

  // Month ticks, thinned so labels (some carry a year) keep ~60px apart.
  const months: string[] = [];
  for (let m = startOfMonth(from); m < to; m = addMonths(m, 1)) if (m >= from) months.push(m);
  const labelW = width < 700 ? 116 : 200;
  const pxPerMonth = (width - labelW) / Math.max(months.length, 1);
  const step = [1, 2, 3, 6, 12].find((s) => s * pxPerMonth >= 60) ?? 12;

  // Lanes. A project with two tags in the lane group appears in both lanes.
  let lanes: Lane[];
  if (laneBy === 'status') {
    lanes = PROJECT_STATUSES.map((s) => ({
      key: s,
      label: <StatusPill status={s} />,
      projects: visible.filter((p) => p.status === s),
    }));
  } else if (laneGroup) {
    lanes = laneGroup.tags.map((tag) => ({
      key: tag.id,
      label: (
        <>
          <TagMark tag={tag} model={model} />
          {tag.name}
        </>
      ),
      projects: visible.filter((p) => p.tagIds.includes(tag.id)),
    }));
    lanes.push({
      key: 'none',
      label: <span className="muted">No {laneGroup.name.toLowerCase()}</span>,
      projects: visible.filter((p) => projectTagsIn(model, p, laneGroup.id).length === 0),
    });
  } else {
    lanes = [{ key: 'all', label: null, projects: visible }];
  }
  lanes = lanes.filter((l) => l.projects.length > 0);

  const legend = colorGroup
    ? colorGroup.tags.filter((t) => visible.some((p) => projectTagsIn(model, p, colorGroup.id)[0]?.id === t.id))
    : [];
  const hasUntagged = colorGroup ? visible.some((p) => projectTagsIn(model, p, colorGroup.id).length === 0) : false;
  // Outputs drawn as milestone badges in this window, in tag order.
  const deliverables = model.data.tags.filter((t) =>
    visible.some((p) =>
      (model.milestonesByProject.get(p.id) ?? []).some((m) => m.date >= from && m.date < to && milestoneOutput(model, m)?.id === t.id),
    ),
  );

  const barTip = (p: Project) => {
    const prog = progress(model, p.id);
    const next = nextMilestone(model, p.id);
    const tagNames = p.tagIds.map((id) => model.tagById.get(id)?.name).filter(Boolean);
    return (
      <>
        <strong>{p.title}</strong>
        <div>
          {fmtRange(p.startDate, p.endDate)} · {STATUS_LABEL[p.status]}
        </div>
        {prog.total > 0 && (
          <div>
            {prog.done} of {prog.total} todos done
          </div>
        )}
        {next && (
          <div>
            Next: {next.title}, {fmtDate(next.date)}
          </div>
        )}
        {tagNames.length > 0 && <div>{tagNames.join(', ')}</div>}
      </>
    );
  };

  const barStyle = (p: Project): CSSProperties => {
    const start = Math.max(0, pct(p.startDate!));
    const end = Math.min(100, pct(endOf(p)));
    const color = colorVar(projectColor(model, p));
    const style: CSSProperties = { left: `${start}%`, width: `${Math.max(end - start, 0.8)}%`, background: color };
    if (!p.endDate) style.background = `linear-gradient(90deg, ${color} 55%, color-mix(in oklab, ${color} 15%, transparent))`;
    if (p.status === 'idea') {
      style.background = `color-mix(in oklab, ${color} 18%, var(--surface))`;
      style.boxShadow = `inset 0 0 0 1.5px ${color}`;
    }
    if (p.status === 'done' || p.status === 'archived') style.opacity = 0.45;
    return style;
  };

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Portfolio timeline</h2>
          <div className="sub">
            {visible.length} projects in view
            {projects.length - dated.length > 0 && ` · ${projects.length - dated.length} without dates`}
          </div>
        </div>
        <div className="row">
          <label className="row small secondary">
            Lanes
            <select className="select" value={laneBy} onChange={(e) => setLaneBy(e.target.value)}>
              <option value="none">None</option>
              <option value="status">Status</option>
              {model.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {(legend.length > 0 || hasUntagged || deliverables.length > 0) && (
        <div className="legend" style={{ marginBottom: 10 }} aria-label="Color legend">
          {legend.map((t) => (
            <span key={t.id}>
              <span className="swatch" style={{ background: colorVar(t.color) }} />
              {t.name}
            </span>
          ))}
          {hasUntagged && (
            <span>
              <span className="swatch" style={{ background: colorVar('neutral') }} />
              No {colorGroup!.name.toLowerCase()}
            </span>
          )}
          {deliverables.map((t) => (
            <span key={t.id}>
              <TagMark tag={t} model={model} />
              {t.name}
            </span>
          ))}
          <span className="muted">Outlined bar = idea · faded end = no end date</span>
        </div>
      )}

      <div className="tl" ref={ref} style={{ '--label-w': `${labelW}px` } as CSSProperties}>
        {visible.length === 0 ? (
          <div className="empty">No dated projects in this range.</div>
        ) : (
          <>
            <div className="tl-axis" aria-hidden>
              {months.map((m, i) =>
                i % step === 0 ? (
                  <span key={m} style={{ left: `${pct(m)}%` }}>
                    {fmtMonth(m, i === 0 || m.endsWith('-01-01'))}
                  </span>
                ) : null,
              )}
            </div>
            <div className="tl-body">
              <div className="tl-overlay" aria-hidden>
                {months.map((m) => (
                  <div key={m} className="tl-grid" style={{ left: `${pct(m)}%` }} />
                ))}
                {today >= from && today < to && (
                  <div className="tl-today" style={{ left: `${pct(today)}%` }}>
                    <span>Today</span>
                  </div>
                )}
              </div>
              {lanes.map((lane) => (
                <div key={lane.key} role="group" aria-label={typeof lane.label === 'string' ? lane.label : undefined}>
                  {lane.label && <div className="tl-lane">{lane.label}</div>}
                  {lane.projects.map((p) => (
                    <div className="tl-row" key={`${lane.key}-${p.id}`}>
                      <a
                        className="tl-label"
                        href={`/projects/${p.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`/projects/${p.id}`);
                        }}
                      >
                        {p.title}
                      </a>
                      <div className="tl-track">
                        <button
                          type="button"
                          className={`tl-bar ${pct(p.startDate!) < 0 ? 'clip-start' : ''} ${pct(endOf(p)) > 100 ? 'clip-end' : ''}`}
                          style={barStyle(p)}
                          aria-label={`${p.title}, ${fmtRange(p.startDate, p.endDate)}`}
                          onClick={() => navigate(`/projects/${p.id}`)}
                          {...bind(barTip(p))}
                        />
                        {(model.milestonesByProject.get(p.id) ?? [])
                          .filter((m) => m.date >= from && m.date < to)
                          .map((m) => {
                            const output = milestoneOutput(model, m);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                className={`tl-ms ${m.doneAt ? 'done' : ''} ${output ? 'has-badge' : ''}`}
                                style={{ left: `${pct(m.date)}%` }}
                                aria-label={`Milestone ${m.title}${output ? `, ${output.name}` : ''}, ${fmtDate(m.date, true)}`}
                                onClick={() => navigate(`/projects/${p.id}`)}
                                {...bind(
                                  <>
                                    <strong>{m.title}</strong>
                                    <div>
                                      {fmtDate(m.date, true)} · {m.doneAt ? 'Reached' : 'Upcoming'}
                                    </div>
                                    {output && <div>Delivers {output.name}</div>}
                                    <div>{p.title}</div>
                                  </>,
                                )}
                              >
                                {output && <TagMark tag={output} model={model} />}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      {tooltip}
    </section>
  );
}
