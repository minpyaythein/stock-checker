import { describe, expect, it } from 'vitest';
import { decideAlerts } from '../src/alerts';
import type { Snapshot } from '../src/types';

let nextId = 1;
function snap(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    id: nextId++,
    product_id: 1,
    checked_at: '2026-07-08T12:00:00Z',
    price: 1999,
    currency: 'USD',
    in_stock: 1,
    status: 'ok',
    extraction_method: 'json-ld',
    error_message: null,
    ...overrides,
  };
}

describe('decideAlerts', () => {
  it('fires restock when stock flips 0 -> 1', () => {
    expect(decideAlerts(snap({ in_stock: 0 }), snap({ in_stock: 1 }), 0)).toEqual([{ type: 'restock' }]);
  });

  it('does NOT alert when stock flips 1 -> 0 (visible on dashboard only)', () => {
    expect(decideAlerts(snap({ in_stock: 1 }), snap({ in_stock: 0 }), 0)).toEqual([]);
  });

  it('does not restock-alert from unknown (null) stock', () => {
    expect(decideAlerts(snap({ in_stock: null }), snap({ in_stock: 1 }), 0)).toEqual([]);
  });

  it('fires price_drop and price_rise', () => {
    expect(decideAlerts(snap({ price: 2000 }), snap({ price: 1500 }), 0)).toEqual([
      { type: 'price_drop', from: 2000, to: 1500, currency: 'USD' },
    ]);
    expect(decideAlerts(snap({ price: 1500 }), snap({ price: 2000 }), 0)).toEqual([
      { type: 'price_rise', from: 1500, to: 2000, currency: 'USD' },
    ]);
  });

  it('skips price alerts when either price is null or currencies differ', () => {
    expect(decideAlerts(snap({ price: null }), snap({ price: 1500 }), 0)).toEqual([]);
    expect(decideAlerts(snap({ price: 2000 }), snap({ price: null, in_stock: 1 }), 0)).toEqual([]);
    expect(decideAlerts(snap({ price: 2000, currency: 'USD' }), snap({ price: 1500, currency: 'EUR' }), 0)).toEqual([]);
  });

  it('can fire restock and price alerts together', () => {
    const alerts = decideAlerts(snap({ in_stock: 0, price: 2000 }), snap({ in_stock: 1, price: 1500 }), 0);
    expect(alerts).toEqual([
      { type: 'restock' },
      { type: 'price_drop', from: 2000, to: 1500, currency: 'USD' },
    ]);
  });

  it('returns nothing on the first-ever ok snapshot', () => {
    expect(decideAlerts(null, snap(), 0)).toEqual([]);
  });

  it('fires check_broken at exactly 3 consecutive failures, silent at 2 and 4', () => {
    const failed = snap({ status: 'fetch_error', price: null, currency: null, in_stock: null, error_message: 'HTTP 500' });
    expect(decideAlerts(snap(), failed, 2)).toEqual([]);
    expect(decideAlerts(snap(), failed, 3)).toEqual([{ type: 'check_broken', error: 'HTTP 500' }]);
    expect(decideAlerts(snap(), failed, 4)).toEqual([]);
  });

  it('treats no_data as a failure and never emits stock/price alerts for it', () => {
    const noData = snap({ status: 'no_data', price: null, currency: null, in_stock: null });
    expect(decideAlerts(snap({ in_stock: 0 }), noData, 3)).toEqual([{ type: 'check_broken', error: 'no_data' }]);
  });
});
