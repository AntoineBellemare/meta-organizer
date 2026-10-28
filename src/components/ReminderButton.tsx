import { Bell, BellRing, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Reminder } from '../../shared/types';
import { api, useAct } from '../lib/api';
import { addDays, fmtInstant, localInstant, todayIso } from '../lib/dates';
import { Popover } from './ui';

/** Bell with the caller's pending reminders for one todo, milestone or project, plus presets. */
export function ReminderButton({
  projectId,
  todoId = null,
  milestoneId = null,
  date,
  reminders,
}: {
  projectId: string;
  todoId?: string | null;
  milestoneId?: string | null;
  date: string | null;
  reminders: Reminder[];
}) {
  const act = useAct();
  const [custom, setCustom] = useState('');
  const mine = reminders.filter(
    (r) => r.projectId === projectId && r.todoId === todoId && r.milestoneId === milestoneId && !r.sentAt,
  );
  const add = (remindAt: string) => act(() => api.createReminder({ projectId, todoId, milestoneId, remindAt }));

  const today = todayIso();
  const presets = date
    ? [
        { label: 'Morning of, 9:00', at: localInstant(date, 9) },
        { label: 'Day before, 9:00', at: localInstant(addDays(date, -1), 9) },
        { label: 'Week before, 9:00', at: localInstant(addDays(date, -7), 9) },
      ].filter((p) => new Date(p.at) > new Date())
    : [{ label: 'Tomorrow, 9:00', at: localInstant(addDays(today, 1), 9) }];

  return (
    <Popover
      align="right"
      button={(props) => (
        <button {...props} type="button" className="icon-btn" aria-label={`Reminders (${mine.length})`} title="Reminders">
          {mine.length ? <BellRing size={15} color="var(--text)" /> : <Bell size={15} />}
        </button>
      )}
    >
      {(close) => (
        <div className="stack" style={{ gap: 2 }}>
          {mine.map((r) => (
            <div key={r.id} className="menu-item" style={{ cursor: 'default' }}>
              <BellRing size={14} aria-hidden />
              <span style={{ flex: 1 }}>{fmtInstant(r.remindAt)}</span>
              <button className="icon-btn" aria-label="Delete reminder" onClick={() => act(() => api.deleteReminder(r.id))}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {mine.length > 0 && <div className="menu-sep" />}
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              className="menu-item"
              onClick={() => {
                add(p.at);
                close();
              }}
            >
              {p.label}
            </button>
          ))}
          <div className="menu-sep" />
          <form
            className="row"
            style={{ padding: 4, flexWrap: 'nowrap' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!custom) return;
              add(new Date(custom).toISOString());
              setCustom('');
              close();
            }}
          >
            <input
              type="datetime-local"
              className="input"
              aria-label="Custom reminder time"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
            <button className="btn" type="submit" disabled={!custom}>
              Add
            </button>
          </form>
          <div className="muted small" style={{ padding: '2px 8px 4px' }}>Sent by email to you only.</div>
        </div>
      )}
    </Popover>
  );
}
