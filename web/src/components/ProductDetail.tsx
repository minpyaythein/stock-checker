import { useCallback, useEffect, useState } from 'react';
import { apiClient, type ProductRow, type SnapshotRow } from '../api';
import { formatDate, formatPrice } from '../format';
import { PriceChart } from './PriceChart';
import { StockBadge } from './StockBadge';

export function ProductDetail({ id, loggedIn }: { id: number; loggedIn: boolean }) {
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [products, snaps] = await Promise.all([apiClient.listProducts(), apiClient.snapshots(id, 500)]);
      setProduct(products.find((p) => p.id === id) ?? null);
      setSnapshots(snaps);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  if (error) return <p className="error-text">{error}</p>;
  if (product === null) return <p className="muted">Loading… (or product not found)</p>;

  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const latest = snapshots[0];
  return (
    <div>
      <h2>{product.name}</h2>
      <p>
        <StockBadge inStock={product.in_stock} status={product.status} />{' '}
        <strong>{formatPrice(product.price, product.currency)}</strong>{' '}
        <span className="muted">last checked {formatDate(product.checked_at)}</span>
      </p>
      <p><a href={product.url} target="_blank" rel="noreferrer">{product.url}</a></p>
      {latest && latest.status !== 'ok' && (
        <p className="error-text">
          ⚠️ Last check couldn't read this page ({latest.error_message ?? latest.status}) — data may be stale.
        </p>
      )}
      {loggedIn && (
        <p className="actions">
          <button disabled={busy} onClick={() => action(() => apiClient.checkNow(product.id))}>Check now</button>
          <button disabled={busy} onClick={() => action(() => apiClient.setActive(product.id, product.active === 0))}>
            {product.active === 1 ? 'Pause' : 'Resume'}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Delete ${product.name} and its history?`)) {
                void action(async () => {
                  await apiClient.deleteProduct(product.id);
                  window.location.hash = '#/';
                });
              }
            }}
          >
            Delete
          </button>
        </p>
      )}
      <PriceChart snapshots={snapshots} />
      <h3>Recent checks</h3>
      <table>
        <thead>
          <tr><th>When</th><th>Status</th><th>Price</th><th>Stock</th><th>Method</th></tr>
        </thead>
        <tbody>
          {snapshots.slice(0, 20).map((s) => (
            <tr key={s.id}>
              <td className="muted">{formatDate(s.checked_at)}</td>
              <td>{s.status === 'ok' ? 'ok' : <span className="error-text">{s.status}{s.error_message ? `: ${s.error_message}` : ''}</span>}</td>
              <td>{formatPrice(s.price, s.currency)}</td>
              <td>{s.in_stock === 1 ? 'in' : s.in_stock === 0 ? 'out' : '—'}</td>
              <td className="muted">{s.extraction_method ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
