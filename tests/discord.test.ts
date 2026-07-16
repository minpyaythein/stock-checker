import { env, fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { dispatchAlerts, formatAlertContent, sendDiscordAlerts } from '../src/discord';
import type { Env, Product } from '../src/types';

const product: Product = {
  id: 1,
  name: 'PS5',
  url: 'https://shop.example/ps5',
  active: 1,
  created_at: '2026-07-08T00:00:00Z',
  target_price: null,
  target_currency: null,
  stock_notified_at: null,
  price_notified_at: null,
};

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('formatAlertContent', () => {
  it('formats each alert type with the product link', () => {
    const content = formatAlertContent(product, [
      { type: 'in_stock' },
      { type: 'price_drop', price: 49980, target: 54980, currency: 'JPY' },
      { type: 'check_broken', error: 'HTTP 403' },
    ]);
    expect(content).toContain('🎉 **PS5** is in stock!');
    expect(content).toContain('📉 **PS5** is ¥49,980 — at or below your target ¥54,980');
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
        body: (body) => JSON.parse(String(body)).content.includes('in stock'),
      })
      .reply(204);
    await sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, [{ type: 'in_stock' }]);
  });

  it('does nothing for an empty alert list', async () => {
    await sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, []);
    // assertNoPendingInterceptors in afterEach also proves no request was attempted
  });

  it('swallows webhook failures instead of throwing', async () => {
    fetchMock.get('https://discord.test').intercept({ method: 'POST', path: '/api/webhooks/1/test' }).reply(500);
    await expect(
      sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, [{ type: 'in_stock' }]),
    ).resolves.toBeUndefined();
  });
});

describe('dispatchAlerts (per-kind channels)', () => {
  it('routes each alert kind to its own channel', async () => {
    const expectChannel = (path: string, match: string) =>
      fetchMock
        .get('https://discord.test')
        .intercept({ method: 'POST', path, body: (b) => JSON.parse(String(b)).content.includes(match) })
        .reply(204);
    expectChannel('/api/webhooks/1/stock', 'in stock');
    expectChannel('/api/webhooks/2/price', 'below your target');
    expectChannel('/api/webhooks/3/error', "can't be checked");

    const attempted = await dispatchAlerts(env, product, [
      { type: 'in_stock' },
      { type: 'price_drop', price: 49980, target: 54980, currency: 'JPY' },
      { type: 'check_broken', error: 'HTTP 403' },
    ]);
    expect(attempted).toHaveLength(3);
    // afterEach assertNoPendingInterceptors proves all three channels got a POST
  });

  it('skips kinds whose channel is not configured and reports only attempted ones', async () => {
    const noPriceChannel: Env = { ...env, DISCORD_WEBHOOK_PRICE: undefined };
    fetchMock
      .get('https://discord.test')
      .intercept({ method: 'POST', path: '/api/webhooks/1/stock' })
      .reply(204);

    const attempted = await dispatchAlerts(noPriceChannel, product, [
      { type: 'in_stock' },
      { type: 'price_drop', price: 49980, target: 54980, currency: 'JPY' },
    ]);
    expect(attempted).toEqual([{ type: 'in_stock' }]);
  });
});
