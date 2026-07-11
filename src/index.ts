import { app } from './app';
import { runAllChecks } from './checker';
import { getSetting } from './db';
import { DEFAULT_SCHEDULE, shouldRunNow } from './schedule';
import type { Env, Schedule } from './types';

export default {
  fetch: app.fetch,
  async scheduled(controller, env, ctx) {
    // The cron fires every 15 min (the schedule's finest granularity);
    // the stored schedule decides whether this tick actually checks.
    // Any other cron spec means a manual trigger (wrangler dev's
    // /__scheduled?cron=manual) and bypasses the gate.
    ctx.waitUntil(
      (async () => {
        const isProductionTick = controller.cron === '*/15 * * * *';
        const schedule = (await getSetting<Schedule>(env.DB, 'schedule')) ?? DEFAULT_SCHEDULE;
        if (!isProductionTick || shouldRunNow(schedule, new Date(controller.scheduledTime))) {
          await runAllChecks(env);
        }
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
