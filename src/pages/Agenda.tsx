import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Milestone, Todo } from '../../shared/types';
import { MilestoneRow, TodoRow } from '../components/Items';
import { Empty, Segmented } from '../components/ui';
import { addDays, startOfWeek, todayIso } from '../lib/dates';
import type { Model } from '../lib/model';
import { useStoredState } from '../viz/useWidth';

type Entry = { date: string | null; kind: 'todo'; item: Todo } | { date: string; kind: 'milestone'; item: Milestone };

export function Agenda({ model }: { model: Model }) {
  const [who, setWho] = useStoredState<'me' | 'all'>('organizer.agenda.who', 'me');
  const [show, setShow] = useStoredState<'open' | 'done'>('organizer.agenda.show', 'open');
  const meId = model.data.me.id;
  const today = todayIso();
  const tomorrow = addDays(today, 1);
  const weekEnd = addDays(startOfWeek(today), 6);
  const nextWeekEnd = addDays(weekEnd, 7);
  const live = (projectId: string) => model.projectById.get(projectId)?.status !== 'archived';

  const entries: Entry[] = [
    ...model.data.todos
      .filter((t) => live(t.projectId))
      .filter((t) => (show === 'open' ? t.status !== 'done' : t.status === 'done'))
      .filter((t) => who === 'all' || t.assigneeId === meId || t.assigneeId === null)
      .map((t) => ({ date: t.dueDate, kind: 'todo' as const, item: t })),
    ...model.data.milestones
      .filter((m) => live(m.projectId) && (show === 'open' ? !m.doneAt : Boolean(m.doneAt)))
      .map((m) => ({ date: m.date, kind: 'milestone' as const, item: m })),
  ].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));

  const buckets: { key: string; label: ReactNode; test: (d: string | null) => boolean }[] =
    show === 'open'
      ? [
          {
            key: 'late',
            label: (
              <>
                <AlertCircle size={13} color="var(--critical)" aria-hidden /> Late
              </>
            ),
            test: (d) => d !== null && d < today,
          },
          { key: 'today', label: 'Today', test: (d) => d === today },
          { key: 'tomorrow', label: 'Tomorrow', test: (d) => d === tomorrow },
          { key: 'week', label: 'Later this week', test: (d) => d !== null && d > tomorrow && d <= weekEnd },
          { key: 'next', label: 'Next week', test: (d) => d !== null && d > weekEnd && d <= nextWeekEnd },
          { key: 'later', label: 'Later', test: (d) => d !== null && d > nextWeekEnd },
          { key: 'none', label: 'No date', test: (d) => d === null },
        ]
      : [{ key: 'all', label: 'Done', test: () => true }];

  const used = new Set<Entry>();
  const groups = buckets.map((b) => {
    const items = entries.filter((e) => !used.has(e) && b.test(e.date));
    items.forEach((e) => used.add(e));
    return { ...b, items };
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Agenda</h1>
          <p>Todos and milestones across all your projects</p>
        </div>
        <div className="row">
          <Segmented
            label="Whose todos"
            value={who}
            onChange={setWho}
            options={[
              { value: 'me', label: 'Mine + unassigned' },
              { value: 'all', label: 'Everyone' },
            ]}
          />
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: 'open', label: 'Open' },
              { value: 'done', label: 'Done' },
            ]}
          />
        </div>
      </div>
      <section className="card">
        {entries.length === 0 && <Empty>Nothing here.</Empty>}
        {groups
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <div key={g.key}>
              <div className="group-label">
                {g.label} <span className="muted">{g.items.length}</span>
              </div>
              <div className="list">
                {g.items.map((e) =>
                  e.kind === 'todo' ? (
                    <TodoRow key={e.item.id} todo={e.item} model={model} showProject />
                  ) : (
                    <MilestoneRow key={e.item.id} milestone={e.item} model={model} showProject />
                  ),
                )}
              </div>
            </div>
          ))}
      </section>
    </div>
  );
}
