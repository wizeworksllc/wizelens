// Rate limit counts shared by every web pod: one row per limit, key, and window.
export const RATES_MIGRATION = `
CREATE TABLE rate_counts (
  bucket TEXT NOT NULL, window_ms DOUBLE PRECISION NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_ms)
);`;
