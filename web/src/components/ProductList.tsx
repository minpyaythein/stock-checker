import { useEffect, useMemo, useState } from 'react';
import { apiClient, type ProductRow } from '../api';
import { useI18n } from '../i18n';
import { formatDate, formatPrice } from '../format';
import { Sparkline } from './Sparkline';
import { StockBadge } from './StockBadge';

type SortKey = 'name' | 'price' | 'stock' | 'checked';
type Sort = { key: SortKey; dir: 'asc' | 'desc' };

const SORT_STORAGE_KEY = 'stock-checker-sort';

function loadSort(): Sort | null {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Sort;
    const keys: SortKey[] = ['name', 'price', 'stock', 'checked'];
    if (keys.includes(parsed.key) && (parsed.dir === 'asc' || parsed.dir === 'desc')) {
      return parsed;
    }
  } catch {
    // fall through — corrupt value behaves like no value
  }
  return null;
}

/** The sortable value per column; null means "no data", which sorts last. */
function sortValue(p: ProductRow, key: SortKey): string | number | null {
  switch (key) {
    case 'name':
      return p.name;
    case 'price':
      return p.price;
    case 'stock':
      // in stock > out of stock > unknown
      return p.in_stock === null ? null : p.in_stock === 1 ? 1 : 0;
    case 'checked':
      // ISO-8601 UTC strings compare correctly as text
      return p.checked_at;
  }
}

export function ProductList() {
  const { locale, t } = useI18n();
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [sparks, setSparks] = useState<Record<number, number[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort | null>(loadSort);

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

  const sorted = useMemo(() => {
    if (!products || !sort) return products;
    const dirMul = sort.dir === 'desc' ? -1 : 1;
    return [...products].sort((a, b) => {
      const av = sortValue(a, sort.key);
      const bv = sortValue(b, sort.key);
      // no-data rows sink to the bottom in either direction
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      const base =
        typeof av === 'string' ? av.localeCompare(bv as string, locale) : av - (bv as number);
      return base * dirMul;
    });
  }, [products, sort, locale]);

  function toggleSort(key: SortKey) {
    const next: Sort =
      sort?.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' };
    setSort(next);
    localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(next));
  }

  function sortHeader(key: SortKey, label: string) {
    const active = sort?.key === key;
    const dir = active ? sort.dir : null;
    return (
      <th aria-sort={dir === null ? undefined : dir === 'asc' ? 'ascending' : 'descending'}>
        <button type="button" className="sort" onClick={() => toggleSort(key)}>
          {label}
          {dir && <span aria-hidden="true">{dir === 'asc' ? ' ▲' : ' ▼'}</span>}
        </button>
      </th>
    );
  }

  if (error) return <p className="error-text">{t('failedLoad')}: {error}</p>;
  if (sorted === null || sorted === undefined) return <p className="muted">{t('loading')}</p>;
  if (sorted.length === 0) return <p className="muted">{t('noProducts')}</p>;

  return (
    <table>
      <thead>
        <tr>
          {sortHeader('name', t('colProduct'))}
          {sortHeader('price', t('colPrice'))}
          {sortHeader('stock', t('colStock'))}
          <th>{t('colTrend')}</th>
          {sortHeader('checked', t('colLastChecked'))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((p) => (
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
