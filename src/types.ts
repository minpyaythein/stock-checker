export interface Env {
  DB: D1Database;
  ADMIN_USERNAME: string;
  ADMIN_PASSWORD: string;
  // One channel per alert kind; an unset webhook silently disables that kind.
  DISCORD_WEBHOOK_STOCK?: string;
  DISCORD_WEBHOOK_PRICE?: string;
  DISCORD_WEBHOOK_ERROR?: string;
}

export type SnapshotStatus = 'ok' | 'no_data' | 'fetch_error';

export interface Product {
  id: number;
  name: string;
  url: string;
  active: number; // SQLite boolean: 0 | 1
  created_at: string; // ISO 8601 UTC
  target_price: number | null; // integer minor units; null = price alerts off
  target_currency: string | null; // ISO 4217; set iff target_price is set
  stock_notified_at: string | null; // last in-stock alert (ISO 8601 UTC)
  price_notified_at: string | null; // last price-drop alert (ISO 8601 UTC)
}

/** Global check schedule; times are JST (UTC+9, no DST). */
export interface Schedule {
  intervalMinutes: number; // multiple of 15
  start: string; // "HH:MM" inclusive, JST
  end: string; // "HH:MM" exclusive, JST; "24:00" = end of day
  days: number[]; // JS Date#getDay values: 0 (Sun) – 6 (Sat)
}

export interface Snapshot {
  id: number;
  product_id: number;
  checked_at: string; // ISO 8601 UTC
  price: number | null; // integer minor units; null = unknown
  currency: string | null; // ISO 4217; null = unknown
  in_stock: number | null; // 0 | 1 | null = unknown
  status: SnapshotStatus;
  extraction_method: string | null; // comma-joined strategy names, e.g. "json-ld,meta"
  error_message: string | null;
}

export type NewSnapshot = Omit<Snapshot, 'id' | 'checked_at'>;

export interface ProductWithLatest extends Product {
  price: number | null;
  currency: string | null;
  in_stock: number | null;
  status: SnapshotStatus | null; // null = never checked
  checked_at: string | null;
}

export interface ExtractionResult {
  title?: string;
  price?: number; // integer minor units
  currency?: string; // ISO 4217
  inStock?: boolean;
  methods: string[]; // strategies that contributed, in pipeline order
}

export type PartialExtraction = Omit<ExtractionResult, 'methods'>;
