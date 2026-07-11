import { useState } from 'react';
import { apiClient, type TestCheckResult } from '../api';
import { useI18n } from '../i18n';
import { formatPrice } from '../format';

export function AddProduct() {
  const { locale, t } = useI18n();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<TestCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runTestCheck() {
    setChecking(true);
    setError(null);
    setPreview(null);
    try {
      setPreview(await apiClient.testCheck(url));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }

  async function save() {
    setError(null);
    try {
      await apiClient.addProduct(name, url);
      window.location.hash = '#/';
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const result = preview?.result;
  return (
    <form className="stack" onSubmit={(e) => e.preventDefault()}>
      <h2>{t('addTitle')}</h2>
      <input placeholder={t('namePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} />
      <input
        placeholder="https://shop.example/product-page"
        value={url}
        onChange={(e) => { setUrl(e.target.value); setPreview(null); }}
      />
      <div className="actions">
        <button onClick={runTestCheck} disabled={!url || checking}>
          {checking ? t('checking') : t('testCheck')}
        </button>
        <button onClick={save} disabled={!name || preview === null}>{t('save')}</button>
        <button type="button" className="ghost" onClick={() => { window.location.hash = '#/'; }}>
          {t('cancel')}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
      {preview && !preview.fetched && (
        <p className="error-text">{t('fetchFailed')}: {preview.error}</p>
      )}
      {result && (
        // The labels mirror the extractor's field names, so they stay English
        // in both locales; the values are translated.
        <pre className="preview">{[
          `title:    ${result.title ?? t('previewNone')}`,
          `price:    ${result.price !== undefined ? formatPrice(result.price, result.currency ?? null, locale) : t('unknown')}`,
          `stock:    ${result.inStock === undefined ? t('unknown') : result.inStock ? t('inStock') : t('outOfStock')}`,
          `methods:  ${result.methods.join(', ') || t('previewNoMethods')}`,
        ].join('\n')}</pre>
      )}
      {result && result.price === undefined && result.inStock === undefined && (
        <p className="error-text">{t('noSignals')}</p>
      )}
    </form>
  );
}
