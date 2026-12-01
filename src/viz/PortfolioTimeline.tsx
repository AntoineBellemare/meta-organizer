import { AlertCircle, Lightbulb, Minus, PauseCircle, Plus, X } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import { PROJECT_STATUSES, type ColorKey, type Project, type ProjectStatus, type Tag } from '../../shared/types';
import { Segmented, StatusPill, TagMark } from '../components/ui';
import { useTooltip } from '../components/Tooltip';
import { dayNum, fmtDate, fmtMonth, fmtRange, fromDayNum, relDue, todayIso } from '../lib/dates';
import { colorVar, groupColors, outputOf, progress, projectTagsIn, STATUS_LABEL, type Model } from '../lib/model';
import { itemState, markColor, MilestoneMark, TagDot, TodoMark, type ItemState } from './marks';
import { ticksFor } from './timeScale';
import { useStoredState, useWidth } from './useWidth';

type Zoom = '1m' | '3m' | '6m' | '1y' | 'all';
interface View {
  from: number;
  to: number;
}

const ZOOMS: { value: Zoom; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: 'all', label: 'All' },
];
/** Days shown before and after today by each zoom preset. */
const AROUND: Record<Exclude<Zoom, 'all'>, [number, number]> = { '1m': [7, 28], '3m': [14, 77], '6m': [28, 154], '1y': [56, 308] };
const STATUS_RANK: Record<ProjectStatus, number> = { active: 0, idea: 1, paused: 2, done: 3, archived: 4 };
const MIN_SPAN = 10;
const MINI_H = 34;
/** Marks closer than this many pixels merge into one, with a count. */
const MERGE_PX = 20;
const TAIL_PX = 36;
/** Focus key for projects without a tag in the color-by group. */
const NONE = '__none__';
/** Stripes drawn at most per project line. */
const MAX_BANDS = 4;

/** Horizontal stripes, one per color, as a gradient with hard stops. */
function bands(colors: ColorKey[], soft: boolean): string {
  const n = colors.length;
  const ink = (k: ColorKey) => (soft ? `color-mix(in oklab, var(--${k}) 50%, var(--surface))` : `var(--${k})`);
  return `linear-gradient(to bottom, ${colors.map((k, i) => `${ink(k)} ${(i * 100) / n}% ${((i + 1) * 100) / n}%`).join(', ')})`;
}

interface Item {
  kind: 'milestone' | 'todo';
  id: string;
  title: string;
  date: string;
  day: number;
  state: ItemState;
  output?: Tag;
  /** The output's color when the timeline colors by the output's group. */
  color?: ColorKey;
}
interface Row {
  project: Project;
  /** The project's tags in the color-by group, in group order, and their colors. */
  tags: Tag[];
  colors: ColorKey[];
  /** The first of those colors, or gray. Marks and the overview strip use it. */
  color: ColorKey;
  /** Start of the drawn line: the start date, or the first dated item when there is none. */
  from: number;
  start: number | null;
  end: number | null;
  /** Last day the project is planned to: its end date, or its last open item ahead of today. */
  planEnd: number | null;
  items: Item[];
  next?: Item;
}
interface Lane {
  key: string;
  label: ReactNode;
  rows: Row[];
}
interface Cluster {
  x: number;
  items: Item[];
}
interface Flag {
  x: number;
  w: number;
  text: string;
  item: Item;
}

const rank = (i: Item) => (i.kind === 'milestone' ? 0 : 10) + { late: 0, open: 1, done: 2 }[i.state];

