import type { OAuthHelpers } from '@cloudflare/workers-oauth-provider';

export interface Env {
  DB: D1Database;
  MAILER?: SendEmail;
  APP_URL: string;
  /** Access team domain, e.g. "yourteam.cloudflareaccess.com". */
  ACCESS_TEAM_DOMAIN: string;
  /** Application Audience (AUD) tag of the Access application. */
  ACCESS_AUD: string;
  /**
   * Optional comma-separated allowlist checked after Access, kept as a Worker secret so it stays
   * out of the code. Unset or empty means Access alone decides.
   */
  ALLOWED_EMAILS?: string;
  MAIL_FROM: string;
  /** Local development only. Ignored for any hostname other than localhost. */
  DEV_USER_EMAIL?: string;
  /**
   * Client ID (a var in wrangler.jsonc) and client secret (a Worker secret) of the Access for SaaS
   * (OIDC) application that signs people in to the MCP connector. Without the secret the
   * connector's sign-in reports that it is not set up, and the rest of the app works as before.
   */
  ACCESS_CLIENT_ID?: string;
  ACCESS_CLIENT_SECRET?: string;
  /** Grants, clients and tokens of the MCP connector's OAuth server. */
  OAUTH_KV: KVNamespace;
  /** Helpers the OAuth provider adds to env for the sign-in routes in worker/oauth.ts. */
  OAUTH_PROVIDER: OAuthHelpers;
}

/** What a connector's access token carries, set when the person signs in. */
export interface McpProps {
  email: string;
  /** The client's registered name, such as Claude, recorded with each change it makes. */
  client?: string;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  timezone: string;
  notify_email: number;
  digest_hour: number | null;
  last_digest_on: string | null;
  calendar_token: string | null;
  created_at: string;
}

export type AppEnv = {
  Bindings: Env;
  /** `via` names the MCP client a request came through. It is unset for the app. */
  Variables: { user: UserRow; dev: boolean; via?: string };
};
