import { ChevronDown, Search, X } from 'lucide-react';
import { PROJECT_STATUSES } from '../../shared/types';
import { isFiltered, resetFilters, setFilters, useFilters, type Filters } from '../lib/filters';
import { STATUS_LABEL, type Model } from '../lib/model';
import { Popover, Segmented, TagMark } from './ui';

/** One row of filters that scopes everything below it. */
export function FilterBar({ model, showRange = false }: { model: Model; showRange?: boolean }) {
  const f = useFilters();
  const selected = new Set(f.tagIds);

  return (
    <div className="filters">
      {showRange && (
        <select
          className="select"
          aria-label="Time range"
          value={f.range}
          onChange={(e) => setFilters({ range: e.target.value as Filters['range'] })}
        >
          <option value="6m">6 months</option>
          <option value="12m">12 months</option>
          <option value="24m">24 months</option>
          <option value="all">All dates</option>
        </select>
      )}
      <label className="row" style={{ position: 'relative', gap: 0 }}>
        <Search size={14} className="muted" style={{ position: 'absolute', left: 9 }} aria-hidden />
        <input
          className="input"
          style={{ paddingLeft: 28 }}
          placeholder="Search projects"
          value={f.q}
          onChange={(e) => setFilters({ q: e.target.value })}
        />
      </label>
      <select
        className="select"
        aria-label="Status"
        value={f.status}
        onChange={(e) => setFilters({ status: e.target.value as Filters['status'] })}
      >
        <option value="open">Open (idea, active, paused)</option>
        <option value="all">All statuses</option>
        {PROJECT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <Segmented
        label="Ownership"
        value={f.scope}
        onChange={(scope) => setFilters({ scope })}
        options={[
          { value: 'all', label: 'All' },
          { value: 'mine', label: 'Mine' },
          { value: 'shared', label: 'Shared' },
        ]}
      />
      {model.groups.filter((group) => group.tags.length).map((group) => {
        const count = group.tags.filter((t) => selected.has(t.id)).length;
        return (
          <Popover
            key={group.id}
            button={(props) => (
              <button {...props} type="button" className="btn">
                {group.name}
                {count > 0 && <span className="pill" style={{ height: 18, padding: '0 6px' }}>{count}</span>}
                <ChevronDown size={14} aria-hidden />
              </button>
            )}
          >
            {() => (
              <div className="stack" style={{ gap: 0 }}>
                {group.tags.length === 0 && <div className="muted small" style={{ padding: 8 }}>No tags in this group yet.</div>}
                {group.tags.map((tag) => (
                  <label key={tag.id} className="menu-item">
                    <input
                      type="checkbox"
                      className="check"
                      checked={selected.has(tag.id)}
                      onChange={(e) =>
                        setFilters({
                          tagIds: e.target.checked ? [...f.tagIds, tag.id] : f.tagIds.filter((id) => id !== tag.id),
                        })
                      }
                    />
                    <TagMark tag={tag} model={model} />
                    {tag.name}
                  </label>
                ))}
              </div>
            )}
          </Popover>
        );
      })}
      {isFiltered(f) && (
        <button type="button" className="btn btn-ghost" onClick={resetFilters}>
          <X size={14} aria-hidden /> Clear
        </button>
      )}
    </div>
  );
}
