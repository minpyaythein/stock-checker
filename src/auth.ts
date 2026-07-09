import { createMiddleware } from 'hono/factory';
import type { Env } from './types';

export const adminOnly = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || token !== c.env.ADMIN_PASSWORD) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  await next();
});
