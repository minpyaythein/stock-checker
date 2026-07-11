import { describe, expect, it } from 'vitest';
import { decideAlerts, type AlertContext } from '../src/alerts';
import type { Snapshot } from '../src/types';

let nextId = 1;
function snap(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    id: nextId++,
    product_id: 1,
    checked_at: '2026-07-11T12:00:00Z',
    price: 1999,
    currency: 'USD',
    in_stock: 1,
    status: 'ok',
    extraction_method: 'json-ld',
    error_message: null,
    ...overrides,
  };
}

const NOW = new Date('2026-07-11T12:00:00Z');
const ONE_HOUR_AGO = '2026-07-11T11:00:00Z';
const TWENTY_FIVE_HOURS_AGO = '2026-07-10T11:00:00Z';

function ctx(overrides: Partial<AlertContext> = {}): AlertContext {
  return {
    prevOk: null,
    curr: snap(),
    consecutiveFailures: 0,
    manual: false,
    targetPrice: null,
    targetCurrency: null,
    stockNotifiedAt: null,
    priceNotifiedAt: null,
    now: NOW,
    ...overrides,
  };
}

describe('in-stock alerts', () => {
  it('cron: fires on the out -> in transition even if notified recently', () => {
    const alerts = decideAlerts(
      ctx({ prevOk: snap({ in_stock: 0 }), curr: snap({ in_stock: 1 }), stockNotifiedAt: ONE_HOUR_AGO }),
    );
    expect(alerts).toEqual([{ type: 'in_stock' }]);
  });

  it('cron: stays quiet while in stock if notified within 24h', () => {
    const alerts = decideAlerts(
      ctx({ prevOk: snap({ in_stock: 1 }), curr: snap({ in_stock: 1 }), stockNotifiedAt: ONE_HOUR_AGO }),
    );
    expect(alerts).toEqual([]);
  });

  it('cron: reminds at most once a day while it stays in stock', () => {
    const alerts = decideAlerts(
      ctx({ prevOk: snap({ in_stock: 1 }), curr: snap({ in_stock: 1 }), stockNotifiedAt: TWENTY_FIVE_HOURS_AGO }),
    );
    expect(alerts).toEqual([{ type: 'in_stock' }]);
  });

  it('cron: first-ever check finding it in stock fires (never notified)', () => {
    expect(decideAlerts(ctx({ curr: snap({ in_stock: 1 }) }))).toEqual([{ type: 'in_stock' }]);
  });

  it('manual: always fires when in stock, even if notified minutes ago', () => {
    const alerts = decideAlerts(
      ctx({ manual: true, prevOk: snap({ in_stock: 1 }), curr: snap({ in_stock: 1 }), stockNotifiedAt: ONE_HOUR_AGO }),
    );
    expect(alerts).toEqual([{ type: 'in_stock' }]);
  });

  it('never fires when out of stock or unknown, manual or not', () => {
    expect(decideAlerts(ctx({ curr: snap({ in_stock: 0 }) }))).toEqual([]);
    expect(decideAlerts(ctx({ manual: true, curr: snap({ in_stock: 0 }) }))).toEqual([]);
    expect(decideAlerts(ctx({ manual: true, curr: snap({ in_stock: null }) }))).toEqual([]);
  });
});

