export interface Env {
  DB: D1Database;
  MAILER?: SendEmail;
  APP_URL: string;
  /** Access team domain, e.g. "yourteam.cloudflareaccess.com". */
  ACCESS_TEAM_DOMAIN: string;
  /** Application Audience (AUD) tag of the Access application. */
  ACCESS_AUD: string;
  /** Optional comma-separated allowlist checked after Access. Empty means Access alone decides. */
  ALLOWED_EMAILS: string;
  MAIL_FROM: string;
  /** Local development only. Ignored for any hostname other than localhost. */
  DEV_USER_EMAIL?: string;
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
  Variables: { user: UserRow; dev: boolean };
};
