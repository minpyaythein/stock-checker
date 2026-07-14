import { useCallback, useEffect, useState } from 'react';
import { apiClient, type ProductRow, type SnapshotRow } from '../api';
import { useI18n } from '../i18n';
import { currencySymbol, displayToMinor, formatDate, formatPrice, minorToDisplay } from '../format';
import { PriceChart } from './PriceChart';
import { StockBadge } from './StockBadge';

/** "komodostation.com/product/steam-deck_jpy" — hostname + path, no scheme/query. */
function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname + (u.pathname !== '/' ? u.pathname.replace(/\/$/, '') : '');
  } catch {
    return url;
  }
}

export function ProductDetail({ id, loggedIn }: { id: number; loggedIn: boolean }) {
  const { locale, t } = useI18n();
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingNow, setCheckingNow] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Close the delete dialog on Escape (unless the delete is already running).
  useEffect(() => {
    if (!deleteOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) setDeleteOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [deleteOpen, deleting]);

  const load = useCallback(async () => {
    try {
      const [products, snaps] = await Promise.all([apiClient.listProducts(), apiClient.snapshots(id, 500)]);
      const found = products.find((p) => p.id === id) ?? null;
      setProduct(found);
      setSnapshots(snaps);
      setTarget(
        found?.target_price != null && found.target_currency
          ? minorToDisplay(found.target_price, found.target_currency)
          : '',
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const backLink = (
    <p className="back-link">
      <a href="#/">{t('backToList')}</a>
    </p>
  );

  if (error) return <div className="detail">{backLink}<p className="error-text">{error}</p></div>;
  if (product === null) return <div className="detail">{backLink}<p className="muted">{t('notFound')}</p></div>;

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

  // History stats over the loaded snapshots (up to the 500 most recent checks).
  const priced = snapshots.filter((s): s is SnapshotRow & { price: number } => s.price !== null);
  const prices = priced.map((s) => s.price);
  const low = prices.length ? Math.min(...prices) : null;
  const high = prices.length ? Math.max(...prices) : null;
  const avg = prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : null;
  const stocked = snapshots.filter((s) => s.in_stock !== null);
  const uptime = stocked.length
    ? Math.round((stocked.filter((s) => s.in_stock === 1).length / stocked.length) * 100)
    : null;

  // Change chip vs the previous priced check (same currency only).
  const diff =
    priced.length >= 2 && priced[0].currency === priced[1].currency ? priced[0].price - priced[1].price : null;
  const belowPeak =
    high !== null && priced.length > 0 && high > priced[0].price
      ? Math.round(((high - priced[0].price) / high) * 100)
      : null;

  // Edits keep the target's own currency; a fresh target uses the currency
  // the checks are seeing.
  const targetCurrency = product.target_currency ?? product.currency;

  return (
    <div className="detail">
      {backLink}

      <div className="detail-header">
        <div className="detail-id">
          <div className="detail-title">
            <h2>{product.name}</h2>
            <StockBadge inStock={product.in_stock} status={product.status} />
            {product.active === 0 && <span className="badge unknown">{t('paused')}</span>}
          </div>
          <a className="detail-url" href={product.url} target="_blank" rel="noreferrer">
            <span className="url-mark" aria-hidden="true" />
            <span className="url-text">{shortUrl(product.url)}</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
        {loggedIn && (
          <div className="detail-actions">
            <button
              disabled={busy}
              onClick={() => {
                setCheckingNow(true);
                void action(() => apiClient.checkNow(product.id)).finally(() => setCheckingNow(false));
              }}
            >
              {checkingNow ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">↻</span>}
              {checkingNow ? t('checking') : t('checkNow')}
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => action(() => apiClient.setActive(product.id, product.active === 0))}
            >
              {product.active === 1 ? t('pause') : t('resume')}
            </button>
            <button className="danger" disabled={busy} onClick={() => setDeleteOpen(true)}>
              {t('delete')}
            </button>
          </div>
        )}
      </div>

      {latest && latest.status !== 'ok' && (
        <p className="error-text" style={{ margin: 0 }}>
          {t('staleWarning', { reason: latest.error_message ?? latest.status })}
        </p>
      )}

      <div className="price-hero">
        <div>
          <div className="hero-label">{t('currentPrice')}</div>
          <div className="hero-price">{formatPrice(product.price, product.currency, locale)}</div>
          {(diff !== null && diff !== 0) || belowPeak !== null ? (
            <div className="hero-meta">
              {diff !== null && diff !== 0 && (
                <span className={`chip ${diff < 0 ? 'down' : 'up'}`}>
                  {diff < 0 ? '▼' : '▲'}{' '}
                  {t('vsPrev', { amount: formatPrice(Math.abs(diff), priced[0].currency, locale) })}
                </span>
              )}
              {belowPeak !== null && belowPeak > 0 && <span>{t('belowPeak', { pct: String(belowPeak) })}</span>}
            </div>
          ) : null}
        </div>
        <div className="hero-right">
          <div className="hero-label">{t('lastChecked')}</div>
          <div className="value">{formatDate(product.checked_at, locale, t('never'))}</div>
        </div>
      </div>

      {prices.length > 0 && (
        <div className="stat-grid">
          <div className="stat">
            <div className="label">{t('statLow')}</div>
            <div className="value">{formatPrice(low, priced[0].currency, locale)}</div>
          </div>
          <div className="stat">
            <div className="label">{t('statHigh')}</div>
            <div className="value">{formatPrice(high, priced[0].currency, locale)}</div>
          </div>
          <div className="stat">
            <div className="label">{t('statAvg')}</div>
            <div className="value">{formatPrice(avg, priced[0].currency, locale)}</div>
          </div>
          <div className="stat">
            <div className="label">{t('statUptime')}</div>
            <div className="value">{uptime === null ? '—' : `${uptime}%`}</div>
          </div>
        </div>
      )}

      <PriceChart
        snapshots={snapshots}
        target={
          product.target_price !== null && product.target_currency
            ? { price: product.target_price, currency: product.target_currency }
            : null
        }
      />

      <section className="card">
        <div className="card-head">
          <div>
            <h3>{t('priceAlert')}</h3>
            <div className="card-sub">{t('priceAlertDesc')}</div>
          </div>
          {!loggedIn ? (
            <a href="#/login">
              <button type="button" className="ghost icon-label">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                {t('loginToSetAlert')}
              </button>
            </a>
          ) : targetCurrency ? (
            <div className="actions">
              <div className="alert-input">
                <span className="prefix" aria-hidden="true">{currencySymbol(targetCurrency, locale)}</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                />
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  const minor = displayToMinor(target, targetCurrency);
                  if (minor === null) {
                    setError(t('targetInvalid'));
                    return;
                  }
                  void action(() => apiClient.setTarget(product.id, minor, targetCurrency));
                }}
              >
                {t('save')}
              </button>
            </div>
          ) : (
            <span className="muted">{t('targetNeedsPrice')}</span>
          )}
        </div>
        {product.target_price !== null && product.target_currency && (
          <div className="alert-active">
            <span className="dot" aria-hidden="true" />
            <span>
              {t('alertActive', {
                price: formatPrice(product.target_price, product.target_currency, locale),
              })}
            </span>
            {loggedIn && (
              <button
                className="link"
                disabled={busy}
                onClick={() => action(() => apiClient.setTarget(product.id, null, null))}
              >
                {t('remove')}
              </button>
            )}
          </div>
        )}
      </section>

      <section className="card flush">
        <div className="card-head">
          <h3>{t('recentChecks')}</h3>
        </div>
        <table className="checks-table">
          <thead>
            <tr>
              <th>{t('colWhen')}</th>
              <th>{t('colStatus')}</th>
              <th>{t('colPrice')}</th>
              <th>{t('colStock')}</th>
              <th>{t('colMethod')}</th>
            </tr>
          </thead>
          <tbody>
            {snapshots.slice(0, 20).map((s) => (
              <tr key={s.id}>
                <td className="mono muted">{formatDate(s.checked_at, locale, t('never'))}</td>
                <td>
                  {s.status === 'ok' ? (
                    <span className="status-ok">{t('statusOk')}</span>
                  ) : (
                    <span className="error-text">
                      {s.status}
                      {s.error_message ? `: ${s.error_message}` : ''}
                    </span>
                  )}
                </td>
                <td className="mono">{formatPrice(s.price, s.currency, locale)}</td>
                <td>
                  {s.in_stock === 1 ? (
                    <span className="stock-in">{t('stockIn')}</span>
                  ) : s.in_stock === 0 ? (
                    <span className="stock-out">{t('stockOut')}</span>
                  ) : (
                    '—'
                  )}
                </td>
                <td>{s.extraction_method ? <span className="method-chip">{s.extraction_method}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {deleteOpen && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!deleting) setDeleteOpen(false);
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-body">
              <div className="modal-icon" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 6h18" />
                  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6M14 11v6" />
                </svg>
              </div>
              <div className="modal-text">
                <h2 id="delete-title">{t('deleteTitle')}</h2>
                <p>{t('deleteBody', { name: product.name })}</p>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="ghost" disabled={deleting} onClick={() => setDeleteOpen(false)}>
                {t('cancel')}
              </button>
              <button
                type="button"
                className="danger-solid"
                disabled={deleting}
                onClick={() => {
                  setDeleting(true);
                  apiClient
                    .deleteProduct(product.id)
                    .then(() => {
                      window.location.hash = '#/';
                    })
                    .catch((e: Error) => {
                      setDeleting(false);
                      setDeleteOpen(false);
                      setError(e.message);
                    });
                }}
              >
                {deleting && <span className="spinner" aria-hidden="true" />}
                {deleting ? t('deleting') : t('deleteConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
