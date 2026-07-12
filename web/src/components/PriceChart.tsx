import { useMemo, useState } from 'react';
import type { SnapshotRow } from '../api';
import { useI18n } from '../i18n';
import { formatPrice } from '../format';

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

// Geometry from the approved design mock (760×210 with a left gutter for
// y-axis labels); the SVG scales to the card width via viewBox.
const W = 760;
const H = 210;
const GX = 58;
const GW = W - GX - 14;
const TOP = 16;
const BOT = 26;
const PLOT_H = H - TOP - BOT;

type Point = { t: number; price: number; inStock: number | null };

/**
 * Price-history card: range selector (7/30/90 days), gradient area line,
 * y-axis gridlines, out-of-stock shading, optional alert-threshold line,
 * and a legend. Colors come from the theme tokens so dark mode works.
 */
export function PriceChart({
  snapshots,
  target,
}: {
  snapshots: SnapshotRow[];
  target: { price: number; currency: string } | null;
}) {
  const { locale, t } = useI18n();
  const [range, setRange] = useState<Range>(30);

  const points = useMemo<Point[]>(() => {
    const cutoff = Date.now() - range * 86_400_000;
    return [...snapshots]
      .reverse() // API returns newest first
      .filter((s): s is SnapshotRow & { price: number } => s.price !== null)
      .map((s) => ({ t: new Date(s.checked_at).getTime(), price: s.price, inStock: s.in_stock }))
      .filter((p) => p.t >= cutoff);
  }, [snapshots, range]);

  const currency = points.length > 0 ? (snapshots.find((s) => s.price !== null)?.currency ?? null) : null;
  // Only draw the threshold when it's comparable to the plotted prices.
  const alert = target && currency && target.currency === currency ? target.price : null;

  const fmtAxis = (minor: number) => formatPrice(Math.round(minor), currency, locale);
  const fmtDate = (ms: number) =>
    new Date(ms).toLocaleDateString(locale === 'ja' ? 'ja-JP' : 'en-US', { month: 'short', day: 'numeric' });

  let body;
  if (points.length < 2) {
    body = <div className="chart-empty">{t('chartEmpty')}</div>;
  } else {
    const n = points.length;
    const prices = points.map((p) => p.price);
    const realMin = Math.min(...prices);
    const realMax = Math.max(...prices);
    let lo = realMin;
    let hi = realMax;
    if (alert !== null) {
      lo = Math.min(lo, alert);
      hi = Math.max(hi, alert);
    }
    const pad = (hi - lo) * 0.16 || Math.max(realMax * 0.02, 1);
    lo -= pad;
    hi += pad;
    const rng = hi - lo || 1;
    const X = (i: number) => GX + (n <= 1 ? GW / 2 : (i / (n - 1)) * GW);
    const Y = (p: number) => TOP + (1 - (p - lo) / rng) * PLOT_H;
    const baseY = TOP + PLOT_H;

    // y gridlines across the real price range (not the padded one)
    const grid = [0, 1, 2, 3].map((g) => {
      const val = realMin + (realMax - realMin) * (g / 3);
      return { y: Y(val), label: fmtAxis(val) };
    });

    // contiguous out-of-stock runs → shaded bands
    const bands: { x0: number; x1: number }[] = [];
    let i = 0;
    while (i < n) {
      if (points[i].inStock === 0) {
        let j = i;
        while (j < n && points[j].inStock === 0) j++;
        bands.push({ x0: X(i), x1: X(Math.min(j, n - 1)) });
        i = j;
      } else {
        i++;
      }
    }

    const linePts = points.map((p, k) => `${X(k).toFixed(1)},${Y(p.price).toFixed(1)}`).join(' ');
    const areaPts = `${X(0).toFixed(1)},${baseY} ${linePts} ${X(n - 1).toFixed(1)},${baseY}`;
    const xTicks = [0, Math.floor((n - 1) / 2), n - 1];

    body = (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={t('priceHistory')}>
        <defs>
          <linearGradient id="price-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {grid.map((g, k) => (
          <g key={k}>
            <line x1={GX} y1={g.y} x2={GX + GW} y2={g.y} stroke="var(--divider)" strokeWidth="1" />
            <text x={GX - 10} y={g.y + 3.5} textAnchor="end" fontSize="10" fill="var(--muted-2)" fontFamily="'IBM Plex Mono', monospace">
              {g.label}
            </text>
          </g>
        ))}
        {bands.map((b, k) => (
          <rect key={k} x={b.x0} y={TOP} width={Math.max(3, b.x1 - b.x0)} height={PLOT_H} fill="var(--oos-shade)" opacity="0.8" />
        ))}
        <polygon points={areaPts} fill="url(#price-grad)" />
        <polyline points={linePts} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {alert !== null && (
          <>
            <line x1={GX} y1={Y(alert)} x2={GX + GW} y2={Y(alert)} stroke="var(--error)" strokeWidth="1.5" strokeDasharray="5 4" />
            <text x={GX + GW} y={Y(alert) - 6} textAnchor="end" fontSize="10" fontWeight="600" fill="var(--error)" fontFamily="'IBM Plex Mono', monospace">
              {fmtAxis(alert)}
            </text>
          </>
        )}
        <circle cx={X(n - 1)} cy={Y(points[n - 1].price)} r="5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="3" />
        {xTicks.map((k, m) => (
          <text
            key={m}
            x={X(k)}
            y={H - 6}
            textAnchor={m === 0 ? 'start' : m === 2 ? 'end' : 'middle'}
            fontSize="10"
            fill="var(--muted-2)"
            fontFamily="'IBM Plex Mono', monospace"
          >
            {fmtDate(points[k].t)}
          </text>
        ))}
      </svg>
    );
  }

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3>{t('priceHistory')}</h3>
          <div className="card-sub">{t('lastNDays', { n: String(range) })}</div>
        </div>
        <div className="pill-group" role="group" aria-label={t('priceHistory')}>
          {RANGES.map((r) => (
            <button key={r} type="button" className={range === r ? 'active' : ''} onClick={() => setRange(r)}>
              {r}D
            </button>
          ))}
        </div>
      </div>
      <div style={{ marginTop: 14 }}>{body}</div>
      <div className="chart-legend">
        <span>
          <span style={{ width: 16, height: 2.5, background: 'var(--accent)', borderRadius: 2, display: 'inline-block' }} />
          {t('legendPrice')}
        </span>
        <span>
          <span style={{ width: 16, height: 0, borderTop: '2px dashed var(--error)', display: 'inline-block' }} />
          {t('legendAlert')}
        </span>
        <span>
          <span style={{ width: 14, height: 11, background: 'var(--oos-shade)', borderRadius: 3, display: 'inline-block' }} />
          {t('legendOos')}
        </span>
      </div>
    </section>
  );
}
