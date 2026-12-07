-- Keep legacy namespace, key and JSON value intact so old tokens survive.
CREATE TABLE IF NOT EXISTS transbora_records (
  namespace TEXT NOT NULL,
  record_key TEXT NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  PRIMARY KEY(namespace,record_key)
) WITHOUT ROWID;

-- Optional strict outbound SNCF budget across all Worker locations.
CREATE TABLE IF NOT EXISTS transbora_provider_daily (
  day TEXT PRIMARY KEY NOT NULL,
  used INTEGER NOT NULL CHECK(used >= 0)
) WITHOUT ROWID;
