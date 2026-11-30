import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { HistoryItem } from '../../shared/types';
import { Empty, Segmented } from '../components/ui';
import { ApiError, api, BOOTSTRAP_KEY } from '../lib/api';
import { addDays, fmtDate, todayIso } from '../lib/dates';
import type { Model } from '../lib/model';
import { SessionEndedError } from '../lib/session';
import { toast } from '../lib/toast';
import { useStoredState } from '../viz/useWidth';

const PAGE = 50;

/**
 * Every recorded change to projects, milestones and todos, newest first. Each change can be
 * undone, and an undo is recorded as a change of its own, so it can be reversed in turn.
 */
export function History({ model }: { model: Model }) {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const projectId = params.get('project') ?? undefined;
  const [source, setSource] = useStoredState<'all' | 'connector' | 'app'>('organizer.history.source', 'all');
  const [busy, setBusy] = useState<string | null>(null);

  const query = useInfiniteQuery({
    queryKey: ['history', projectId ?? '', source],
    queryFn: ({ pageParam }) =>
      api.history({ project: projectId, source: source === 'all' ? undefined : source, before: pageParam, limit: PAGE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.items.length === PAGE ? last.items[last.items.length - 1]!.createdAt : undefined),
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const project = projectId ? model.projectById.get(projectId) : undefined;
  const projectTitle = project?.title ?? items[0]?.projectTitle;

  async function undo(item: HistoryItem) {
    if (item.entity === 'project' && item.action === 'create') {
      const ok = confirm(`Undoing this removes the project "${item.projectTitle}" with its milestones and todos. The history keeps a copy, so it can come back.`);
      if (!ok) return;
    }
    setBusy(item.id);
    try {
      let res;
      try {
        res = await api.undoChange(item.id);
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 409 && /changed again/.test(err.message))) throw err;
        if (!confirm(`${err.message}\n\nUndo anyway?`)) return;
        res = await api.undoChange(item.id, true);
      }
      toast(res.summary, 'done');
    } catch (err) {
      if (!(err instanceof SessionEndedError)) toast(err instanceof Error ? err.message : 'The undo failed');
    } finally {
      setBusy(null);
      await Promise.all([qc.invalidateQueries({ queryKey: ['history'] }), qc.invalidateQueries({ queryKey: BOOTSTRAP_KEY })]);
    }
  }

  // Group by local day.
  const today = todayIso();
  const yesterday = addDays(today, -1);
  const dayOf = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const groups: { day: string; items: HistoryItem[] }[] = [];
  for (const item of items) {
    const day = dayOf(item.createdAt);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  const dayLabel = (day: string) => (day === today ? 'Today' : day === yesterday ? 'Yesterday' : fmtDate(day, day.slice(0, 4) !== today.slice(0, 4)));

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="page-head">
        <div>
          <h1>History</h1>
          <p>Every change to projects, milestones and todos, from the app and from connectors such as Claude. Undo puts an item back as it was before that change.</p>
        </div>
        <Segmented
          label="Source"
          value={source}
          onChange={setSource}
          options={[
            { value: 'all', label: 'All' },
            { value: 'connector', label: 'Connectors' },
            { value: 'app', label: 'App' },
          ]}
        />
      </div>

      {projectId && (
        <div className="row">
          <span className="chip">
            <span className="chip-text">{projectTitle ?? 'Project'}</span>
            <button className="icon-btn" style={{ width: 16, height: 16 }} aria-label="Show all projects" onClick={() => setParams({})}>
              <X size={12} />
            </button>
          </span>
        </div>
      )}

      <section className="card">
        {query.isPending ? (
          <Empty>Loading…</Empty>
        ) : query.isError ? (
          <Empty>{query.error instanceof Error ? query.error.message : 'Could not load the history.'}</Empty>
        ) : items.length === 0 ? (
          <Empty>No changes recorded yet.</Empty>
        ) : (
          groups.map((g) => (
            <div key={g.day}>
              <div className="group-label">{dayLabel(g.day)}</div>
              <div className="list">
                {g.items.map((item) => (
                  <div key={item.id} className={`list-row history-row${item.undoneAt ? ' undone' : ''}`}>
                    <span className="when nums">{new Date(item.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                    <div className="history-main">
                      <div className="history-summary">{item.summary}</div>
                      <div className="small secondary row" style={{ gap: 6 }}>
                        {item.source === 'connector' && <Bot size={13} aria-label="Through a connector" />}
                        <span>
                          {item.userName ?? 'Someone'}
                          {item.source === 'connector' ? ` via ${item.client ?? 'a connector'}` : ''}
                        </span>
                        {item.projectId && !projectId && (
                          <>
                            <span aria-hidden>·</span>
                            {model.projectById.has(item.projectId) ? (
                              <Link to={`/projects/${item.projectId}`}>{item.projectTitle}</Link>
                            ) : (
                              <span>{item.projectTitle}</span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    {item.undoneAt ? (
                      <span className="pill" title={`Undone ${new Date(item.undoneAt).toLocaleString()}`}>
                        Undone
                      </span>
                    ) : (
                      <button className="btn" disabled={busy !== null} onClick={() => undo(item)} title="Put this item back as it was before this change">
                        <RotateCcw size={14} /> Undo
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
        {query.hasNextPage && (
          <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
            <button className="btn" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
              Load older changes
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
