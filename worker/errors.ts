import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

/** JSON error responses shared by the public app and the API calls the MCP tools make. */
export function errorResponse(err: Error, c: Context) {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (/UNIQUE constraint failed/.test(err.message)) return c.json({ error: 'That name is already taken' }, 409);
  console.error(err);
  return c.json({ error: 'Internal error' }, 500);
}
