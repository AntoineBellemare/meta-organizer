import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { devEmail, isAllowed, userFor } from './auth';
import type { AppEnv, Env, McpProps } from './env';

/**
 * Sign-in pages for the MCP connector. The OAuth provider in worker/index.ts serves the token,
 * registration and discovery endpoints itself and sends /oauth/authorize here. The person
 * approves the client on a consent page, signs in through the Access for SaaS application,
 * and comes back to /oauth/callback, which issues the grant for their organizer account.
 * On localhost with DEV_USER_EMAIL, approval completes directly as the dev user.
 */
export const oauth = new Hono<AppEnv>();

const CALLBACK = '/oauth/callback';
const SCOPE = 'openid email profile';

/** Endpoints of the Access for SaaS application, derived from the team domain and its client ID. */
function accessOidc(env: Env) {
  const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const base = `https://${team}/cdn-cgi/access/sso/oidc/${env.ACCESS_CLIENT_ID}`;
  return { team, authorization: `${base}/authorization`, token: `${base}/token`, jwks: `${base}/jwks` };
}

const jwksByUrl = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

// ---------------------------------------------------------------- consent

oauth.get('/authorize', async (c) => {
  try {
    const helpers = c.env.OAUTH_PROVIDER;
    const request = await helpers.parseAuthRequest(c.req.raw);
    const about = await helpers.describeConsent(request);
    const { handle, headers } = await helpers.beginConsent(request);
    headers.set('content-type', 'text/html; charset=utf-8');
    return new Response(consentPage(about, handle), { headers });
  } catch (err) {
    return page(c, 400, 'This sign-in link does not work', errorText(err));
  }
});

oauth.post('/authorize', async (c) => {
  const helpers = c.env.OAUTH_PROVIDER;
  const form = await c.req.formData();
  const handle = String(form.get('handle') ?? '');
  try {
    if (form.get('action') !== 'approve') {
      const denied = await helpers.denyConsent(c.req.raw, handle);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    const approved = await helpers.approveConsent(c.req.raw, handle);

    // Local development signs in as the dev user, since Access cannot reach localhost.
    const dev = devEmail(c.req.raw, c.env);
    if (dev) return complete(c.env, approved.request, dev, approved.headers);

    if (!c.env.ACCESS_CLIENT_ID || !c.env.ACCESS_CLIENT_SECRET) {
      return page(c, 503, 'The connector is not set up yet', 'ACCESS_CLIENT_ID and ACCESS_CLIENT_SECRET are missing on the Worker.');
    }
    const verifier = randomToken();
    const upstream = await helpers.beginUpstream(approved.request, { data: { verifier }, headers: approved.headers });
    const access = accessOidc(c.env);
    const target = new URL(access.authorization);
    target.search = new URLSearchParams({
      response_type: 'code',
      client_id: c.env.ACCESS_CLIENT_ID,
      redirect_uri: new URL(CALLBACK, c.req.url).href,
      scope: SCOPE,
      state: upstream.state,
      code_challenge: await sha256Base64Url(verifier),
      code_challenge_method: 'S256',
    }).toString();
    upstream.headers.set('location', target.href);
    return new Response(null, { status: 302, headers: upstream.headers });
  } catch (err) {
    return page(c, 400, 'The sign-in could not continue', errorText(err));
  }
});

// ---------------------------------------------------------------- Access callback

oauth.get('/callback', async (c) => {
  try {
    const resumed = await c.env.OAUTH_PROVIDER.finishUpstream<{ verifier: string }>(c.req.raw);
    const failure = c.req.query('error');
    if (failure) return page(c, 400, 'Access did not sign you in', c.req.query('error_description') ?? failure);
    const code = c.req.query('code');
    if (!code) return page(c, 400, 'Access did not sign you in', 'The callback had no code.');

    const access = accessOidc(c.env);
    const res = await fetch(access.token, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: c.env.ACCESS_CLIENT_ID ?? '',
        client_secret: c.env.ACCESS_CLIENT_SECRET ?? '',
        redirect_uri: new URL(CALLBACK, c.req.url).href,
        code_verifier: resumed.data.verifier,
      }),
    });
    const tokens = (await res.json().catch(() => ({}))) as { id_token?: string; error_description?: string; error?: string };
    if (!res.ok || !tokens.id_token) {
      return page(c, 502, 'Access did not return an identity', tokens.error_description ?? tokens.error ?? `Status ${res.status}`);
    }

    let jwks = jwksByUrl.get(access.jwks);
    if (!jwks) {
      jwks = createRemoteJWKSet(new URL(access.jwks));
      jwksByUrl.set(access.jwks, jwks);
    }
    const { payload } = await jwtVerify(tokens.id_token, jwks, { audience: c.env.ACCESS_CLIENT_ID });
    if (typeof payload.iss !== 'string' || !payload.iss.startsWith(`https://${access.team}`)) {
      return page(c, 401, 'Access did not sign you in', 'The identity came from an unexpected issuer.');
    }
    if (typeof payload.email !== 'string') return page(c, 401, 'Access did not sign you in', 'The identity has no email.');
    return complete(c.env, resumed.request, payload.email.toLowerCase(), resumed.headers);
  } catch (err) {
    return page(c, 400, 'The sign-in could not finish', errorText(err));
  }
});

