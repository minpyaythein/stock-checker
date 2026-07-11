-- Target price for price-drop alerts: integer minor units plus its own
-- currency — alerts only fire when the checked price is in the same currency,
-- so a site switching currencies can never trigger a bogus comparison.
ALTER TABLE products ADD COLUMN target_price INTEGER;
ALTER TABLE products ADD COLUMN target_currency TEXT;

-- Last time each alert kind was sent, powering the at-most-once-per-24h
-- reminders. NULL = never notified.
ALTER TABLE products ADD COLUMN stock_notified_at TEXT;
ALTER TABLE products ADD COLUMN price_notified_at TEXT;

-- Tiny key/value store; today only holds the JSON check schedule.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
