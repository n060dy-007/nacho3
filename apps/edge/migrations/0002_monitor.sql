-- Cloudflare Cron & manual benchmark monitor run history (90-day retention).
-- Stores zero PII and zero secrets: only aggregate dataset hashes, counts, and check results.
CREATE TABLE IF NOT EXISTS monitor_runs (
  id                 TEXT PRIMARY KEY,
  checked_at         INTEGER NOT NULL,
  trigger            TEXT NOT NULL CHECK (trigger IN ('cron', 'manual')),
  status             TEXT NOT NULL CHECK (status IN ('ok', 'warn', 'fail')),
  dataset_sha256     TEXT NOT NULL,
  dataset_updated    TEXT NOT NULL,
  is_sample          INTEGER NOT NULL,
  benchmarks_count   INTEGER NOT NULL,
  occupations_count  INTEGER NOT NULL,
  d1_ok              INTEGER NOT NULL,
  flags_ok           INTEGER NOT NULL,
  assets_ok          INTEGER NOT NULL,
  scoring_ok         INTEGER NOT NULL,
  latency_ms         INTEGER NOT NULL,
  details_json       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS monitor_runs_checked ON monitor_runs (checked_at DESC);
