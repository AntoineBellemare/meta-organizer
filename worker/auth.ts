import { createMiddleware } from 'hono/factory';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { AppEnv, Env, UserRow } from './env';
import { newId } from './db';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const jwksByIssuer = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/**
 * The stand-in email on localhost when DEV_USER_EMAIL is set, or null anywhere else.
 * The X-Dev-User header switches user to test sharing.
 */
export function devEmail(request: Request, env: Env): string | null {
  const { hostname } = new URL(request.url);
  if (!env.DEV_USER_EMAIL || !LOCAL_HOSTS.has(hostname)) return null;
  return (request.headers.get('x-dev-user') || env.DEV_USER_EMAIL).trim().toLowerCase();
}

/**
 * Identifies the caller from the Cloudflare Access JWT. On localhost, DEV_USER_EMAIL
 * stands in for Access.
 */
async function callerEmail(request: Request, env: Env): Promise<{ email: string; dev: boolean } | null> {
  const dev = devEmail(request, env);
  if (dev) return { email: dev, dev: true };

  const token = request.headers.get('cf-access-jwt-assertion');
  const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!token || !team || !env.ACCESS_AUD) return null;

  const issuer = `https://${team}`;
  let jwks = jwksByIssuer.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksByIssuer.set(issuer, jwks);
  }
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD });
    return typeof payload.email === 'string' ? { email: payload.email.toLowerCase(), dev: false } : null;
  } catch {
    return null;
  }
}

export function isAllowed(email: string, env: Env) {
  const allowed = (env.ALLOWED_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return allowed.length === 0 || allowed.includes(email);
}

/** Finds the user row for an email, creating it on first sign-in. */
export async function userFor(db: D1Database, email: string): Promise<UserRow> {
  const existing = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();
  if (existing) return existing;

  const local = email.split('@')[0] ?? email;
  const name = local.charAt(0).toUpperCase() + local.slice(1);
  await db
    .prepare('INSERT OR IGNORE INTO users (id, email, name) VALUES (?, ?, ?)')
    .bind(newId(), email, name)
    .run();
  return (await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>())!;
}

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const caller = await callerEmail(c.req.raw, c.env);
  if (!caller) return c.json({ error: 'Not signed in' }, 401);
  if (!isAllowed(caller.email, c.env)) return c.json({ error: 'This account has no access' }, 403);
  c.set('user', await userFor(c.env.DB, caller.email));
  c.set('dev', caller.dev);
  await next();
});
