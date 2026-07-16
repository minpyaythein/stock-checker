import { useState } from 'react';
import { apiClient, type TestCheckResult } from '../api';
import { useI18n } from '../i18n';
import { displayToMinor, formatPrice } from '../format';

// Buttons stay enabled; clicking with a missing prerequisite shows one of
// these instead of silently doing nothing.
type Warning = 'nameRequired' | 'urlRequired' | 'testCheckRequired' | 'targetInvalid';

export function AddProduct() {
  const { locale, t } = useI18n();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<TestCheckResult | null>(null);
  const [target, setTarget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<Warning | null>(null);

  async function runTestCheck() {
    if (!url) {
      setWarning('urlRequired');
      return;
    }
    setWarning(null);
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
    if (!name) {
      setWarning('nameRequired');
      return;
    }
    if (!url) {
      setWarning('urlRequired');
      return;
    }
    // The preview resets whenever the URL changes, so this also catches
    // "tested, then edited the URL" — Save always matches a seen preview.
    if (preview === null) {
      setWarning('testCheckRequired');
      return;
    }
    // Optional price target — only offered when the preview found a priced page.
    let targetArg: { price: number; currency: string } | undefined;
    const previewCurrency = preview.result?.currency;
    if (target.trim() !== '' && previewCurrency) {
      const minor = displayToMinor(target, previewCurrency);
      if (minor === null) {
        setWarning('targetInvalid');
        return;
      }
      targetArg = { price: minor, currency: previewCurrency };
    }
    setWarning(null);
    setError(null);
    try {
      await apiClient.addProduct(name, url, targetArg);
      window.location.hash = '#/';
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const result = preview?.result;
  return (
    <form className="stack view-anim" onSubmit={(e) => e.preventDefault()}>
      <h2>{t('addTitle')}</h2>
      <input
        placeholder={t('namePlaceholder')}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setWarning((w) => (w === 'nameRequired' ? null : w));
        }}
      />
      <input
        placeholder="https://shop.example/product-page"
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setPreview(null);
          setTarget('');
          setWarning((w) => (w === 'urlRequired' ? null : w));
        }}
      />
      {result && result.price !== undefined && result.currency && (
        <label className="target-row">
          {t('targetLabel')} ({result.currency})
          <input
            type="number"
            min="0"
            step="any"
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setWarning((w) => (w === 'targetInvalid' ? null : w));
            }}
          />
          <span className="muted">{t('targetHint')}</span>
        </label>
      )}
      <div className="actions">
        <button onClick={runTestCheck} disabled={checking}>
          {checking ? t('checking') : t('testCheck')}
        </button>
        <button onClick={save}>{t('save')}</button>
        <button type="button" className="ghost" onClick={() => { window.location.hash = '#/'; }}>
          {t('cancel')}
        </button>
      </div>
      {warning && <p className="error-text">{t(warning)}</p>}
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
