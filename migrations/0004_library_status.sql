-- The watchlist becomes the library: it still records which titles the profile
-- tracks, but each row now also carries the viewer's relationship with the
-- title. Status is a claim about the title; progress and history remain facts
-- and are not rewritten here.
ALTER TABLE watchlist RENAME TO library;

ALTER TABLE library ADD COLUMN status TEXT NOT NULL DEFAULT 'planned'
  CHECK (status IN ('planned', 'watching', 'completed', 'dropped'));
ALTER TABLE library ADD COLUMN status_source TEXT NOT NULL DEFAULT 'user'
  CHECK (status_source IN ('auto', 'user'));
ALTER TABLE library ADD COLUMN status_changed_at TEXT;

UPDATE library SET status_changed_at = added_at;

-- A completed film was already finished before statuses existed. A show needs
-- its full episode list before it can be called finished, so existing shows are
-- left on the watching shelf instead of guessing from progress rows.
UPDATE library
SET status = 'completed',
    status_source = 'auto',
    status_changed_at = (
      SELECT MAX(progress.updated_at)
      FROM progress
      WHERE progress.profile_id = library.profile_id
        AND progress.media_type = library.media_type
        AND progress.tmdb_id = library.tmdb_id
        AND progress.duration_seconds > 0
        AND progress.position_seconds / progress.duration_seconds >= 0.95
    )
WHERE media_type = 'movie'
  AND EXISTS (
    SELECT 1
    FROM progress
    WHERE progress.profile_id = library.profile_id
      AND progress.media_type = library.media_type
      AND progress.tmdb_id = library.tmdb_id
      AND progress.duration_seconds > 0
      AND progress.position_seconds / progress.duration_seconds >= 0.95
  );

-- Anything else that has been opened is being watched.
UPDATE library
SET status = 'watching',
    status_source = 'auto',
    status_changed_at = (
      SELECT MAX(progress.updated_at)
      FROM progress
      WHERE progress.profile_id = library.profile_id
        AND progress.media_type = library.media_type
        AND progress.tmdb_id = library.tmdb_id
    )
WHERE status = 'planned'
  AND EXISTS (
    SELECT 1
    FROM progress
    WHERE progress.profile_id = library.profile_id
      AND progress.media_type = library.media_type
      AND progress.tmdb_id = library.tmdb_id
  );

DROP INDEX IF EXISTS idx_watchlist_added;
CREATE INDEX IF NOT EXISTS idx_library_added ON library(profile_id, added_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_status ON library(profile_id, status);