/** Issues the grant for an allowed person and sends the browser back to the client. */
async function complete(env: Env, request: Parameters<Env['OAUTH_PROVIDER']['completeAuthorization']>[0]['request'], email: string, headers: Headers) {
  if (!isAllowed(email, env)) {
    headers.set('content-type', 'text/html; charset=utf-8');
    return new Response(html('This account has no access', `${email} is not on the organizer's list.`), { status: 403, headers });
  }
  const user = await userFor(env.DB, email);
  const client = await env.OAUTH_PROVIDER.lookupClient(request.clientId).catch(() => null);
  const props: McpProps = { email, client: client?.clientName?.slice(0, 80) || undefined };
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request,
    userId: user.id,
    metadata: { label: email },
    scope: request.scope,
    props,
  });
  headers.set('location', redirectTo);
  return new Response(null, { status: 302, headers });
}

// ---------------------------------------------------------------- helpers

function randomToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function sha256Base64Url(value: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}

function base64Url(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

function page(c: Context<AppEnv>, status: ContentfulStatusCode, title: string, detail: string) {
  return c.html(html(title, detail), status);
}

type ConsentAbout = Awaited<ReturnType<Env['OAUTH_PROVIDER']['describeConsent']>>;

function consentPage(about: ConsentAbout, handle: string): string {
  const name = escape(about.clientDomain ?? about.clientName);
  const body = `
    <p><strong>${name}</strong> asks to use your organizer. It will be able to read your projects, milestones and todos, and to create and change them with the same rights you have.</p>
    <p class="muted">After approval, its access goes to <strong>${escape(about.redirectHost)}</strong>.${
      about.redirectIsLoopback ? ' That address is on this computer, where any local program could receive it.' : ''
    } Next, Cloudflare Access asks you to sign in.</p>
    <form method="post" action="/oauth/authorize">
      <input type="hidden" name="handle" value="${escape(handle)}">
      <button name="action" value="approve" class="primary">Approve</button>
      <button name="action" value="deny">Deny</button>
    </form>`;
  return html('Connect to the organizer', body, true);
}

/** A small standalone page in the app's neutral style, light or dark with the system. */
function html(title: string, body: string, raw = false): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f5f1; --card: #ffffff; --text: #1d1d1b; --muted: #6f6e68; --border: #e3e1da; --accent: #1d1d1b; --on-accent: #ffffff; }
  @media (prefers-color-scheme: dark) { :root { --bg: #121211; --card: #1c1c1a; --text: #ecebe6; --muted: #a3a29b; --border: #2e2d2a; --accent: #ecebe6; --on-accent: #121211; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, sans-serif; }
  main { box-sizing: border-box; width: min(440px, calc(100vw - 32px)); padding: 24px; border: 1px solid var(--border); border-radius: 12px; background: var(--card); }
  h1 { margin: 0 0 12px; font-size: 18px; }
  .muted { color: var(--muted); }
  form { display: flex; gap: 8px; margin-top: 20px; }
  button { height: 36px; padding: 0 16px; border: 1px solid var(--border); border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
  button.primary { background: var(--accent); border-color: transparent; color: var(--on-accent); }
</style>
</head>
<body><main><h1>${escape(title)}</h1>${raw ? body : `<p>${escape(body)}</p>`}</main></body>
</html>`;
}
