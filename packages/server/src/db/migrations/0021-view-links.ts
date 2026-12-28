export const viewLinks = `
-- Links with which people without an account look at pages of an interface. kept_by: whose rights keep it open. Whether it is open is worked out at every request.
-- is_trial: only for whoever is about to make a link, to see what a stranger sees. It ends soon and stands in no list.
CREATE TABLE view_links (
  id TEXT PRIMARY KEY, interface_id TEXT NOT NULL REFERENCES interfaces(id) ON DELETE CASCADE, name TEXT NOT NULL DEFAULT '', secret_hash TEXT NOT NULL UNIQUE, password_hash TEXT,
  expires_at TEXT, is_on INTEGER NOT NULL DEFAULT 1 CHECK (is_on IN (0, 1)), is_trial INTEGER NOT NULL DEFAULT 0 CHECK (is_trial IN (0, 1)),
  opened INTEGER NOT NULL DEFAULT 0, kept_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
) STRICT;
CREATE INDEX view_links_interface ON view_links(interface_id);
-- extension: its code may go to strangers. approved: a fingerprint of the page as somebody said yes to it, '' without one. approved_whole: the one before something of it went to the trash.
CREATE TABLE view_link_pages (
  link_id TEXT NOT NULL REFERENCES view_links(id) ON DELETE CASCADE, page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  extension INTEGER NOT NULL DEFAULT 0 CHECK (extension IN (0, 1)), approved TEXT NOT NULL, approved_whole TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (link_id, page_id)
) STRICT, WITHOUT ROWID;
`;
