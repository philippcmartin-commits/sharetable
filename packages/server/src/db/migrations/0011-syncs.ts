/** A table of one base as a copy in another one (decision 020). */
export const syncs = /* sql */ `
-- The source has no reference, because its table can be deleted for good while the copy stays.
CREATE TABLE syncs (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
  source_base_id TEXT NOT NULL, source_table_id TEXT NOT NULL,
  base_id TEXT NOT NULL REFERENCES bases(id) ON DELETE CASCADE, table_id TEXT NOT NULL UNIQUE REFERENCES tables(id) ON DELETE CASCADE,
  keeper_id TEXT NOT NULL REFERENCES users(id),
  conditions TEXT CHECK (json_valid(conditions)),
  may_create INTEGER NOT NULL CHECK (may_create IN (0, 1)), may_delete INTEGER NOT NULL CHECK (may_delete IN (0, 1)), may_add_options INTEGER NOT NULL CHECK (may_add_options IN (0, 1)),
  state TEXT NOT NULL CHECK (state IN ('on', 'paused')), reason TEXT,
  -- Events up to this one have been looked at.
  seen_seq INTEGER NOT NULL,
  -- Above 0: all records have to be compared. Counts up, so that a round knows whether somebody asked again meanwhile.
  compare_all INTEGER NOT NULL DEFAULT 1,
  next_slot INTEGER NOT NULL DEFAULT 1,
  -- What the values rest on besides the records: options, names of linked tables, the day. Another text: compare all.
  basis TEXT, days TEXT,
  created_at TEXT NOT NULL,
  CHECK ((state = 'on') = (reason IS NULL))
) STRICT;
CREATE INDEX syncs_source ON syncs(source_table_id);
CREATE INDEX syncs_base ON syncs(base_id);
CREATE INDEX syncs_source_base ON syncs(source_base_id);

-- slot: the short name of the field in the fingerprints. Never used again for another one.
CREATE TABLE sync_fields (
  sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE, slot INTEGER NOT NULL,
  source_field_id TEXT NOT NULL, field_id TEXT NOT NULL UNIQUE REFERENCES fields(id) ON DELETE CASCADE,
  how TEXT NOT NULL CHECK (how IN ('same', 'link', 'files', 'names', 'value')),
  -- As chosen. It only counts while "how" can go back.
  goes_back INTEGER NOT NULL CHECK (goes_back IN (0, 1)),
  -- Of a select: the options both sides had the last time, by ID. One that only the copy has was either added there or removed in the source, and this tells which.
  options TEXT,
  PRIMARY KEY (sync_id, slot), UNIQUE (sync_id, source_field_id)
) STRICT;

-- One row for each record that is on both sides. prints: by slot, how each field looked when both were equal the last time. An empty field has none.
-- gone: the sync itself took the record out of the copy.
CREATE TABLE sync_pairs (
  sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE, source_id TEXT NOT NULL, copy_id TEXT NOT NULL UNIQUE REFERENCES records(id) ON DELETE CASCADE,
  prints TEXT NOT NULL, gone INTEGER NOT NULL DEFAULT 0 CHECK (gone IN (0, 1)),
  PRIMARY KEY (sync_id, source_id)
) STRICT, WITHOUT ROWID;

-- Records to look at although no event names them.
CREATE TABLE sync_looks (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE,
  side TEXT NOT NULL CHECK (side IN ('source', 'copy')), record_id TEXT NOT NULL, cause TEXT NOT NULL
) STRICT;
CREATE INDEX sync_looks_sync ON sync_looks(sync_id, seq);

-- Files that a saved row names already, and that still have to get their content from another one.
CREATE TABLE sync_files (storage_name TEXT PRIMARY KEY, from_name TEXT NOT NULL) STRICT, WITHOUT ROWID;

-- record_id and field_id are those of the copy, source_* those of the source.
CREATE TABLE sync_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE, at TEXT NOT NULL, kind TEXT NOT NULL,
  user_id TEXT, reason TEXT, source_record_id TEXT, record_id TEXT, source_field_id TEXT, field_id TEXT
) STRICT;
CREATE INDEX sync_log_sync ON sync_log(sync_id, seq);

-- For the inbox. One line for each person, sync and kind: it counts up until it is read, then begins anew. id: another one each time.
CREATE TABLE sync_news (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('paused', 'left')),
  id TEXT NOT NULL UNIQUE, count INTEGER NOT NULL, at TEXT NOT NULL, read_at TEXT,
  PRIMARY KEY (user_id, sync_id, kind)
) STRICT, WITHOUT ROWID;
`;
