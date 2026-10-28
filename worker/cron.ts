import { addDays, localParts } from './db';
import type { Env, UserRow } from './env';
import { emailHtml, escapeHtml, sendMail } from './mail';

export async function runScheduled(env: Env, now: Date) {
  await sendDueReminders(env, now);
  await sendDigests(env, now);
}

interface DueReminder {
  id: string;
  project_id: string;
  note: string;
  email: string;
  notify_email: number;
  project_title: string;
  todo_title: string | null;
  todo_due: string | null;
  milestone_title: string | null;
  milestone_date: string | null;
}

/** Sends every pending reminder whose time has come. The membership join drops reminders on projects the user left. */
async function sendDueReminders(env: Env, now: Date) {
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.project_id, r.note, u.email, u.notify_email, p.title AS project_title,
            t.title AS todo_title, t.due_date AS todo_due, m.title AS milestone_title, m.date AS milestone_date
     FROM reminders r
     JOIN users u ON u.id = r.user_id
     JOIN projects p ON p.id = r.project_id
     JOIN project_members pm ON pm.project_id = r.project_id AND pm.user_id = r.user_id
     LEFT JOIN todos t ON t.id = r.todo_id
     LEFT JOIN milestones m ON m.id = r.milestone_id
     WHERE r.sent_at IS NULL AND r.remind_at <= ?
     ORDER BY r.remind_at
     LIMIT 50`,
  )
    .bind(now.toISOString())
    .all<DueReminder>();

  for (const r of results) {
    if (r.notify_email === 1) {
      const subject = r.todo_title ?? r.milestone_title ?? r.project_title;
      const when = r.todo_due ?? r.milestone_date;
      const kind = r.todo_title ? 'Todo' : r.milestone_title ? 'Milestone' : 'Project';
      const lines = [
        `${kind}: ${subject}`,
        `Project: ${r.project_title}`,
        when ? `Date: ${when}` : '',
        r.note ? `Note: ${r.note}` : '',
        `${env.APP_URL}/projects/${r.project_id}`,
      ].filter(Boolean);
      const html = emailHtml(
        `Reminder: ${subject}`,
        `<p style="margin:0 0 8px">${escapeHtml(kind)} in <a href="${env.APP_URL}/projects/${r.project_id}" style="color:#2a78d6">${escapeHtml(r.project_title)}</a></p>
         ${when ? `<p style="margin:0 0 8px">Date: <strong>${escapeHtml(when)}</strong></p>` : ''}
         ${r.note ? `<p style="margin:0">${escapeHtml(r.note)}</p>` : ''}`,
        env.APP_URL,
      );
      try {
        await sendMail(env, { to: r.email, subject: `Reminder: ${subject}`, text: lines.join('\n'), html });
      } catch (err) {
        console.error('Reminder email failed', r.id, err);
        continue; // retried on the next run
      }
    }
    await env.DB.prepare('UPDATE reminders SET sent_at = ? WHERE id = ?').bind(now.toISOString(), r.id).run();
  }
}

interface DigestTodo {
  title: string;
  due_date: string;
  project_id: string;
  project_title: string;
}
interface DigestMilestone {
  title: string;
  date: string;
  project_id: string;
  project_title: string;
}

/** Once a day, at the user's chosen local hour: overdue and next-7-day todos and milestones. */
async function sendDigests(env: Env, now: Date) {
  const { results: users } = await env.DB.prepare(
    'SELECT * FROM users WHERE notify_email = 1 AND digest_hour IS NOT NULL',
  ).all<UserRow>();

  for (const user of users) {
    let local: { date: string; hour: number };
    try {
      local = localParts(now, user.timezone);
    } catch {
      continue;
    }
    if (local.hour !== user.digest_hour || user.last_digest_on === local.date) continue;

    const horizon = addDays(local.date, 7);
    const [todos, milestones] = await env.DB.batch([
      env.DB.prepare(
        `SELECT t.title, t.due_date, t.project_id, p.title AS project_title FROM todos t
         JOIN projects p ON p.id = t.project_id
         JOIN project_members pm ON pm.project_id = t.project_id AND pm.user_id = ?1
         WHERE t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date <= ?2
           AND (t.assignee_id = ?1 OR t.assignee_id IS NULL) AND p.status IN ('idea', 'active', 'paused')
         ORDER BY t.due_date`,
      ).bind(user.id, horizon),
      env.DB.prepare(
        `SELECT m.title, m.date, m.project_id, p.title AS project_title FROM milestones m
         JOIN projects p ON p.id = m.project_id
         JOIN project_members pm ON pm.project_id = m.project_id AND pm.user_id = ?1
         WHERE m.done_at IS NULL AND m.date <= ?2 AND p.status IN ('idea', 'active', 'paused')
         ORDER BY m.date`,
      ).bind(user.id, horizon),
    ]);
    const dueTodos = todos.results as DigestTodo[];
    const dueMilestones = milestones.results as DigestMilestone[];

    if (dueTodos.length || dueMilestones.length) {
      const label = (date: string) => (date < local.date ? `overdue since ${date}` : date === local.date ? 'today' : date);
      const textLines = [
        ...dueMilestones.map((m) => `Milestone: ${m.title} (${m.project_title}), ${label(m.date)}`),
        ...dueTodos.map((t) => `Todo: ${t.title} (${t.project_title}), ${label(t.due_date)}`),
      ];
      const row = (title: string, project: string, projectId: string, date: string) =>
        `<li style="margin:0 0 6px">${escapeHtml(title)} <span style="color:#52514e">in <a href="${env.APP_URL}/projects/${projectId}" style="color:#2a78d6">${escapeHtml(project)}</a>, ${escapeHtml(label(date))}</span></li>`;
      const section = (heading: string, items: string[]) =>
        items.length ? `<h2 style="font-size:14px;margin:16px 0 8px">${heading}</h2><ul style="padding-left:18px;margin:0">${items.join('')}</ul>` : '';
      const html = emailHtml(
        `Your week ahead, ${local.date}`,
        section('Milestones', dueMilestones.map((m) => row(m.title, m.project_title, m.project_id, m.date))) +
          section('Todos', dueTodos.map((t) => row(t.title, t.project_title, t.project_id, t.due_date))),
        env.APP_URL,
      );
      try {
        await sendMail(env, { to: user.email, subject: `Week ahead: ${textLines.length} items`, text: textLines.join('\n'), html });
      } catch (err) {
        console.error('Digest email failed', user.id, err);
        continue;
      }
    }
    await env.DB.prepare('UPDATE users SET last_digest_on = ? WHERE id = ?').bind(local.date, user.id).run();
  }
}
