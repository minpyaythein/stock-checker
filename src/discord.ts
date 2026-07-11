import type { Alert } from './alerts';
import { formatPrice } from './money';
import type { Env, Product } from './types';

/** Each alert kind has its own Discord channel (webhook); unset = kind disabled. */
export function webhookFor(env: Env, type: Alert['type']): string | undefined {
  switch (type) {
    case 'in_stock':
      return env.DISCORD_WEBHOOK_STOCK;
    case 'price_drop':
      return env.DISCORD_WEBHOOK_PRICE;
    case 'check_broken':
      return env.DISCORD_WEBHOOK_ERROR;
  }
}

/**
 * Route alerts to their per-kind channels (one POST per channel).
 * Returns the alerts whose delivery was actually attempted, so the caller
 * can stamp reminder clocks only for kinds that have a channel configured.
 */
export async function dispatchAlerts(env: Env, product: Product, alerts: Alert[]): Promise<Alert[]> {
  const attempted: Alert[] = [];
  const byChannel = new Map<string, Alert[]>();
  for (const alert of alerts) {
    const url = webhookFor(env, alert.type);
    if (!url) continue;
    byChannel.set(url, [...(byChannel.get(url) ?? []), alert]);
    attempted.push(alert);
  }
  for (const [url, group] of byChannel) {
    await sendDiscordAlerts(url, product, group);
  }
  return attempted;
}

export function formatAlertContent(product: Product, alerts: Alert[]): string {
  const lines = alerts.map((alert) => {
    switch (alert.type) {
      case 'in_stock':
        return `🎉 **${product.name}** is in stock!`;
      case 'price_drop':
        return `📉 **${product.name}** is ${formatPrice(alert.price, alert.currency)} — at or below your target ${formatPrice(alert.target, alert.currency)}`;
      case 'check_broken':
        return `⚠️ **${product.name}** can't be checked anymore (${alert.error}). I'll keep retrying quietly.`;
    }
  });
  lines.push(product.url);
  return lines.join('\n');
}

/** Fire-and-forget: alert delivery must never break a check run. */
export async function sendDiscordAlerts(webhookUrl: string, product: Product, alerts: Alert[]): Promise<void> {
  if (alerts.length === 0) return;
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: formatAlertContent(product, alerts) }),
    });
    if (!res.ok) console.error(`discord webhook failed: HTTP ${res.status}`);
  } catch (err) {
    console.error('discord webhook failed:', err);
  }
}
