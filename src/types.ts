export interface Env {
  DB: D1Database;
  ADMIN_USERNAME: string;
  ADMIN_PASSWORD: string;
  DISCORD_WEBHOOK_URL: string;
}

export type SnapshotStatus = 'ok' | 'no_data' | 'fetch_error';

export interface Product {
  id: number;
  name: string;
  url: string;
  active: number; // SQLite boolean: 0 | 1
  created_at: string; // ISO 8601 UTC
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
