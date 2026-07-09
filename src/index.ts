import { app } from './app';
import { runAllChecks } from './checker';
import type { Env } from './types';

export default {
  fetch: app.fetch,
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runAllChecks(env));
  },
} satisfies ExportedHandler<Env>;
