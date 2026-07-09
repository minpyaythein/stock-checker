import { createMiddleware } from 'hono/factory';
import type { Env } from './types';

/** Decode a `Basic base64(username:password)` header into its two parts. */
function parseBasicAuth(header: string): { username: string; password: string } | null {
  if (!header.startsWith('Basic ')) return null;
  let decoded: string;
  try {
    decoded = atob(header.slice(6));
  } catch {
    return null;
  }
  const sep = decoded.indexOf(':');
  if (sep === -1) return null;
  return { username: decoded.slice(0, sep), password: decoded.slice(sep + 1) };
}

export const adminOnly = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const creds = parseBasicAuth(c.req.header('Authorization') ?? '');
  if (!creds || creds.username !== c.env.ADMIN_USERNAME || creds.password !== c.env.ADMIN_PASSWORD) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  await next();
});
