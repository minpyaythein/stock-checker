import { useEffect, useState } from 'react';
import { apiClient, type ProductRow } from '../api';
import { useI18n } from '../i18n';
import { formatDate, formatPrice, shortUrl } from '../format';
import { Sparkline } from './Sparkline';
import { StockBadge } from './StockBadge';

/** Prices from the product's recent snapshots (its own currency only), oldest → newest. */
type Series = Record<number, number[]>;

export function ProductList() {
  const { locale, t } = useI18n();
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [series, setSeries] = useState<Series>({});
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
              .filter((s) => s.price !== null && s.currency === p.currency)
              .map((s) => s.price as number)
              .reverse();
            return [p.id, prices] as const;
          }),
        );
        setSeries(Object.fromEntries(entries));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error-text">{t('failedLoad')}: {error}</p>;
  if (products === null) return <p className="muted">{t('loading')}</p>;

  const inStock = products.filter((p) => p.in_stock === 1).length;

  return (
    <div className="view-anim">
      <div className="page-head list-head">
        <h2>{t('listTitle')}</h2>
        <p>{t('listSubtitle', { count: String(products.length), inStock: String(inStock) })}</p>
      </div>

      {products.length === 0 ? (
        <p className="muted">{t('noProducts')}</p>
      ) : (
        <div className="card-grid">
          {products.map((p) => {
            const prices = series[p.id] ?? [];
            const diff = prices.length >= 2 ? prices[prices.length - 1] - prices[prices.length - 2] : 0;
            const dir = diff < 0 ? 'down' : diff > 0 ? 'up' : 'flat';
            return (
              <a key={p.id} className="pcard" href={`#/product/${p.id}`}>
                <div className="pcard-head">
                  <div className="pcard-id">
                    <div className="pcard-name">{p.name}</div>
                    <div className="pcard-url">{shortUrl(p.url)}</div>
                  </div>
                  {p.active === 0 ? (
                    <span className="badge unknown">{t('paused')}</span>
                  ) : (
                    <StockBadge inStock={p.in_stock} status={p.status} />
                  )}
                </div>
                <div className="pcard-price-row">
                  <span className="pcard-price">{formatPrice(p.price, p.currency, locale)}</span>
                  {diff !== 0 && (
                    <span className={`chip ${dir}`}>
                      {dir === 'down' ? '▼' : '▲'} {formatPrice(Math.abs(diff), p.currency, locale)}
                    </span>
                  )}
                </div>
                <Sparkline values={prices} id={p.id} dir={dir} />
                <div className="pcard-foot">
                  <span>{t('checkedWhen', { when: formatDate(p.checked_at, locale, t('never')) })}</span>
                  {p.target_price !== null && p.target_currency && (
                    <span className="pcard-alert">
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
                      </svg>
                      {formatPrice(p.target_price, p.target_currency, locale)}
                    </span>
                  )}
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
