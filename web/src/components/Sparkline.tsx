/**
 * Card sparkline from the mock: gradient-filled area + line + endpoint dot,
 * colored by the latest move — green when the price just dropped (good for a
 * buyer), red when it rose, gray when flat/unknown.
 */
export function Sparkline({ values, id, dir }: { values: number[]; id: number; dir: 'down' | 'up' | 'flat' }) {
  if (values.length < 2) return null;
  const w = 278;
  const h = 52;
  const pad = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const n = values.length;
  const x = (i: number) => pad + (i / (n - 1)) * (w - 2 * pad);
  const y = (v: number) => pad + (1 - (v - min) / span) * (h - 2 * pad);
  const color = dir === 'up' ? 'var(--error)' : dir === 'down' ? 'var(--ok-dot)' : 'var(--muted-2)';
  const line = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${x(0).toFixed(1)},${h - pad} ${line} ${x(n - 1).toFixed(1)},${h - pad}`;
  const gid = `spark-${id}`;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="sparkline"
      aria-label="price history"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gid})`} />
      <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(n - 1)} cy={y(values[n - 1])} r="3.5" fill="var(--surface)" stroke={color} strokeWidth="2.5" />
    </svg>
  );
}
