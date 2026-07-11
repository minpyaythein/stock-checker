import { useEffect, useState } from 'react';
import { apiClient, type ProductRow } from '../api';
import { useI18n } from '../i18n';
import { formatDate, formatPrice } from '../format';
import { Sparkline } from './Sparkline';
import { StockBadge } from './StockBadge';

export function ProductList() {
  const { locale, t } = useI18n();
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

  if (error) return <p className="error-text">{t('failedLoad')}: {error}</p>;
  if (products === null) return <p className="muted">{t('loading')}</p>;
  if (products.length === 0) return <p className="muted">{t('noProducts')}</p>;

  return (
    <table>
      <thead>
        <tr>
          <th>{t('colProduct')}</th>
          <th>{t('colPrice')}</th>
          <th>{t('colStock')}</th>
          <th>{t('colTrend')}</th>
          <th>{t('colLastChecked')}</th>
        </tr>
      </thead>
      <tbody>
        {products.map((p) => (
          <tr key={p.id}>
            <td>
              <a href={`#/product/${p.id}`}>{p.name}</a>
              {p.active === 0 && <span className="muted"> {t('paused')}</span>}
            </td>
            <td>{formatPrice(p.price, p.currency, locale)}</td>
            <td><StockBadge inStock={p.in_stock} status={p.status} /></td>
            <td><Sparkline values={sparks[p.id] ?? []} /></td>
            <td className="muted">{formatDate(p.checked_at, locale, t('never'))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
