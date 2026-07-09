import type { Alert } from './alerts';
import { formatPrice } from './money';
import type { Product } from './types';

export function formatAlertContent(product: Product, alerts: Alert[]): string {
  const lines = alerts.map((alert) => {
    switch (alert.type) {
      case 'restock':
        return `🎉 **${product.name}** is back in stock!`;
      case 'price_drop':
        return `📉 **${product.name}** price drop: ${formatPrice(alert.from, alert.currency)} → ${formatPrice(alert.to, alert.currency)}`;
      case 'price_rise':
        return `📈 **${product.name}** price rise: ${formatPrice(alert.from, alert.currency)} → ${formatPrice(alert.to, alert.currency)}`;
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
