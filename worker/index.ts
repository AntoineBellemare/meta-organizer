import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { api } from './api';
import { requireUser } from './auth';
import { calendarFeed } from './calendar';
import { runScheduled } from './cron';
import type { AppEnv, Env } from './env';

const app = new Hono<AppEnv>();

app.use('*', secureHeaders());

// Token-authenticated calendar feed. Everything under /api requires a signed-in user.
app.get('/cal/:file', calendarFeed);
app.use('/api/*', requireUser);
app.route('/api', api);

app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (err instanceof Error && /UNIQUE constraint failed/.test(err.message)) {
    return c.json({ error: 'That name is already taken' }, 409);
  }
  console.error(err);
  return c.json({ error: 'Internal error' }, 500);
});

export default {
  fetch: app.fetch,
  scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduled(env, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
