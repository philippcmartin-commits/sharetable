/** Backups of the whole installation, and what a restored one has to know about itself. The rules are in docs/decisions/018-moving-backup-installing.md. */
export const backups = /* sql */ `
-- name: of the place in a backup folder, so that several installations can share one. A restored copy gets another, because the original may still be running.
-- restored_at without released_at: nothing starts by itself until an admin says so.
CREATE TABLE installation (
  id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, restored_at TEXT, copy_from TEXT, released_at TEXT, CHECK ((restored_at IS NULL) = (copy_from IS NULL))
) STRICT;
INSERT INTO installation (id, name) VALUES (1, lower(hex(randomblob(8))));

CREATE TABLE backup_settings (id INTEGER PRIMARY KEY CHECK (id = 1), keep INTEGER NOT NULL, hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23)) STRICT;
INSERT INTO backup_settings (id, keep, hour) VALUES (1, 14, 2);

-- One for each password somebody has set. The password is stored nowhere: key_file is what lies in each copy and opens only with it, key_sealed is the
-- key for the lists of these copies, closed with the key of the installation. Older ones stay as long as a copy needs them.
CREATE TABLE backup_sets (id TEXT PRIMARY KEY, key_sealed TEXT NOT NULL, key_file TEXT NOT NULL, made_at TEXT NOT NULL, is_current INTEGER NOT NULL CHECK (is_current IN (0, 1))) STRICT;
CREATE UNIQUE INDEX backup_sets_current ON backup_sets(is_current) WHERE is_current = 1;

-- What the last round has found in each folder. The copies themselves are only in the folder.
CREATE TABLE backup_folders (
  id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, position INTEGER NOT NULL, added_at TEXT NOT NULL,
  good_at TEXT, good_bytes INTEGER, good_encrypted INTEGER, copies INTEGER NOT NULL DEFAULT 0, damaged_copies INTEGER NOT NULL DEFAULT 0, open_copies INTEGER NOT NULL DEFAULT 0, files_missing INTEGER NOT NULL DEFAULT 0,
  tried_at TEXT, problem TEXT, problem_since TEXT, CHECK ((problem IS NULL) = (problem_since IS NULL))
) STRICT;

-- One line for each admin and reason, as long as the reason is there. So each is told once.
CREATE TABLE server_warnings (
  user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('noCopy', 'folderBehind', 'lowSpace')), path TEXT,
  since TEXT NOT NULL, read_at TEXT, mail_id TEXT, PRIMARY KEY (user_id, id)
) STRICT, WITHOUT ROWID;
`;
