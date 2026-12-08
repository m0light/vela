-- PRAGMA journal_mode = WAL and PRAGMA foreign_keys = ON are set on every
-- connection by the desktop host (electron/connection.ts), not here: WAL
-- cannot be enabled inside the migration transaction.

CREATE TABLE IF NOT EXISTS profile (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  avatar      TEXT    NOT NULL DEFAULT 'default',
  is_kids     INTEGER NOT NULL DEFAULT 0,
  pin_hash    TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS setting (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS watchlist (
  profile_id  INTEGER NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  media_type  TEXT    NOT NULL CHECK (media_type IN ('movie','tv')),
  tmdb_id     INTEGER NOT NULL,
  title       TEXT    NOT NULL,
  poster_path TEXT,
  added_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (profile_id, media_type, tmdb_id)
);

CREATE TABLE IF NOT EXISTS rating (
  profile_id INTEGER NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie','tv')),
  tmdb_id    INTEGER NOT NULL,
  value      INTEGER NOT NULL CHECK (value IN (-1, 1)),
  updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (profile_id, media_type, tmdb_id)
);

CREATE TABLE IF NOT EXISTS progress (
  profile_id       INTEGER NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  media_type       TEXT    NOT NULL CHECK (media_type IN ('movie','tv')),
  tmdb_id          INTEGER NOT NULL,
  season           INTEGER NOT NULL DEFAULT 0,
  episode          INTEGER NOT NULL DEFAULT 0,
  position_seconds REAL    NOT NULL,
  duration_seconds REAL    NOT NULL,
  updated_at       TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (profile_id, media_type, tmdb_id, season, episode)
);

CREATE TABLE IF NOT EXISTS history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id  INTEGER NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  media_type  TEXT    NOT NULL,
  tmdb_id     INTEGER NOT NULL,
  season      INTEGER NOT NULL DEFAULT 0,
  episode     INTEGER NOT NULL DEFAULT 0,
  source_id   TEXT    NOT NULL,
  watched_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS download (
  id         TEXT PRIMARY KEY,
  source_id  TEXT NOT NULL,
  tmdb_id    INTEGER,
  title      TEXT NOT NULL,
  file_path  TEXT NOT NULL,
  bytes      INTEGER NOT NULL DEFAULT 0,
  status     TEXT NOT NULL CHECK (status IN ('queued','active','done','error','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS metadata_cache (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_progress_updated ON progress(profile_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_watchlist_added  ON watchlist(profile_id, added_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_watched  ON history(profile_id, watched_at DESC);
CREATE INDEX IF NOT EXISTS idx_cache_expiry     ON metadata_cache(expires_at);
