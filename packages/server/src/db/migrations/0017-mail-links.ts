/** Invites and links for a new password by mail (decision 028). */
export const mailLinks = /* sql */ `
-- The mail with a link has a secret of its own, made when it is sent. The admin who sees the link has another one for the same row.
ALTER TABLE account_links ADD COLUMN mail_secret_hash TEXT;
CREATE UNIQUE INDEX account_links_mail_secret ON account_links(mail_secret_hash) WHERE mail_secret_hash IS NOT NULL;
-- Asked for on the page to sign in, by whoever typed the address.
ALTER TABLE account_links ADD COLUMN by_self INTEGER NOT NULL DEFAULT 0 CHECK (by_self IN (0, 1));

-- More kinds, and people who have no account yet. Still no address, text or secret.
CREATE TABLE new_mails (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, user_id TEXT REFERENCES users(id),
  -- The invite or reset it brings. No reference: links are forgotten earlier.
  link_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('test', 'atOnce', 'daily', 'invite', 'newPassword', 'forgotten', 'passwordChanged')),
  state TEXT NOT NULL CHECK (state IN ('waiting', 'sent', 'failed', 'skipped', 'unknown')), tries INTEGER NOT NULL DEFAULT 0, problem TEXT, code INTEGER,
  created_at TEXT NOT NULL, next_try_at TEXT,
  -- When it was sent, or given up. Empty for mails from before.
  ended_at TEXT,
  CHECK ((state = 'waiting') = (next_try_at IS NOT NULL)), CHECK ((kind = 'invite') = (user_id IS NULL)), CHECK ((kind IN ('invite', 'newPassword')) = (link_id IS NOT NULL))
) STRICT;
INSERT INTO new_mails (seq, id, user_id, kind, state, tries, problem, code, created_at, next_try_at) SELECT seq, id, user_id, kind, state, tries, problem, code, created_at, next_try_at FROM mails;
DROP TABLE mails;
ALTER TABLE new_mails RENAME TO mails;
CREATE INDEX mails_waiting ON mails(next_try_at) WHERE state = 'waiting';
CREATE INDEX mails_link ON mails(link_id, seq) WHERE link_id IS NOT NULL;
`;
