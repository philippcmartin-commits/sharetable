/** Copies of a table or a field inside its base. */
export const duplicating = /* sql */ `
-- 1: a copy whose values are still being written. It counts as deleted until it is complete. Only the trash itself has to look here.
ALTER TABLE fields ADD COLUMN arriving INTEGER NOT NULL DEFAULT 0 CHECK (arriving = 0 OR (arriving = 1 AND deleted_at IS NOT NULL));
-- 1: its results are those of the moment it was copied, and still have to be worked out again, because other tables may have changed since.
ALTER TABLE tables ADD COLUMN unsettled INTEGER NOT NULL DEFAULT 0 CHECK (unsettled IN (0, 1));

-- The same table as before, for one more kind of work. table_id: the new table.
CREATE TABLE moves_new (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('snapshot', 'restore', 'import', 'export', 'table')), workspace_id TEXT NOT NULL, user_id TEXT,
  name TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('waiting', 'running', 'ready', 'failed', 'stopped')), problem TEXT, base_id TEXT, snapshot_id TEXT, table_id TEXT,
  started_at TEXT NOT NULL, finished_at TEXT,
  CHECK ((status = 'failed') = (problem IS NOT NULL)), CHECK ((status IN ('waiting', 'running')) = (finished_at IS NULL))
) STRICT;
INSERT INTO moves_new (seq, id, kind, workspace_id, user_id, name, status, problem, base_id, snapshot_id, started_at, finished_at)
  SELECT seq, id, kind, workspace_id, user_id, name, status, problem, base_id, snapshot_id, started_at, finished_at FROM moves;
DROP TABLE moves;
ALTER TABLE moves_new RENAME TO moves;
CREATE INDEX moves_mine ON moves(user_id, workspace_id, seq);
`;
