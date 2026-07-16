CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  price INTEGER,
  currency TEXT,
  in_stock INTEGER,
  status TEXT NOT NULL CHECK (status IN ('ok', 'no_data', 'fetch_error')),
  extraction_method TEXT,
  error_message TEXT
);

CREATE INDEX idx_snapshots_product ON snapshots (product_id, id DESC);
