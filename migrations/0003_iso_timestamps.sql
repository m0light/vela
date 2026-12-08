-- Timestamps used to be written with SQLite's `datetime('now')`, which yields
-- `YYYY-MM-DD HH:MM:SS`. The repository now writes ISO-8601 in both adapters;
-- normalise rows created before that change so ordering stays consistent.
UPDATE profile
SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at)
WHERE created_at GLOB '????-??-?? ??:??:??';

UPDATE watchlist
SET added_at = strftime('%Y-%m-%dT%H:%M:%fZ', added_at)
WHERE added_at GLOB '????-??-?? ??:??:??';

UPDATE rating
SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at)
WHERE updated_at GLOB '????-??-?? ??:??:??';

UPDATE progress
SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at)
WHERE updated_at GLOB '????-??-?? ??:??:??';

UPDATE history
SET watched_at = strftime('%Y-%m-%dT%H:%M:%fZ', watched_at)
WHERE watched_at GLOB '????-??-?? ??:??:??';

UPDATE download
SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at)
WHERE created_at GLOB '????-??-?? ??:??:??';
