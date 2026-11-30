import { useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { CALENDAR_MARK, calendarFeedUrl, NO_CATEGORY, tagEmoji, type CalendarKind } from '../../shared/calendar';
import { PALETTE_HEX } from '../../shared/palette';
import { CommitInput, Segmented } from '../components/ui';
import { api, getDevUser, setDevUser, useAct } from '../lib/api';
import { colorVar, projectTagsIn, type Model } from '../lib/model';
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
          Each line below is its own calendar, one per {model.colorGroup?.name.toLowerCase() ?? 'category'} for milestones and one for todos, so your calendar app shows or hides each one and colors it like the {model.colorGroup?.name.toLowerCase() ?? 'category'}. Event titles start with {CALENDAR_MARK.milestones} for a milestone, {CALENDAR_MARK.done} for a done milestone or {CALENDAR_MARK.todos} for a todo, then the {model.colorGroup?.name.toLowerCase() ?? 'category'}'s icon and the project name. Set each icon on the Tags page. The links work without signing in, so keep them private. A new link replaces all of them.
        </p>
        {me.calendarUrl ? (
          <>
            <CalendarFeeds model={model} base={me.calendarUrl} />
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

type FeedApp = 'google' | 'apple' | 'copy';
const FEED_APP_KEY = 'organizer.feedApp';

const FEED_HINT: Record<FeedApp, string> = {
  google:
    'Google Calendar keeps the name of each calendar but picks its own color. After adding one, open its options in the left column, press + under the colors and paste the hex code shown here. Google refreshes subscribed calendars a few times a day.',
  apple: 'Calendar opens a subscription dialog for each link. Set Auto-refresh to Every hour. Calendar can take the color from the feed, and the hex code shown here sets it by hand.',
  copy: 'In Outlook, choose Add calendar, then Subscribe from web, and paste the link. Give it the hex code shown here as its color.',
};

const KIND_LABEL: Record<CalendarKind, string> = { milestones: 'Milestones', todos: 'Todos' };

/** One subscribe link per category and kind, since calendar apps color and toggle whole calendars. */
function CalendarFeeds({ model, base }: { model: Model; base: string }) {
  const [app, setApp] = useState<FeedApp>(() => {
    try {
      const saved = localStorage.getItem(FEED_APP_KEY);
      return saved === 'apple' || saved === 'copy' ? saved : 'google';
    } catch {
      return 'google';
    }
  });
  const choose = (next: FeedApp) => {
    setApp(next);
    try {
      localStorage.setItem(FEED_APP_KEY, next);
    } catch {
      // The choice only lasts for this visit.
    }
  };

  const group = model.colorGroup;
  const open = model.data.projects.filter((p) => p.status !== 'archived');
  const uncategorized = group ? open.some((p) => projectTagsIn(model, p, group.id).length === 0) : false;
  const rows = [
    ...(group?.tags ?? []).map((t) => ({ key: t.id, name: t.name, color: t.color as string, emoji: tagEmoji(t.icon) })),
    ...(uncategorized ? [{ key: NO_CATEGORY, name: `No ${group!.name.toLowerCase()}`, color: 'neutral', emoji: '' }] : []),
  ];

  return (
    <>
      <div className="row">
        <span className="small secondary">Add to</span>
        <Segmented
          label="Calendar app"
          value={app}
          onChange={choose}
          options={[
            { value: 'google', label: 'Google' },
            { value: 'apple', label: 'Apple' },
            { value: 'copy', label: 'Copy link' },
          ]}
        />
      </div>
      <p className="small secondary" style={{ margin: 0 }}>
        {FEED_HINT[app]}
      </p>
      <div className="feeds">
        {rows.map((r) => {
          const hex = (PALETTE_HEX[r.color] ?? PALETTE_HEX.neutral).toUpperCase();
          return (
            <div className="feed-row" key={r.key}>
              <div className="feed-name">
                <span className="swatch" style={{ background: colorVar(r.color) }} />
                <span>
                  {r.emoji && <span aria-hidden>{r.emoji} </span>}
                  {r.name}
                </span>
                <button
                  className="feed-hex nums"
                  title={`Copy ${hex}`}
                  onClick={() => navigator.clipboard.writeText(hex).then(() => toast(`Copied ${hex}`))}
                >
                  {hex}
                </button>
              </div>
              {(['milestones', 'todos'] as const).map((kind) => (
                <FeedLink key={kind} app={app} kind={kind} name={`${r.name} · ${KIND_LABEL[kind]}`} url={calendarFeedUrl(base, { kind, category: r.key })} />
              ))}
            </div>
          );
        })}
        <div className="feed-row">
          <div className="feed-name">
            <span>All projects</span>
          </div>
          {(['milestones', 'todos'] as const).map((kind) => (
            <FeedLink key={kind} app={app} kind={kind} name={`All projects · ${KIND_LABEL[kind]}`} url={calendarFeedUrl(base, { kind })} />
          ))}
        </div>
      </div>
      <div className="row">
        <span className="small secondary">Or one calendar with everything</span>
        <FeedLink app={app} name="Everything" url={base} />
      </div>
    </>
  );
}

function FeedLink({ app, kind, name, url }: { app: FeedApp; kind?: CalendarKind; name: string; url: string }) {
  const label = kind ? `${CALENDAR_MARK[kind]} ${KIND_LABEL[kind]}` : 'Everything';
  const webcal = url.replace(/^https?:\/\//, 'webcal://');
  if (app === 'copy') {
    return (
      <button className="btn" aria-label={`Copy the ${name} link`} onClick={() => navigator.clipboard.writeText(url).then(() => toast(`Copied the ${name} link`))}>
        <Copy size={14} /> {label}
      </button>
    );
  }
  const href = app === 'google' ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` : webcal;
  return (
    <a className="btn" href={href} target={app === 'google' ? '_blank' : undefined} rel="noreferrer" aria-label={`Add ${name} to ${app === 'google' ? 'Google' : 'Apple'} Calendar`}>
      {label}
    </a>
  );
}
