/** What scripts need besides automations. Nobody could make a secret before, so the table is made anew. */
export const scripts = /* sql */ `
DROP TABLE secrets;
-- Written only with inTransactionWithoutTraces, so that nothing of an old value stays in the file.
CREATE TABLE secrets (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL REFERENCES bases(id), name TEXT NOT NULL COLLATE NOCASE, value_encrypted TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, set_by TEXT NOT NULL REFERENCES users(id), set_at TEXT NOT NULL, UNIQUE (base_id, name)
) STRICT;
-- Something encrypted with the key of this installation, so that a wrong key is noticed.
CREATE TABLE key_check (id INTEGER PRIMARY KEY CHECK (id = 1), sealed TEXT NOT NULL) STRICT;
`;
