import { fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { formatAlertContent, sendDiscordAlerts } from '../src/discord';
import type { Product } from '../src/types';

const product: Product = {
  id: 1,
  name: 'PS5',
  url: 'https://shop.example/ps5',
  active: 1,
  created_at: '2026-07-08T00:00:00Z',
};

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('formatAlertContent', () => {
  it('formats each alert type with the product link', () => {
    const content = formatAlertContent(product, [
      { type: 'restock' },
      { type: 'price_drop', from: 54980, to: 49980, currency: 'JPY' },
      { type: 'check_broken', error: 'HTTP 403' },
    ]);
    expect(content).toContain('🎉 **PS5** is back in stock!');
    expect(content).toContain('📉 **PS5** price drop: ¥54,980 → ¥49,980');
    expect(content).toContain("⚠️ **PS5** can't be checked anymore (HTTP 403)");
    expect(content).toContain('https://shop.example/ps5');
  });
});

describe('sendDiscordAlerts', () => {
  it('POSTs the content to the webhook', async () => {
    fetchMock
      .get('https://discord.test')
      .intercept({
        method: 'POST',
        path: '/api/webhooks/1/test',
        body: (body) => JSON.parse(String(body)).content.includes('back in stock'),
      })
      .reply(204);
    await sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, [{ type: 'restock' }]);
  });

  it('does nothing for an empty alert list', async () => {
    await sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, []);
    // assertNoPendingInterceptors in afterEach also proves no request was attempted
  });

  it('swallows webhook failures instead of throwing', async () => {
    fetchMock.get('https://discord.test').intercept({ method: 'POST', path: '/api/webhooks/1/test' }).reply(500);
    await expect(
      sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, [{ type: 'restock' }]),
    ).resolves.toBeUndefined();
  });
});
