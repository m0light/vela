-- Subtitle sync is a property of a (video source, subtitle file) pair, not of
-- the title alone: the same episode can have a different intro on another
-- provider lane. Preferences remember which file the viewer chose; sync rows
-- remember that file's constant offset. Cached cues keep a synced file usable
-- offline and stop a second OpenSubtitles download.
CREATE TABLE IF NOT EXISTS subtitle_preference (
  media_key  TEXT NOT NULL,
  source_key TEXT NOT NULL,
  track_id   TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (media_key, source_key)
);

CREATE TABLE IF NOT EXISTS subtitle_sync (
  media_key  TEXT NOT NULL,
  source_key TEXT NOT NULL,
  track_id   TEXT NOT NULL,
  offset_ms  INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (media_key, source_key, track_id)
);

CREATE TABLE IF NOT EXISTS subtitle_cache (
  track_id         TEXT PRIMARY KEY,
  provider         TEXT NOT NULL CHECK (provider IN ('opensubtitles', 'wyzie')),
  source_id        TEXT NOT NULL,
  language         TEXT NOT NULL,
  label            TEXT NOT NULL,
  release          TEXT,
  hearing_impaired INTEGER NOT NULL DEFAULT 0,
  download_count   INTEGER NOT NULL DEFAULT 0,
  format           TEXT,
  cues             TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subtitle_sync_lookup
  ON subtitle_sync(media_key, source_key);
CREATE INDEX IF NOT EXISTS idx_subtitle_cache_updated
  ON subtitle_cache(updated_at DESC);
