import { AlertCircle } from 'lucide-react';
import type { Milestone, Project, Todo } from '../../shared/types';
import { Segmented } from '../components/ui';
import { useTooltip } from '../components/Tooltip';
import { addDays, diffDays, fmtDate, startOfWeek, todayIso } from '../lib/dates';
import type { Model } from '../lib/model';
import { MilestoneMark } from './marks';
import { useStoredState, useWidth } from './useWidth';

const WEEKS = 12;
const PLOT_H = 140;
const TOP = 18;
const LEFT = 28;
const RIGHT = 4;
const AXIS_H = 22;
const MS_ROW = 20;

interface Bucket {
  key: string;
  label: string;
  late: boolean;
  todos: Todo[];
  milestones: Milestone[];
}

function niceMax(n: number) {
  if (n <= 4) return 4;
  const step = n <= 10 ? 2 : n <= 25 ? 5 : 10;
  return Math.ceil(n / step) * step;
}

/** Column with a 4px rounded data end and a square baseline. */
function columnPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Open todos due per week for the next 12 weeks, late ones in front, milestones underneath. */
export function WorkloadChart({ model, projects }: { model: Model; projects: Project[] }) {
  const { bind, element: tooltip } = useTooltip();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [who, setWho] = useStoredState<'me' | 'all'>('organizer.workload.who', 'me');
  const meId = model.data.me.id;
  const today = todayIso();
  const week0 = startOfWeek(today);
  const ids = new Set(projects.map((p) => p.id));

  const buckets: Bucket[] = [
    { key: 'late', label: 'Late', late: true, todos: [], milestones: [] },
    ...Array.from({ length: WEEKS }, (_, i) => {
      const start = addDays(week0, i * 7);
      return { key: start, label: fmtDate(start), late: false, todos: [], milestones: [] } as Bucket;
    }),
  ];
  const place = (date: string): Bucket | undefined => {
    if (date < today) return buckets[0];
    const i = Math.floor(diffDays(date, week0) / 7);
    return i < WEEKS ? buckets[i + 1] : undefined;
  };
  for (const t of model.data.todos) {
    if (!ids.has(t.projectId) || t.status === 'done' || !t.dueDate) continue;
    if (who === 'me' && t.assigneeId && t.assigneeId !== meId) continue;
    place(t.dueDate)?.todos.push(t);
  }
  for (const m of model.data.milestones) {
    if (!ids.has(m.projectId) || m.doneAt) continue;
    place(m.date)?.milestones.push(m);
  }

  const max = Math.max(0, ...buckets.map((b) => b.todos.length));
  const yMax = niceMax(max);
  const ticks = [0, yMax / 2, yMax];
  const band = Math.max(0, (width - LEFT - RIGHT) / buckets.length);
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => TOP + PLOT_H - (v / yMax) * PLOT_H;
  const labelEvery = band < 46 ? 2 : 1;
  const height = TOP + PLOT_H + AXIS_H + MS_ROW;
  const projectTitle = (id: string) => model.projectById.get(id)?.title ?? '';

  const tip = (b: Bucket) => (
    <>
      <strong>
        {b.todos.length} {b.todos.length === 1 ? 'todo' : 'todos'}
        {b.milestones.length > 0 && `, ${b.milestones.length} ${b.milestones.length === 1 ? 'milestone' : 'milestones'}`}
      </strong>
      <div>{b.late ? 'Past due' : `Week of ${b.label}`}</div>
      {b.milestones.slice(0, 4).map((m) => (
        <div key={m.id}>
          <span className="key-ring" />
          {m.title} ({projectTitle(m.projectId)})
        </div>
      ))}
      {b.todos.slice(0, 6).map((t) => (
        <div key={t.id}>
          <span className="key" style={{ background: b.late ? 'var(--critical)' : 'var(--mark)' }} />
          {t.title}
        </div>
      ))}
      {b.todos.length > 6 && <div>and {b.todos.length - 6} more</div>}
    </>
  );

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Workload, next 12 weeks</h2>
          <div className="sub">Open todos by due week</div>
        </div>
        <Segmented
          label="Whose todos"
          value={who}
          onChange={setWho}
          options={[
            { value: 'me', label: 'Mine + unassigned' },
            { value: 'all', label: 'Everyone' },
          ]}
        />
      </div>
      <div className="legend" style={{ marginBottom: 8 }}>
        <span>
          <span className="swatch" style={{ background: 'var(--mark)' }} />
          Todos due
        </span>
        <span>
          <span className="swatch" style={{ background: 'var(--critical)' }} />
          Late
        </span>
        <span>
          <MilestoneMark state="open" color="neutral" />
          Milestones
        </span>
      </div>
      <div className="chart" ref={ref}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label="Open todos per week for the next 12 weeks">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} />
                <text x={LEFT - 6} y={y(t) + 4} textAnchor="end" className="nums">
                  {t}
                </text>
              </g>
            ))}
            {buckets.map((b, i) => {
              const cx = LEFT + i * band + band / 2;
              const n = b.todos.length;
              const h = (n / yMax) * PLOT_H;
              const labelled = n > 0 && (b.late || n === max);
              return (
                <g key={b.key} tabIndex={0} aria-label={`${b.label}: ${n} todos, ${b.milestones.length} milestones`} {...bind(tip(b))}>
                  <rect className="hit" x={LEFT + i * band} y={0} width={band} height={height} />
                  {n > 0 && (
                    <path className="col" d={columnPath(cx - barW / 2, y(n), barW, h)} fill={b.late ? 'var(--critical)' : 'var(--mark)'} />
                  )}
                  {labelled && (
                    <text x={cx} y={y(n) - 5} textAnchor="middle" className="value-label nums">
                      {n}
                    </text>
                  )}
                  {(i % labelEvery === 0 || b.late) && (
                    <g>
                      {b.late && <AlertCircle x={cx - 22} y={TOP + PLOT_H + 5} width={11} height={11} color="var(--critical)" />}
                      <text x={b.late ? cx + 6 : cx} y={TOP + PLOT_H + 15} textAnchor="middle">
                        {b.label}
                      </text>
                    </g>
                  )}
                  {b.milestones.length > 0 && (
                    <g transform={`translate(${cx}, ${TOP + PLOT_H + AXIS_H + 8})`}>
                      <circle r={6} fill="var(--surface)" stroke="var(--text-2)" strokeWidth={2.25} />
                      <circle r={2} fill="var(--text-2)" />
                      {b.milestones.length > 1 && (
                        <text x={9} y={4}>
                          {b.milestones.length}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {tooltip}
    </section>
  );
}
