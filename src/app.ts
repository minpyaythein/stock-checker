import { Hono } from 'hono';
import { api } from './api';
import type { Env } from './types';

export const app = new Hono<{ Bindings: Env }>();

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api', api);
