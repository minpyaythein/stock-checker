import type { Snapshot } from './types';

export type Alert =
  | { type: 'restock' }
  | { type: 'price_drop'; from: number; to: number; currency: string | null }
  | { type: 'price_rise'; from: number; to: number; currency: string | null }
  | { type: 'check_broken'; error: string };

const BROKEN_THRESHOLD = 3;

/**
 * Pure alert rules.
 * @param prevOk latest previous snapshot with status 'ok' (null if none) — read BEFORE curr was inserted
 * @param curr the snapshot just recorded
 * @param consecutiveFailures consecutive non-ok snapshots counting back from curr inclusive
 */
export function decideAlerts(prevOk: Snapshot | null, curr: Snapshot, consecutiveFailures: number): Alert[] {
  if (curr.status !== 'ok') {
    if (consecutiveFailures === BROKEN_THRESHOLD) {
      return [{ type: 'check_broken', error: curr.error_message ?? curr.status }];
    }
    return [];
  }
  if (!prevOk) return [];

  const alerts: Alert[] = [];
  if (prevOk.in_stock === 0 && curr.in_stock === 1) alerts.push({ type: 'restock' });
  if (
    prevOk.price !== null &&
    curr.price !== null &&
    prevOk.currency === curr.currency &&
    curr.price !== prevOk.price
  ) {
    alerts.push({
      type: curr.price < prevOk.price ? 'price_drop' : 'price_rise',
      from: prevOk.price,
      to: curr.price,
      currency: curr.currency,
    });
  }
  return alerts;
}
