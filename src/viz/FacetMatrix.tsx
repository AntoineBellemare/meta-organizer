import { ArrowLeftRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Project, Tag } from '../../shared/types';
import { useTooltip } from '../components/Tooltip';
import { TagMark } from '../components/ui';
import { fmtRange } from '../lib/dates';
import { projectTagsIn, STATUS_LABEL, type Model } from '../lib/model';
import { useStoredState } from './useWidth';

type Axis = { key: string; tag: Tag | null; label: string };

/** Projects listed per cell before a "+N more" toggle. */
const CELL_LIMIT = 4;

/** Neutral shade by count, the only magnitude encoding in the matrix. Hues stay reserved for tags. */
const shade = (n: number) => (n === 0 ? 'transparent' : `color-mix(in oklab, var(--mark) ${Math.min(6 + n * 10, 40)}%, var(--surface))`);

/**
 * Crosses two tag groups (Category x Output by default). Each cell lists its
 * projects; the margins show how many projects each tag holds.
 */
export function FacetMatrix({ model, projects }: { model: Model; projects: Project[] }) {
  const { bind, element: tooltip } = useTooltip();
  const [rowBy, setRowBy] = useStoredState('organizer.matrix.rows', model.groups[0]?.id ?? '');
  const [colBy, setColBy] = useStoredState('organizer.matrix.cols', model.groups[1]?.id ?? '');
  const [openCell, setOpenCell] = useState<string | null>(null);
  const rowGroup = model.groups.find((g) => g.id === rowBy) ?? model.groups[0];
  const colGroup = model.groups.find((g) => g.id === colBy && g.id !== rowGroup?.id) ?? model.groups.find((g) => g.id !== rowGroup?.id);

  if (!rowGroup) {
    return (
      <section className="card">
        <h2>Tag matrix</h2>
        <div className="empty">Create tag groups on the Tags page to see projects by category and output.</div>
      </section>
    );
  }

  const axis = (groupId: string | undefined, groupName: string): Axis[] => {
    const group = model.groups.find((g) => g.id === groupId);
    if (!group) return [{ key: 'all', tag: null, label: 'Projects' }];
    return [...group.tags.map((t) => ({ key: t.id, tag: t, label: t.name })), { key: 'none', tag: null, label: `No ${groupName}` }];
  };
  const inAxis = (p: Project, a: Axis, groupId: string | undefined) => {
    if (a.key === 'all') return true;
    if (a.tag) return p.tagIds.includes(a.tag.id);
    return groupId ? projectTagsIn(model, p, groupId).length === 0 : true;
  };

  const rows = axis(rowGroup.id, rowGroup.name.toLowerCase()).filter((r) => projects.some((p) => inAxis(p, r, rowGroup.id)) || r.tag);
  const cols = axis(colGroup?.id, colGroup?.name.toLowerCase() ?? '').filter(
    (c) => projects.some((p) => inAxis(p, c, colGroup?.id)) || c.tag,
  );
  const cell = (r: Axis, c: Axis) => projects.filter((p) => inAxis(p, r, rowGroup.id) && inAxis(p, c, colGroup?.id));
  const rowTotal = (r: Axis) => projects.filter((p) => inAxis(p, r, rowGroup.id)).length;
  const colTotal = (c: Axis) => projects.filter((p) => inAxis(p, c, colGroup?.id)).length;
  const maxRow = Math.max(1, ...rows.map(rowTotal));
  const maxCol = Math.max(1, ...cols.map(colTotal));

  const projectTip = (p: Project) => (
    <>
      <strong>{p.title}</strong>
      <div>
        {STATUS_LABEL[p.status]} · {fmtRange(p.startDate, p.endDate)}
      </div>
      {p.summary && <div>{p.summary}</div>}
    </>
  );

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Tag matrix</h2>
          <div className="sub">Darker cells hold more projects. Margins count projects per tag.</div>
        </div>
        <div className="row">
          <select className="select" aria-label="Rows" value={rowGroup.id} onChange={(e) => setRowBy(e.target.value)}>
            {model.groups.map((g) => (
              <option key={g.id} value={g.id}>
                Rows: {g.name}
              </option>
            ))}
          </select>
          {colGroup && (
            <>
              <button
                type="button"
                className="icon-btn"
                aria-label="Swap rows and columns"
                onClick={() => {
                  setRowBy(colGroup.id);
                  setColBy(rowGroup.id);
                }}
              >
                <ArrowLeftRight size={15} />
              </button>
              <select className="select" aria-label="Columns" value={colGroup.id} onChange={(e) => setColBy(e.target.value)}>
                {model.groups
                  .filter((g) => g.id !== rowGroup.id)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      Columns: {g.name}
                    </option>
                  ))}
              </select>
            </>
          )}
        </div>
      </div>
      <div className="scroll-x">
        <table className="matrix">
          <thead>
            <tr>
              <th />
              {cols.map((c) => (
                <th key={c.key} scope="col">
                  <span className="th-inner">
                    {c.tag && <TagMark tag={c.tag} model={model} />}
                    <span className={c.tag ? '' : 'muted'}>{c.label}</span>
                  </span>
                </th>
              ))}
              <th className="muted" scope="col">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">
                  <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    {r.tag && <TagMark tag={r.tag} model={model} />}
                    <span className={r.tag ? '' : 'muted'}>{r.label}</span>
                  </span>
                </th>
                {cols.map((c) => {
                  const items = cell(r, c);
                  const key = `${r.key}:${c.key}`;
                  const shown = openCell === key ? items : items.slice(0, CELL_LIMIT);
                  return items.length === 0 ? (
                    <td key={c.key} className="empty-cell" aria-label="No projects">
                      ·
                    </td>
                  ) : (
                    <td key={c.key} style={{ background: shade(items.length) }}>
                      <div className="cell-chips">
                        {shown.map((p) => (
                          <Link key={p.id} to={`/projects/${p.id}`} {...bind(projectTip(p))}>
                            {p.title}
                          </Link>
                        ))}
                        {items.length > CELL_LIMIT && (
                          <button type="button" className="cell-more" onClick={() => setOpenCell(openCell === key ? null : key)}>
                            {openCell === key ? 'Show fewer' : `+${items.length - CELL_LIMIT} more`}
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
                <td className="marg">
                  <div className="marg-bar">
                    <div style={{ width: `${(rowTotal(r) / maxRow) * 56}px` }} />
                    <span className="nums">{rowTotal(r)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          {colGroup && (
            <tfoot>
              <tr>
                <th className="muted" scope="row">
                  Total
                </th>
                {cols.map((c) => (
                  <td key={c.key}>
                    <div className="marg-col">
                      <span className="nums">{colTotal(c)}</span>
                      <div style={{ height: `${(colTotal(c) / maxCol) * 32}px` }} />
                    </div>
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {tooltip}
    </section>
  );
}
