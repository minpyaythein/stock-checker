import type { Snapshot } from './types';

export type Alert =
  | { type: 'in_stock' }
  | { type: 'price_drop'; price: number; target: number; currency: string }
  | { type: 'check_broken'; error: string };

const BROKEN_THRESHOLD = 3;
const REMINDER_MS = 24 * 60 * 60 * 1000;

export interface AlertContext {
  /** latest previous snapshot with status 'ok' (null if none) — read BEFORE curr was inserted */
  prevOk: Snapshot | null;
  /** the snapshot just recorded */
  curr: Snapshot;
  /** consecutive non-ok snapshots counting back from curr inclusive */
  consecutiveFailures: number;
  /** true for a dashboard "Check now" click, false for a cron tick */
  manual: boolean;
  /** price-drop threshold in minor units of targetCurrency; null = price alerts off */
  targetPrice: number | null;
  targetCurrency: string | null;
  /** last time each alert kind was sent; null = never */
  stockNotifiedAt: string | null;
  priceNotifiedAt: string | null;
  now: Date;
}

function dueAgain(lastSent: string | null, now: Date): boolean {
  if (lastSent === null) return true;
  return now.getTime() - Date.parse(lastSent) >= REMINDER_MS;
}

/**
 * Pure alert rules.
 * - In stock: manual checks always ping; cron pings on the out→in transition
 *   and otherwise at most once per 24h while it stays in stock.
 * - Price drop: only with a user-set target, only in the target's currency —
 *   pings when the price crosses to/below the target, then at most once per
 *   24h while it stays there. Price rises never ping.
 * - Broken check: once, at exactly 3 consecutive failures.
 */
export function decideAlerts(ctx: AlertContext): Alert[] {
  const { prevOk, curr, manual, now } = ctx;

  if (curr.status !== 'ok') {
    if (ctx.consecutiveFailures === BROKEN_THRESHOLD) {
      return [{ type: 'check_broken', error: curr.error_message ?? curr.status }];
    }
    return [];
  }

  const alerts: Alert[] = [];

  if (curr.in_stock === 1) {
    const becameInStock = prevOk?.in_stock === 0;
    if (manual || becameInStock || dueAgain(ctx.stockNotifiedAt, now)) {
      alerts.push({ type: 'in_stock' });
    }
  }

  if (
    ctx.targetPrice !== null &&
    ctx.targetCurrency !== null &&
    curr.price !== null &&
    curr.currency === ctx.targetCurrency &&
    curr.price <= ctx.targetPrice
  ) {
    const crossed =
      prevOk !== null &&
      prevOk.price !== null &&
      prevOk.currency === ctx.targetCurrency &&
      prevOk.price > ctx.targetPrice;
    if (crossed || dueAgain(ctx.priceNotifiedAt, now)) {
      alerts.push({
        type: 'price_drop',
        price: curr.price,
        target: ctx.targetPrice,
        currency: ctx.targetCurrency,
      });
    }
  }

  return alerts;
}