describe('price-drop alerts (vs user target)', () => {
  // in_stock: 0 in curr keeps the stock rule out of these assertions
  const below = snap({ in_stock: 0, price: 4800, currency: 'USD' });

  it('fires when the price crosses to/below the target', () => {
    const alerts = decideAlerts(
      ctx({
        prevOk: snap({ price: 5500, currency: 'USD' }),
        curr: below,
        targetPrice: 5000,
        targetCurrency: 'USD',
        priceNotifiedAt: ONE_HOUR_AGO, // crossing overrides the 24h clock
      }),
    );
    expect(alerts).toEqual([{ type: 'price_drop', price: 4800, target: 5000, currency: 'USD' }]);
  });

  it('stays quiet while below target if notified within 24h (no crossing)', () => {
    const alerts = decideAlerts(
      ctx({
        prevOk: snap({ price: 4900, currency: 'USD' }),
        curr: below,
        targetPrice: 5000,
        targetCurrency: 'USD',
        priceNotifiedAt: ONE_HOUR_AGO,
      }),
    );
    expect(alerts).toEqual([]);
  });

  it('reminds once a day while it stays below target', () => {
    const alerts = decideAlerts(
      ctx({
        prevOk: snap({ price: 4900, currency: 'USD' }),
        curr: below,
        targetPrice: 5000,
        targetCurrency: 'USD',
        priceNotifiedAt: TWENTY_FIVE_HOURS_AGO,
      }),
    );
    expect(alerts).toEqual([{ type: 'price_drop', price: 4800, target: 5000, currency: 'USD' }]);
  });

  it('fires at exactly the target price', () => {
    const alerts = decideAlerts(
      ctx({ curr: snap({ in_stock: 0, price: 5000, currency: 'USD' }), targetPrice: 5000, targetCurrency: 'USD' }),
    );
    expect(alerts).toEqual([{ type: 'price_drop', price: 5000, target: 5000, currency: 'USD' }]);
  });

  it('never fires above target — price rises are silent by design', () => {
    expect(
      decideAlerts(
        ctx({
          prevOk: snap({ price: 4000, currency: 'USD' }),
          curr: snap({ in_stock: 0, price: 9000, currency: 'USD' }),
          targetPrice: 5000,
          targetCurrency: 'USD',
        }),
      ),
    ).toEqual([]);
  });

  it('never fires without a target, even on a big drop', () => {
    expect(
      decideAlerts(ctx({ prevOk: snap({ price: 9000, currency: 'USD' }), curr: below })),
    ).toEqual([]);
  });

  it('never fires across currencies or with unknown price', () => {
    expect(
      decideAlerts(
        ctx({ curr: snap({ in_stock: 0, price: 4800, currency: 'EUR' }), targetPrice: 5000, targetCurrency: 'USD' }),
      ),
    ).toEqual([]);
    expect(
      decideAlerts(
        ctx({ curr: snap({ in_stock: 0, price: null }), targetPrice: 5000, targetCurrency: 'USD' }),
      ),
    ).toEqual([]);
  });

  it('can fire together with the in-stock alert', () => {
    const alerts = decideAlerts(
      ctx({
        prevOk: snap({ in_stock: 0, price: 5500, currency: 'USD' }),
        curr: snap({ in_stock: 1, price: 4800, currency: 'USD' }),
        targetPrice: 5000,
        targetCurrency: 'USD',
      }),
    );
    expect(alerts).toEqual([
      { type: 'in_stock' },
      { type: 'price_drop', price: 4800, target: 5000, currency: 'USD' },
    ]);
  });
});

describe('broken-check alerts', () => {
  const failed = snap({ status: 'fetch_error', price: null, currency: null, in_stock: null, error_message: 'HTTP 500' });

  it('fires at exactly 3 consecutive failures, silent at 2 and 4', () => {
    expect(decideAlerts(ctx({ curr: failed, consecutiveFailures: 2 }))).toEqual([]);
    expect(decideAlerts(ctx({ curr: failed, consecutiveFailures: 3 }))).toEqual([
      { type: 'check_broken', error: 'HTTP 500' },
    ]);
    expect(decideAlerts(ctx({ curr: failed, consecutiveFailures: 4 }))).toEqual([]);
  });

  it('treats no_data as a failure and never emits stock/price alerts for it', () => {
    const noData = snap({ status: 'no_data', price: null, currency: null, in_stock: null });
    expect(decideAlerts(ctx({ curr: noData, consecutiveFailures: 3, targetPrice: 1, targetCurrency: 'USD' }))).toEqual([
      { type: 'check_broken', error: 'no_data' },
    ]);
  });
});
