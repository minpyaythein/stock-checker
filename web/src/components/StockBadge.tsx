export function StockBadge({ inStock, status }: { inStock: number | null; status: string | null }) {
  if (status === null) return <span className="badge unknown">never checked</span>;
  if (status !== 'ok') return <span className="badge unknown">⚪ unknown</span>;
  if (inStock === 1) return <span className="badge in">🟢 in stock</span>;
  if (inStock === 0) return <span className="badge out">🔴 out of stock</span>;
  return <span className="badge unknown">⚪ unknown</span>;
}
