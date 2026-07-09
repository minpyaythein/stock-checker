import { fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fetchPage } from '../src/fetcher';

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('fetchPage', () => {
  it('returns html on 200 and sends a User-Agent', async () => {
    fetchMock
      .get('https://shop.example')
      .intercept({
        path: '/item',
        headers: { 'user-agent': (ua) => ua.includes('StockChecker') },
      })
      .reply(200, '<html>hi</html>');
    expect(await fetchPage('https://shop.example/item')).toEqual({ ok: true, html: '<html>hi</html>' });
  });

  it('maps non-200 responses to an error result', async () => {
    fetchMock.get('https://shop.example').intercept({ path: '/gone' }).reply(404, 'nope');
    expect(await fetchPage('https://shop.example/gone')).toEqual({ ok: false, error: 'HTTP 404' });
  });

  it('maps network failures to an error result instead of throwing', async () => {
    fetchMock.get('https://down.example').intercept({ path: '/' }).replyWithError(new Error('connect timeout'));
    const result = await fetchPage('https://down.example/');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('timeout');
  });
});
