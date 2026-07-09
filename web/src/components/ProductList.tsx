import { useEffect, useState } from 'react';
import { apiClient, type ProductRow } from '../api';
import { formatDate, formatPrice } from '../format';
import { Sparkline } from './Sparkline';
import { StockBadge } from './StockBadge';

export function ProductList() {
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [sparks, setSparks] = useState<Record<number, number[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .listProducts()
      .then(async (rows) => {
        setProducts(rows);
        const entries = await Promise.all(
          rows.map(async (p) => {
            const snaps = await apiClient.snapshots(p.id, 30);
            const prices = snaps
              .map((s) => s.price)
              .filter((v): v is number => v !== null)
              .reverse();
            return [p.id, prices] as const;
          }),
        );
        setSparks(Object.fromEntries(entries));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error-text">Failed to load products: {error}</p>;
  if (products === null) return <p className="muted">Loading…</p>;
  if (products.length === 0) return <p className="muted">No products yet — add one!</p>;

  return (
    <table>
      <thead>
        <tr><th>Product</th><th>Price</th><th>Stock</th><th>Trend</th><th>Last checked</th></tr>
      </thead>
      <tbody>
        {products.map((p) => (
          <tr key={p.id}>
            <td>
              <a href={`#/product/${p.id}`}>{p.name}</a>
              {p.active === 0 && <span className="muted"> (paused)</span>}
            </td>
            <td>{formatPrice(p.price, p.currency)}</td>
            <td><StockBadge inStock={p.in_stock} status={p.status} /></td>
            <td><Sparkline values={sparks[p.id] ?? []} /></td>
            <td className="muted">{formatDate(p.checked_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
