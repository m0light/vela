-- Idempotent first-run profile; the app expects profile id 1 to exist.
INSERT OR IGNORE INTO profile (id, name) VALUES (1, 'Me');
