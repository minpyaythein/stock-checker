import type { SnapshotRow } from '../api';
import { formatPrice } from '../format';

/** Chronological price line + a stock strip underneath (green/red/gray per check). */
export function PriceChart({ snapshots }: { snapshots: SnapshotRow[] }) {
  const chrono = [...snapshots].reverse(); // API returns newest first
  const priced = chrono.filter((s): s is SnapshotRow & { price: number } => s.price !== null);
  const w = 640;
  const h = 180;
  const stripH = 10;

  let line = null;
  if (priced.length >= 2) {
    const min = Math.min(...priced.map((s) => s.price));
    const max = Math.max(...priced.map((s) => s.price));
    const span = max - min || 1;
    const points = priced
      .map((s, i) => `${((i / (priced.length - 1)) * (w - 60) + 50).toFixed(1)},${(h - 20 - ((s.price - min) / span) * (h - 40)).toFixed(1)}`)
      .join(' ');
    const currency = priced[priced.length - 1].currency;
    line = (
      <>
        <polyline points={points} fill="none" stroke="#2563eb" strokeWidth="2" />
        <text x="4" y="16" fontSize="11">{formatPrice(max, currency)}</text>
        <text x="4" y={h - 22} fontSize="11">{formatPrice(min, currency)}</text>
      </>
    );
  }

  return (
    <svg width={w} height={h + stripH + 4} role="img" aria-label="price and stock history" style={{ maxWidth: '100%' }}>
      {line ?? <text x={w / 2} y={h / 2} textAnchor="middle" fontSize="12">not enough price data yet</text>}
      {chrono.map((s, i) => {
        const color = s.status !== 'ok' ? '#6b7280' : s.in_stock === 1 ? '#16a34a' : s.in_stock === 0 ? '#dc2626' : '#6b7280';
        const segW = (w - 60) / chrono.length;
        return <rect key={s.id} x={50 + i * segW} y={h + 2} width={Math.max(segW - 1, 1)} height={stripH} fill={color} />;
      })}
    </svg>
  );
}