function stateText(i: Item, today: string) {
  if (i.state === 'done') return i.kind === 'milestone' ? 'Reached' : 'Done';
  return relDue(i.date, today);
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Width of a flag label, in the font the flags use. */
function textWidth(text: string): number {
  if (measureCtx === undefined) {
    measureCtx = document.createElement('canvas').getContext('2d');
    if (measureCtx) measureCtx.font = `500 11px ${getComputedStyle(document.body).fontFamily}`;
  }
  return measureCtx ? measureCtx.measureText(text).width : text.length * 6.2;
}

/** Items in view, merged when their marks would overlap. The first item of a cluster is its face. */
function clusterItems(items: Item[], x: (day: number) => number, width: number): Cluster[] {
  const out: Cluster[] = [];
  for (const item of items) {
    const px = x(item.day);
    if (px < -MERGE_PX || px > width + MERGE_PX) continue;
    const last = out[out.length - 1];
    if (last && px - last.x < MERGE_PX) last.items.push(item);
    else out.push({ x: px, items: [item] });
  }
  for (const c of out) c.items.sort((a, b) => rank(a) - rank(b));
  return out;
}

/** Flag labels that fit without touching each other. Milestones get space first. */
function placeFlags(clusters: Cluster[], width: number, withTodos: boolean): Flag[] {
  const flags: Flag[] = [];
  const free = (x: number, w: number) => flags.every((f) => x + w + 8 <= f.x || x >= f.x + f.w + 8);
  const place = (c: Cluster, bound: number) => {
    const face = c.items[0];
    const text = face.title + (c.items.length > 1 ? `  +${c.items.length - 1}` : '');
    const need = textWidth(text) + 8;
    const room = Math.min(bound - c.x - 8, width - c.x - 2, 220);
    if (room < Math.min(need, 48)) return;
    const w = Math.min(need, room);
    if (free(c.x, w)) flags.push({ x: c.x, w, text, item: face });
  };
  const milestones = clusters.filter((c) => c.items[0].kind === 'milestone');
  milestones.forEach((c, i) => place(c, milestones[i + 1]?.x ?? Infinity));
  if (withTodos) clusters.filter((c) => c.items[0].kind === 'todo').forEach((c) => place(c, Infinity));
  return flags;
}

/**
 * Portfolio timeline. Each project is a line: thin for the time it has run, bold for what is
 * planned ahead (up to its end date or its last open milestone or todo), striped while paused.
 * Milestones are flagged markers in the project's color and todos are dots. Rows sort by what
 * comes next. Drag or scroll sideways to move, Ctrl + scroll or pinch to zoom, and the strip at
 * the bottom shows the whole span with the window in view.
 */
export function PortfolioTimeline({ model, projects }: { model: Model; projects: Project[] }) {
  const navigate = useNavigate();
  const { bind, element: tooltip } = useTooltip();
  const [frameRef, frameWidth] = useWidth<HTMLDivElement>();
  const iconGroup = model.groups.find((g) => g.marker === 'icon');
  const [laneBy, setLaneBy] = useStoredState('organizer.timeline.lanes', iconGroup?.id ?? 'status');
  const [zoom, setZoom] = useStoredState<Zoom>('organizer.timeline.zoom', '6m');
  const laneGroup = model.groups.find((g) => g.id === laneBy);
  const colorGroup = model.colorGroup;
  const [colorBy, setColorBy] = useStoredState('organizer.timeline.colorBy', colorGroup?.id ?? '');
  const colorByGroup = model.groupById.get(colorBy) ?? colorGroup ?? model.groups[0];
  const colorMap = useMemo(() => groupColors(model, colorByGroup?.id), [model, colorByGroup?.id]);
  // Tags picked in the legend. Their projects come first and the others fade.
  const [focus, setFocus] = useState<string[]>([]);
  useEffect(() => setFocus([]), [colorByGroup?.id]);

  const today = todayIso();
  const todayN = dayNum(today);

  // ---------------------------------------------------------------- data

  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const p of projects) {
      const items: Item[] = [
        ...(model.milestonesByProject.get(p.id) ?? []).map((m) => ({
          kind: 'milestone' as const,
          id: m.id,
          title: m.title,
          date: m.date,
          day: dayNum(m.date),
          state: itemState(m.date, Boolean(m.doneAt), today),
          output: outputOf(model, m),
          color: m.tagId ? colorMap.get(m.tagId) : undefined,
        })),
        ...(model.todosByProject.get(p.id) ?? [])
          .filter((t) => t.dueDate)
          .map((t) => ({
            kind: 'todo' as const,
            id: t.id,
            title: t.title,
            date: t.dueDate!,
            day: dayNum(t.dueDate!),
            state: itemState(t.dueDate!, t.status === 'done', today),
            output: outputOf(model, t),
            color: t.tagId ? colorMap.get(t.tagId) : undefined,
          })),
      ].sort((a, b) => a.day - b.day || rank(a) - rank(b));
      const start = p.startDate ? dayNum(p.startDate) : null;
      if (start === null && items.length === 0) continue;
      const end = p.endDate ? dayNum(p.endDate) : null;
      const open = items.filter((i) => i.state !== 'done');
      const lastOpen = open.length ? open[open.length - 1].day : null;
      const tags = colorByGroup ? projectTagsIn(model, p, colorByGroup.id) : [];
      const colors = tags.map((t) => colorMap.get(t.id) ?? 'neutral');
      out.push({
        project: p,
        tags,
        colors,
        color: colors[0] ?? 'neutral',
        from: start ?? items[0].day,
        start,
        end,
        planEnd: end ?? (lastOpen !== null && lastOpen > todayN ? lastOpen : null),
        items,
        next: open[0],
      });
    }
    // What comes next first, late items leading. Projects with nothing scheduled follow by status.
    return out.sort(
      (a, b) =>
        (a.next?.day ?? Infinity) - (b.next?.day ?? Infinity) ||
        STATUS_RANK[a.project.status] - STATUS_RANK[b.project.status] ||
        b.from - a.from,
    );
  }, [model, projects, today, todayN, colorByGroup, colorMap]);

  const undated = projects.length - rows.length;

  const extent = useMemo(() => {
    let lo = todayN - 30;
    let hi = todayN + 60;
    for (const r of rows) {
      lo = Math.min(lo, r.from);
      hi = Math.max(hi, r.end ?? r.from, r.items[r.items.length - 1]?.day ?? r.from);
    }
    const pad = (hi - lo) * 0.03;
    return { lo: lo - pad, hi: hi + pad };
  }, [rows, todayN]);

  // ---------------------------------------------------------------- view, zoom and pan

  // On a phone each name sits above its line, so the line gets the full width.
  const compact = frameWidth > 0 && frameWidth < 560;
  const labelW = compact ? 0 : frameWidth < 760 ? 156 : 228;
  const W = Math.max(frameWidth - labelW, 1);

  const presetView = (z: Zoom): View =>
    z === 'all' ? { from: extent.lo, to: extent.hi } : { from: todayN - AROUND[z][0], to: todayN + AROUND[z][1] };

  const geom = useRef({ W, labelW, extent });
  geom.current = { W, labelW, extent };

  const clamp = (v: View): View => {
    const { extent: e } = geom.current;
    const maxSpan = Math.max(e.hi - e.lo, 60) * 1.15;
    const span = Math.min(Math.max(v.to - v.from, MIN_SPAN), maxSpan);
    let from = v.to - v.from === span ? v.from : (v.from + v.to) / 2 - span / 2;
    from = Math.min(Math.max(from, e.lo - span * 0.4), e.hi - span * 0.6);
    return { from, to: from + span };
  };

  const [view, setViewState] = useState<View>(() => presetView(zoom));
  const [custom, setCustom] = useState(false);
  const viewRef = useRef(view);
  const anim = useRef(0);
  const setView = (v: View) => {
    const c = clamp(v);
    viewRef.current = c;
    setViewState(c);
  };
  const stopAnim = () => cancelAnimationFrame(anim.current);

  const animateTo = (target: View) => {
    stopAnim();
    const start = viewRef.current;
    const end = clamp(target);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setView(end);
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 320);
      const e = 1 - (1 - k) ** 3;
      setView({ from: start.from + (end.from - start.from) * e, to: start.to + (end.to - start.to) * e });
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  useEffect(() => stopAnim, []);

  const span = view.to - view.from;
  const pxPerDay = W / span;
  const x = (day: number) => (day - view.from) * pxPerDay;

  /** Scales the window by `factor` around the day at plot position `px`. */
  const zoomAround = (factor: number, px: number) => {
    const v = viewRef.current;
    const s = v.to - v.from;
    const anchor = v.from + (px / geom.current.W) * s;
    const next = Math.min(Math.max(s * factor, MIN_SPAN), Math.max(geom.current.extent.hi - geom.current.extent.lo, 60) * 1.15);
    const from = anchor - (px / geom.current.W) * next;
    setView({ from, to: from + next });
    setCustom(true);
  };
  const panBy = (days: number) => {
    const v = viewRef.current;
    setView({ from: v.from + days, to: v.to + days });
    setCustom(true);
  };
  const zoomButton = (factor: number) => {
    const v = viewRef.current;
    const s = (v.to - v.from) * factor;
    // Keep today in place when it is in view, otherwise the center.
    const anchor = todayN > v.from && todayN < v.to ? todayN : (v.from + v.to) / 2;
    const k = (anchor - v.from) / (v.to - v.from);
    animateTo({ from: anchor - k * s, to: anchor - k * s + s });
    setCustom(true);
  };
  const goToday = () => {
    const v = viewRef.current;
    const s = v.to - v.from;
    animateTo({ from: todayN - s * 0.18, to: todayN + s * 0.82 });
  };

  // Ctrl + wheel and trackpad pinch zoom, sideways scroll pans. Plain vertical scroll stays with the page.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left - geom.current.labelW;
      if (px < 0 || (e.target as Element).closest('.pt-mini')) return;
      const scale = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        stopAnim();
        const dy = e.deltaY * scale;
        zoomAround(Math.exp(dy * (Math.abs(dy) < 40 ? 0.012 : 0.0022)), px);
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
        e.preventDefault();
        stopAnim();
        const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * scale;
        const v = viewRef.current;
        panBy((d / geom.current.W) * (v.to - v.from));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // The frame always renders, and the handler reads the current geometry and view through refs.
  }, []);

  // Drag pans, two fingers pinch. A drag never counts as a click on what it started on.
  const pointers = useRef(new Map<number, number>());
  const gesture = useRef<{ x0: number; view0: View; moved: boolean; dist0?: number; anchor?: number } | null>(null);
  const suppressClick = useRef(false);
  const plotX = (clientX: number) => clientX - (frameRef.current?.getBoundingClientRect().left ?? 0) - geom.current.labelW;

  const beginGesture = () => {
    const xs = [...pointers.current.values()];
    const v = viewRef.current;
    if (xs.length >= 2) {
      const mid = plotX((xs[0] + xs[1]) / 2);
      gesture.current = {
        x0: xs[0],
        view0: v,
        moved: true,
        dist0: Math.max(Math.abs(xs[0] - xs[1]), 10),
        anchor: v.from + (mid / geom.current.W) * (v.to - v.from),
      };
    } else if (xs.length === 1) {
      gesture.current = { x0: xs[0], view0: v, moved: gesture.current?.moved ?? false };
    } else gesture.current = null;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || plotX(e.clientX) < 0 || (e.target as Element).closest('.pt-mini')) return;
    stopAnim();
    pointers.current.set(e.pointerId, e.clientX);
    beginGesture();
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, e.clientX);
    const g = gesture.current;
    if (!g) return;
    const xs = [...pointers.current.values()];
    if (xs.length >= 2 && g.dist0 && g.anchor !== undefined) {
      const dist = Math.max(Math.abs(xs[0] - xs[1]), 10);
      const s = ((g.view0.to - g.view0.from) * g.dist0) / dist;
      const mid = plotX((xs[0] + xs[1]) / 2);
      const from = g.anchor - (mid / geom.current.W) * s;
      setView({ from, to: from + s });
      setCustom(true);
      return;
    }
    const dx = e.clientX - g.x0;
    if (!g.moved && Math.abs(dx) < 4) return;
    if (!g.moved) {
      g.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const days = (dx / geom.current.W) * (g.view0.to - g.view0.from);
    setView({ from: g.view0.from - days, to: g.view0.to - days });
    setCustom(true);
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pointers.current.size === 0) {
      if (gesture.current?.moved) suppressClick.current = true;
      gesture.current = null;
    } else beginGesture();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const v = viewRef.current;
    const s = v.to - v.from;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const d = (e.key === 'ArrowLeft' ? -1 : 1) * s * 0.2;
      animateTo({ from: v.from + d, to: v.to + d });
      setCustom(true);
    } else if (e.key === '+' || e.key === '=') zoomButton(1 / 1.5);
    else if (e.key === '-' || e.key === '_') zoomButton(1.5);
    else if (e.key === 't' || e.key === 'T') goToday();
  };

  // ---------------------------------------------------------------- lanes and legend

  let lanes: Lane[];
  if (laneBy === 'status') {
    lanes = PROJECT_STATUSES.map((s) => ({ key: s, label: <StatusPill status={s} />, rows: rows.filter((r) => r.project.status === s) }));
  } else if (laneGroup) {
    lanes = laneGroup.tags.map((tag) => ({
      key: tag.id,
      label: (
        <>
          <TagMark tag={tag} model={model} />
          {tag.name}
        </>
      ),
      rows: rows.filter((r) => r.project.tagIds.includes(tag.id)),
    }));
    lanes.push({
      key: 'none',
      label: <span className="muted">No {laneGroup.name.toLowerCase()}</span>,
      rows: rows.filter((r) => projectTagsIn(model, r.project, laneGroup.id).length === 0),
    });
  } else {
    lanes = [{ key: 'all', label: null, rows }];
  }
  lanes = lanes.filter((l) => l.rows.length > 0);

  const inFocus = (r: Row) =>
    focus.length === 0 || r.tags.some((t) => focus.includes(t.id)) || (focus.includes(NONE) && r.tags.length === 0);
  if (focus.length) lanes = lanes.map((l) => ({ ...l, rows: [...l.rows.filter(inFocus), ...l.rows.filter((r) => !inFocus(r))] }));
  const toggleFocus = (id: string) => setFocus((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  // Legend entries for the color-by group, with how many projects on the timeline carry each tag.
  const colorTags = (colorByGroup?.tags ?? [])
    .map((t) => ({ tag: t, count: rows.filter((r) => r.tags.some((x) => x.id === t.id)).length }))
    .filter((e) => e.count > 0);
  const untagged = rows.filter((r) => r.tags.length === 0).length;
  const outputs = model.data.tags.filter((t) => rows.some((r) => r.items.some((i) => i.output?.id === t.id)));
  const hasPaused = rows.some((r) => r.project.status === 'paused');

  // ---------------------------------------------------------------- drawing helpers

  const ticks = ticksFor(view.from, view.to, pxPerDay);
  const clampX = (px: number) => Math.min(Math.max(px, -40), W + 40);
  const go = (p: Project) => navigate(`/projects/${p.id}`);
  const withTodoFlags = pxPerDay >= 5;

  const lineTip = (r: Row) => {
    const prog = progress(model, r.project.id);
    const tagNames = r.project.tagIds.map((id) => model.tagById.get(id)?.name).filter(Boolean);
    return (
      <>
        <strong>{r.project.title}</strong>
        <div>
          {r.start !== null ? fmtRange(r.project.startDate, r.project.endDate) : 'No start date'} · {STATUS_LABEL[r.project.status]}
        </div>
        {prog.total > 0 && (
          <div>
            {prog.done} of {prog.total} todos done
          </div>
        )}
        {r.next && (
          <div>
            Next: {r.next.title}, {stateText(r.next, today).toLowerCase()}
          </div>
        )}
        {tagNames.length > 0 && <div>{tagNames.join(', ')}</div>}
      </>
    );
  };

  const itemTip = (r: Row, c: Cluster) => (
    <>
      {c.items.map((i) => (
        <div key={i.id} className="pt-tip-item">
          <strong>{i.title}</strong>
          <div>
            {i.kind === 'milestone' ? 'Milestone' : 'Todo'} · {fmtDate(i.date, true)} · {stateText(i, today)}
          </div>
          {i.output && <div>Output: {i.output.name}</div>}
        </div>
      ))}
      <div className="pt-tip-project">{r.project.title}</div>
    </>
  );

  const subline = (r: Row): ReactNode => {
    if (r.next) {
      return (
        <>
          {r.next.state === 'late' && <AlertCircle size={11} color="var(--critical)" aria-hidden />}
          {stateText(r.next, today)} · {r.next.title}
        </>
      );
    }
    if (r.start === null) return 'No start date';
    return r.start > todayN ? `Starts ${fmtMonth(r.project.startDate!, true)}` : `Since ${fmtMonth(r.project.startDate!, true)}`;
  };

  const renderRow = (r: Row, laneKey: string) => {
    const p = r.project;
    const status = p.status;
    const closed = status === 'done' || status === 'archived';
    const lineEnd = r.end !== null ? Math.min(r.end, todayN) : todayN;
    const elapsed = r.from < lineEnd ? [r.from, lineEnd] : null;
    const plannedFrom = Math.max(todayN, r.from);
    const planned = r.planEnd !== null && r.planEnd > plannedFrom ? [plannedFrom, r.planEnd] : null;
    const tailFrom = r.end === null && !closed ? (planned ? planned[1] : Math.max(todayN, r.from)) : null;
    const clusters = clusterItems(r.items, x, W);
    const flags = placeFlags(clusters, W, withTodoFlags);
    const hitFrom = clampX(x(r.from));
    const hitTo = clampX(Math.max(x(r.planEnd ?? lineEnd), x(r.from) + 8));
    const shown = r.colors.slice(0, MAX_BANDS);
    const style = {
      ...markColor(r.color),
      ...(shown.length > 1 ? { '--bands': bands(shown, false), '--bands-soft': bands(shown, true), '--n': shown.length } : {}),
    } as CSSProperties;
    // With nothing in view, chips at the edges point to the nearest items and move there on click.
    const open = r.items.filter((i) => i.state !== 'done');
    const ahead = clusters.length ? undefined : (open.find((i) => i.day > view.to) ?? r.items.find((i) => i.day > view.to));
    const behind = clusters.length ? undefined : [...r.items].reverse().find((i) => i.day < view.from);
    const edge = (i: Item, side: 'left' | 'right') => (
      <button
        type="button"
        className={`pt-edge ${side}`}
        aria-label={`Show ${i.title}, ${fmtDate(i.date, true)}`}
        onClick={() => {
          const s = viewRef.current.to - viewRef.current.from;
          animateTo({ from: i.day - s * 0.3, to: i.day + s * 0.7 });
          setCustom(true);
        }}
        {...bind(
          <>
            <strong>{i.title}</strong>
            <div>
              {fmtDate(i.date, true)} · {stateText(i, today)}
            </div>
          </>,
        )}
      >
        {side === 'left' && '‹ '}
        {fmtDate(i.date, i.date.slice(0, 4) !== today.slice(0, 4))}
        {side === 'right' && ' ›'}
      </button>
    );

    return (
      <div className={`pt-row st-${status}${inFocus(r) ? '' : ' dim'}`} key={`${laneKey}-${p.id}`}>
        <a
          className="pt-label"
          href={`/projects/${p.id}`}
          onClick={(e) => {
            e.preventDefault();
            go(p);
          }}
        >
          <span className="pt-badges">
            {r.tags.length ? (
              r.tags.slice(0, MAX_BANDS).map((t) => <TagDot key={t.id} tag={t} color={colorMap.get(t.id) ?? 'neutral'} />)
            ) : (
              <span className="pt-swatch" style={{ background: colorVar('neutral') }} />
            )}
          </span>
          <span className="pt-name">
            <span className="pt-title">{p.title}</span>
            <span className="pt-sub">{subline(r)}</span>
          </span>
          {status === 'paused' && <PauseCircle size={13} className="pt-status" aria-label="Paused" />}
          {status === 'idea' && <Lightbulb size={13} className="pt-status" aria-label="Idea" />}
        </a>
        <div className={`pt-track${shown.length > 1 ? ' multi' : ''}`} style={style}>
          {elapsed && (
            <div className="pt-elapsed" style={{ left: clampX(x(elapsed[0])), width: Math.max(clampX(x(elapsed[1])) - clampX(x(elapsed[0])), 0) }} />
          )}
          {planned && (
            <div className="pt-planned" style={{ left: clampX(x(planned[0])), width: Math.max(clampX(x(planned[1])) - clampX(x(planned[0])), 4) }} />
          )}
          {tailFrom !== null && <div className="pt-tail" style={{ left: clampX(x(tailFrom)), width: TAIL_PX }} />}
          {r.start !== null && <div className="pt-cap start" style={{ left: x(r.start) }} />}
          {r.end !== null && <div className="pt-cap end" style={{ left: x(r.end) }} />}
          <button
            type="button"
            className="pt-hit"
            style={{ left: hitFrom, width: Math.max(hitTo - hitFrom, 8) }}
            aria-label={`${p.title}, ${r.start !== null ? fmtRange(p.startDate, p.endDate) : 'no start date'}`}
            onClick={() => go(p)}
            {...bind(lineTip(r))}
          />
          {flags.map((f) => (
            <div key={`f-${f.item.id}`} className={`pt-flag ${f.item.kind} ${f.item.state}`} style={{ left: f.x, width: f.w }}>
              <span>{f.text}</span>
            </div>
          ))}
          {clusters.map((c) => {
            const face = c.items[0];
            return (
              <button
                key={face.id}
                type="button"
                className={`pt-item ${face.kind}`}
                style={{ left: c.x }}
                aria-label={`${face.kind === 'milestone' ? 'Milestone' : 'Todo'} ${face.title}, ${fmtDate(face.date, true)}, ${stateText(face, today)}${
                  c.items.length > 1 ? `, and ${c.items.length - 1} more` : ''
                }`}
                onClick={() => go(p)}
                {...bind(itemTip(r, c))}
              >
                {face.kind === 'milestone' ? <MilestoneMark state={face.state} color={face.color ?? r.color} output={face.output} /> : <TodoMark state={face.state} color={face.color} />}
                {c.items.length > 1 && <span className="pt-count">{c.items.length}</span>}
              </button>
            );
          })}
          {behind && edge(behind, 'left')}
          {ahead && edge(ahead, 'right')}
        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------- overview strip

  const miniRef = useRef<HTMLDivElement>(null);
  const miniDrag = useRef<{ offset: number } | null>(null);
  const eSpan = extent.hi - extent.lo;
  const xm = (day: number) => ((day - extent.lo) / eSpan) * W;
  const miniDay = (clientX: number) => extent.lo + ((clientX - (miniRef.current?.getBoundingClientRect().left ?? 0)) / W) * eSpan;

  const onMiniDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    stopAnim();
    const d = miniDay(e.clientX);
    const v = viewRef.current;
    const s = v.to - v.from;
    if (d < v.from || d > v.to) {
      setView({ from: d - s / 2, to: d + s / 2 });
      setCustom(true);
    }
    miniDrag.current = { offset: d - viewRef.current.from };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMiniMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!miniDrag.current) return;
    const v = viewRef.current;
    const from = miniDay(e.clientX) - miniDrag.current.offset;
    setView({ from, to: from + (v.to - v.from) });
    setCustom(true);
  };
  const onMiniUp = () => {
    miniDrag.current = null;
  };

  const miniRows = rows.length;
  const miniStep = miniRows ? Math.min(3, (MINI_H - 8) / miniRows) : 0;

  // ---------------------------------------------------------------- render

  return (
    <section className="card pt-card">
      <div className="card-head">
        <div>
          <h2>Portfolio timeline</h2>
          <div className="sub">
            {rows.length} projects
            {undated > 0 && ` · ${undated} without dates`} · Drag to move, Ctrl + scroll or pinch to zoom
          </div>
        </div>
        <div className="row pt-controls">
          <Segmented<Zoom>
            label="Zoom"
            value={custom ? ('' as Zoom) : zoom}
            onChange={(z) => {
              setZoom(z);
              setCustom(false);
              animateTo(presetView(z));
            }}
            options={ZOOMS}
          />
          <button type="button" className="btn" onClick={goToday}>
            Today
          </button>
          <span className="row" style={{ gap: 0 }}>
            <button type="button" className="icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => zoomButton(1.5)}>
              <Minus size={15} />
            </button>
            <button type="button" className="icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => zoomButton(1 / 1.5)}>
              <Plus size={15} />
            </button>
          </span>
          <label className="row small secondary">
            Color
            <select className="select" value={colorByGroup?.id ?? ''} onChange={(e) => setColorBy(e.target.value)}>
              {model.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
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

      <div className="pt-chips" role="group" aria-label={`${colorByGroup?.name ?? 'Tags'}: pick to bring their projects forward`}>
        {colorTags.map(({ tag, count }) => (
          <button key={tag.id} type="button" className="pt-chip" aria-pressed={focus.includes(tag.id)} onClick={() => toggleFocus(tag.id)}>
            <TagDot tag={tag} color={colorMap.get(tag.id) ?? 'neutral'} />
            {tag.name}
            <span className="pt-chip-count">{count}</span>
          </button>
        ))}
        {untagged > 0 && colorByGroup && (
          <button type="button" className="pt-chip" aria-pressed={focus.includes(NONE)} onClick={() => toggleFocus(NONE)}>
            <span className="pt-swatch" style={{ background: colorVar('neutral') }} />
            No {colorByGroup.name.toLowerCase()}
            <span className="pt-chip-count">{untagged}</span>
          </button>
        )}
        {focus.length > 0 && (
          <button type="button" className="pt-chip clear" onClick={() => setFocus([])}>
            <X size={12} aria-hidden /> Show all
          </button>
        )}
      </div>
      <div className="legend pt-legend" aria-label="Legend">
        <span>
          <MilestoneMark state="open" color="neutral" /> Milestone
        </span>
        <span>
          <MilestoneMark state="done" color="neutral" /> Reached
        </span>
        <span>
          <MilestoneMark state="late" color="neutral" /> Late
        </span>
        <span>
          <TodoMark state="open" /> Todo due
        </span>
        <span>
          <span className="pt-key planned" style={markColor('neutral')} /> Planned ahead
        </span>
        {hasPaused && (
          <span>
            <span className="pt-key paused" style={markColor('neutral')} /> Paused
          </span>
        )}
        {outputs.filter((t) => t.groupId !== colorByGroup?.id).map((t) => (
          <span key={t.id}>
            <TagMark tag={t} model={model} />
            {t.name}
          </span>
        ))}
      </div>

      <div
        className={`pt${compact ? ' compact' : ''}`}
        ref={frameRef}
        style={{ '--label-w': `${labelW}px` } as CSSProperties}
        tabIndex={0}
        role="group"
        aria-label="Portfolio timeline. Arrow keys move, plus and minus zoom, T goes to today."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
        onClickCapture={(e) => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {frameWidth > 0 && rows.length === 0 && <div className="empty">No project has a start date, a milestone or a due todo yet.</div>}
        {frameWidth > 0 && rows.length > 0 && (
          <>
            <div className="pt-axis" aria-hidden>
              <div className="pt-axis-coarse">
                {ticks.coarse.map((t, i) => {
                  const left = Math.max(0, x(t.day));
                  const right = Math.min(W, i + 1 < ticks.coarse.length ? x(ticks.coarse[i + 1].day) : W);
                  if (right - left < 34) return null;
                  return (
                    <span key={t.day} style={{ left, maxWidth: right - left - 8 }}>
                      {t.label}
                    </span>
                  );
                })}
              </div>
              <div className="pt-axis-fine">
                {(() => {
                  let lastRight = -Infinity;
                  return ticks.fine.map((t) => {
                    const left = x(t.day);
                    if (left < -2 || left > W - 12) return null;
                    const w = textWidth(t.label);
                    if (left + 4 < lastRight + 6) return null;
                    lastRight = left + 4 + w;
                    return (
                      <span key={t.day} style={{ left }}>
                        {t.label}
                      </span>
                    );
                  });
                })()}
              </div>
              {todayN >= view.from && todayN <= view.to && (
                <span className="pt-today-chip" style={{ left: x(todayN) }}>
                  Today
                </span>
              )}
            </div>

            <div className="pt-body">
              <div className="pt-overlay" aria-hidden>
                {x(todayN) > 0 && <div className="pt-past" style={{ width: Math.min(x(todayN), W) }} />}
                {ticks.fine.map((t) => (x(t.day) >= 0 && x(t.day) <= W ? <div key={`g${t.day}`} className="pt-grid" style={{ left: x(t.day) }} /> : null))}
                {ticks.coarse.map((t) =>
                  x(t.day) >= 0 && x(t.day) <= W ? <div key={`c${t.day}`} className="pt-grid coarse" style={{ left: x(t.day) }} /> : null,
                )}
                {todayN >= view.from && todayN <= view.to && <div className="pt-today" style={{ left: x(todayN) }} />}
              </div>
              {lanes.map((lane) => (
                <div key={lane.key} role="group" aria-label={lane.key}>
                  {lane.label && (
                    <div className="pt-lane">
                      {lane.label}
                      <span className="pt-lane-count">{lane.rows.length}</span>
                    </div>
                  )}
                  {lane.rows.map((r) => renderRow(r, lane.key))}
                </div>
              ))}
            </div>

            <div className="pt-mini-row" aria-hidden>
              <span className="pt-mini-label">
                All dates
                <span>
                  {fromDayNum(Math.floor(extent.lo)).slice(0, 4)} – {fromDayNum(Math.floor(extent.hi)).slice(0, 4)}
                </span>
              </span>
              <div
                className="pt-mini"
                ref={miniRef}
                onPointerDown={onMiniDown}
                onPointerMove={onMiniMove}
                onPointerUp={onMiniUp}
                onPointerCancel={onMiniUp}
              >
                <svg width={W} height={MINI_H}>
                  {rows.map((r, i) => {
                    const y = 4 + i * miniStep + miniStep / 2;
                    const end = r.planEnd ?? (r.end !== null ? Math.min(r.end, todayN) : todayN);
                    return (
                      <g key={r.project.id} style={markColor(r.color)} opacity={inFocus(r) ? 1 : 0.25}>
                        <line className="pt-mini-line" x1={xm(r.from)} x2={Math.max(xm(end), xm(r.from) + 1)} y1={y} y2={y} />
                        {r.items
                          .filter((it) => it.kind === 'milestone')
                          .map((it) => (
                            <rect key={it.id} className="pt-mini-ms" x={xm(it.day) - 1} y={y - 1.5} width={2.5} height={3} />
                          ))}
                      </g>
                    );
                  })}
                  <line className="pt-mini-today" x1={xm(todayN)} x2={xm(todayN)} y1={0} y2={MINI_H} />
                </svg>
                <div className="pt-mini-shade" style={{ left: 0, width: Math.max(xm(view.from), 0) }} />
                <div className="pt-mini-shade" style={{ left: Math.min(xm(view.to), W), right: 0 }} />
                <div className="pt-mini-window" style={{ left: xm(view.from), width: Math.max(xm(view.to) - xm(view.from), 4) }} />
              </div>
            </div>
          </>
        )}
      </div>
      {tooltip}
    </section>
  );
}
