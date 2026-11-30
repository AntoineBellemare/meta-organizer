import OAuthProvider from '@cloudflare/workers-oauth-provider';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { api } from './api';
import { devEmail, isAllowed, requireUser, userFor } from './auth';
import { calendarFeed } from './calendar';
import { runScheduled } from './cron';
import type { AppEnv, Env, McpProps } from './env';
import { errorResponse } from './errors';
import { handleMcp } from './mcp';
import { oauth } from './oauth';

const app = new Hono<AppEnv>();

app.use('*', secureHeaders());

// Token-authenticated calendar feed. Everything under /api requires a signed-in user.
app.get('/cal/:file', calendarFeed);
// Sign-in pages of the MCP connector. The OAuth provider below routes /oauth/authorize here.
app.route('/oauth', oauth);
app.use('/api/*', requireUser);
app.route('/api', api);

app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError(errorResponse);

/** /mcp with a valid access token. The token's props name the person who signed in. */
const mcpHandler = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const { email, client } = ctx.props as McpProps;
    if (!isAllowed(email, env)) return Response.json({ error: 'This account has no access' }, { status: 403 });
    return handleMcp(request, env, await userFor(env.DB, email), client || 'Connector');
  },
};

/**
 * OAuth 2.1 server for MCP clients such as Claude. It serves discovery, client registration
 * and tokens, checks the bearer token on /mcp, and hands every other request to the app.
 * Built on first use, since the protected resource URL comes from APP_URL.
 */
let provider: OAuthProvider<Env> | undefined;
function oauthProvider(env: Env): OAuthProvider<Env> {
  return (provider ??= new OAuthProvider<Env>({
    apiRoute: '/mcp',
    apiHandler: mcpHandler,
    defaultHandler: { fetch: (request, env, ctx) => app.fetch(request, env, ctx) },
    authorizeEndpoint: '/oauth/authorize',
    tokenEndpoint: '/oauth/token',
    clientRegistrationEndpoint: '/oauth/register',
    resourceMetadata: { resource: `${env.APP_URL}/mcp`, resource_name: 'Organizer' },
  }));
}

export default {
  async fetch(request, env, ctx) {
    // On localhost, /mcp without a token answers as the dev user, so tools can be tried without signing in.
    const dev = devEmail(request, env);
    if (dev && new URL(request.url).pathname === '/mcp' && !request.headers.has('authorization')) {
      if (!isAllowed(dev, env)) return Response.json({ error: 'This account has no access' }, { status: 403 });
      return handleMcp(request, env, await userFor(env.DB, dev), 'Local MCP client');
    }
    return oauthProvider(env).fetch(request, env, ctx);
  },
  scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduled(env, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
