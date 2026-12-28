export const accessNews = `
-- For the inbox. Who was given which role or permission, and by whom. Only IDs: names and the role itself are read as they are at that moment.
-- grant_id is one of role_grants or separate_grants. id: another one each time.
CREATE TABLE access_news (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, grant_id TEXT NOT NULL,
  id TEXT NOT NULL UNIQUE, by_id TEXT REFERENCES users(id) ON DELETE SET NULL, at TEXT NOT NULL, read_at TEXT,
  PRIMARY KEY (user_id, grant_id)
) STRICT, WITHOUT ROWID;
`;
