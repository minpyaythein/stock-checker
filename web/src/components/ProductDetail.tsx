import { useCallback, useEffect, useState } from 'react';
import { apiClient, type ProductRow, type SnapshotRow } from '../api';
import { useI18n } from '../i18n';
import { displayToMinor, formatDate, formatPrice, minorToDisplay } from '../format';
import { PriceChart } from './PriceChart';
import { StockBadge } from './StockBadge';

export function ProductDetail({ id, loggedIn }: { id: number; loggedIn: boolean }) {
  const { locale, t } = useI18n();
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (error) return <p className="error-text">{error}</p>;
  if (product === null) return <p className="muted">{t('notFound')}</p>;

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
        <strong>{formatPrice(product.price, product.currency, locale)}</strong>{' '}
        <span className="muted">{t('lastChecked')} {formatDate(product.checked_at, locale, t('never'))}</span>
      </p>
      <p><a href={product.url} target="_blank" rel="noreferrer">{product.url}</a></p>
      {latest && latest.status !== 'ok' && (
        <p className="error-text">
          {t('staleWarning', { reason: latest.error_message ?? latest.status })}
        </p>
      )}
      {loggedIn && (
        <div className="actions target-row">
          {(() => {
            // Edits keep the target's own currency; a fresh target uses the
            // currency the checks are seeing.
            const targetCurrency = product.target_currency ?? product.currency;
            if (!targetCurrency) return <span className="muted">{t('targetNeedsPrice')}</span>;
            return (
              <>
                <label>
                  {t('targetLabel')} ({targetCurrency})
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </label>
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
                {product.target_price !== null && (
                  <button
                    className="ghost"
                    disabled={busy}
                    onClick={() => action(() => apiClient.setTarget(product.id, null, null))}
                  >
                    {t('clear')}
                  </button>
                )}
              </>
            );
          })()}
        </div>
      )}
      {loggedIn && (
        <p className="actions">
          <button disabled={busy} onClick={() => action(() => apiClient.checkNow(product.id))}>{t('checkNow')}</button>
          <button disabled={busy} onClick={() => action(() => apiClient.setActive(product.id, product.active === 0))}>
            {product.active === 1 ? t('pause') : t('resume')}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (window.confirm(t('confirmDelete', { name: product.name }))) {
                void action(async () => {
                  await apiClient.deleteProduct(product.id);
                  window.location.hash = '#/';
                });
              }
            }}
          >
            {t('delete')}
          </button>
        </p>
      )}
      <PriceChart snapshots={snapshots} />
      <h3>{t('recentChecks')}</h3>
      <table>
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
              <td className="muted">{formatDate(s.checked_at, locale, t('never'))}</td>
              <td>{s.status === 'ok' ? 'ok' : <span className="error-text">{s.status}{s.error_message ? `: ${s.error_message}` : ''}</span>}</td>
              <td>{formatPrice(s.price, s.currency, locale)}</td>
              <td>{s.in_stock === 1 ? t('stockIn') : s.in_stock === 0 ? t('stockOut') : '—'}</td>
              <td className="muted">{s.extraction_method ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
