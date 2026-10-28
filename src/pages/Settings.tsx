import { useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { CommitInput, Segmented } from '../components/ui';
import { api, getDevUser, setDevUser, useAct } from '../lib/api';
import type { Model } from '../lib/model';
import { applyTheme, getTheme, type ThemeChoice } from '../lib/theme';
import { toast } from '../lib/toast';

const ZONES: string[] = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['America/Toronto', 'Europe/Paris', 'UTC'];
  }
})();

export function Settings({ model }: { model: Model }) {
  const act = useAct();
  const qc = useQueryClient();
  const me = model.data.me;
  const [theme, setTheme] = useState<ThemeChoice>(getTheme());
  const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      <section className="card stack" style={{ gap: 12 }}>
        <h2>Profile</h2>
        <label className="field">
          <span>Name</span>
          <CommitInput value={me.name} onCommit={(name) => name.trim() && act(() => api.updateMe({ name: name.trim() }))} />
        </label>
        <p className="small secondary" style={{ margin: 0 }}>
          Signed in as {me.email}
        </p>
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <h2>Reminders</h2>
        <label className="row">
          <input type="checkbox" className="check" checked={me.notifyEmail} onChange={(e) => act(() => api.updateMe({ notifyEmail: e.target.checked }))} />
          Send reminders and the daily digest by email
        </label>
        <div className="row">
          <label className="field">
            <span>Daily digest</span>
            <select
              className="select"
              value={me.digestHour ?? ''}
              disabled={!me.notifyEmail}
              onChange={(e) => act(() => api.updateMe({ digestHour: e.target.value === '' ? null : Number(e.target.value) }))}
            >
              <option value="">Off</option>
              {Array.from({ length: 18 }, (_, i) => i + 5).map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ flex: 1 }}>
            <span>Time zone</span>
            <select className="select" value={me.timezone} onChange={(e) => act(() => api.updateMe({ timezone: e.target.value }))}>
              {(ZONES.includes(me.timezone) ? ZONES : [me.timezone, ...ZONES]).map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
        </div>
        {detected && detected !== me.timezone && (
          <button className="btn" style={{ alignSelf: 'start' }} onClick={() => act(() => api.updateMe({ timezone: detected }))}>
            Use this device's zone ({detected})
          </button>
        )}
        <p className="small secondary" style={{ margin: 0 }}>
          The digest lists late items and the next seven days. It skips days with nothing due.
        </p>
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <h2>Calendar feed</h2>
        <p className="small secondary" style={{ margin: 0 }}>
          Subscribe from Google Calendar or Apple Calendar to see milestones and due dates there. The link works without signing in, so keep it private. Rotating it breaks the old one.
        </p>
        {me.calendarUrl ? (
          <>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="input" style={{ flex: 1 }} readOnly value={me.calendarUrl} aria-label="Calendar feed URL" onFocus={(e) => e.target.select()} />
              <button
                className="btn"
                onClick={() => navigator.clipboard.writeText(me.calendarUrl!).then(() => toast('Calendar link copied'))}
              >
                <Copy size={14} /> Copy
              </button>
            </div>
            <div className="row">
              <button className="btn" onClick={() => act(() => api.rotateCalendar())}>
                <RefreshCw size={14} /> New link
              </button>
              <button className="btn btn-ghost btn-danger" onClick={() => act(() => api.disableCalendar())}>
                Turn off feed
              </button>
            </div>
          </>
        ) : (
          <button className="btn" style={{ alignSelf: 'start' }} onClick={() => act(() => api.rotateCalendar())}>
            Create calendar link
          </button>
        )}
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <h2>Appearance</h2>
        <Segmented
          label="Theme"
          value={theme}
          onChange={(t) => {
            setTheme(t);
            applyTheme(t);
          }}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </section>

      {me.dev && (
        <section className="card stack" style={{ gap: 12 }}>
          <h2>Local development</h2>
          <p className="small secondary" style={{ margin: 0 }}>
            Act as another user to test sharing. Production ignores this and uses Cloudflare Access.
          </p>
          <select
            className="select"
            value={getDevUser() ?? ''}
            onChange={(e) => {
              setDevUser(e.target.value || null);
              qc.resetQueries();
            }}
          >
            <option value="">Default (DEV_USER_EMAIL)</option>
            {model.data.users.map((u) => (
              <option key={u.id} value={u.email}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        </section>
      )}
    </div>
  );
}
