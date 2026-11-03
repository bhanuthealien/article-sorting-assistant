CREATE TABLE IF NOT EXISTS sorting_records (
 id BIGSERIAL PRIMARY KEY,
 division TEXT NOT NULL,
 serial_no TEXT,
 locality TEXT NOT NULL,
 pin_code TEXT,
 delivery_po TEXT NOT NULL,
 source_file TEXT NOT NULL,
 source_page TEXT,
 created_at TIMESTAMPTZ DEFAULT NOW(),
 updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sorting_locality_lower_idx ON sorting_records (LOWER(locality));
CREATE INDEX IF NOT EXISTS sorting_pin_idx ON sorting_records (pin_code);
CREATE INDEX IF NOT EXISTS sorting_po_lower_idx ON sorting_records (LOWER(delivery_po));
CREATE TABLE IF NOT EXISTS import_history (
 id BIGSERIAL PRIMARY KEY,
 filename TEXT NOT NULL,
 imported_count INTEGER NOT NULL DEFAULT 0,
 skipped_count INTEGER NOT NULL DEFAULT 0,
 imported_at TIMESTAMPTZ DEFAULT NOW(),
 notes TEXT
);
