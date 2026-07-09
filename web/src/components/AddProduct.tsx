import { useState } from 'react';
import { apiClient, type TestCheckResult } from '../api';
import { formatPrice } from '../format';

export function AddProduct() {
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
      <h2>Add a product to watch</h2>
      <input placeholder="Product name" value={name} onChange={(e) => setName(e.target.value)} />
      <input
        placeholder="https://shop.example/product-page"
        value={url}
        onChange={(e) => { setUrl(e.target.value); setPreview(null); }}
      />
      <div className="actions">
        <button onClick={runTestCheck} disabled={!url || checking}>
          {checking ? 'Checking…' : 'Test check'}
        </button>
        <button onClick={save} disabled={!name || preview === null}>Save</button>
      </div>
      {error && <p className="error-text">{error}</p>}
      {preview && !preview.fetched && (
        <p className="error-text">Couldn't fetch the page: {preview.error}</p>
      )}
      {result && (
        <pre className="preview">{[
          `title:    ${result.title ?? '(none)'}`,
          `price:    ${result.price !== undefined ? formatPrice(result.price, result.currency ?? null) : 'unknown'}`,
          `stock:    ${result.inStock === undefined ? 'unknown' : result.inStock ? 'in stock' : 'out of stock'}`,
          `methods:  ${result.methods.join(', ') || '(none — this site is not readable yet)'}`,
        ].join('\n')}</pre>
      )}
      {result && result.price === undefined && result.inStock === undefined && (
        <p className="error-text">
          No price or stock signals found — checks on this URL will record "no data".
        </p>
      )}
    </form>
  );
}
