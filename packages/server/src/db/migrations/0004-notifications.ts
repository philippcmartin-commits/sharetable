/** Threads, versions of comments, following, levels, notifications, and mails. The rules are in docs/decisions/013-comments-and-notifications.md. */
export const notifications = /* sql */ `
-- Only first comments are resolved. removed_by: only if it was somebody else than the author; that row stays.
ALTER TABLE comments ADD COLUMN resolved_at TEXT;
ALTER TABLE comments ADD COLUMN resolved_by TEXT REFERENCES users(id);
ALTER TABLE comments ADD COLUMN edited_at TEXT;
ALTER TABLE comments ADD COLUMN removed_by TEXT REFERENCES users(id);
-- Earlier texts. The one of today is in comments.
CREATE TABLE comment_versions (
  comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE, number INTEGER NOT NULL, text TEXT NOT NULL, written_at TEXT NOT NULL,
  PRIMARY KEY (comment_id, number)
) STRICT, WITHOUT ROWID;

UPDATE fields SET options = json_set(options, '$.notify', json('true')) WHERE type IN ('singleUser', 'multiUser') AND json_type(options, '$.notify') IS NULL;

CREATE TABLE follows (
  user_id TEXT NOT NULL REFERENCES users(id), record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, since TEXT NOT NULL,
  PRIMARY KEY (user_id, record_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX follows_record ON follows(record_id);
-- Without base and record: the general level. With a record, its base is there too.
CREATE TABLE notification_levels (
  user_id TEXT NOT NULL REFERENCES users(id), base_id TEXT REFERENCES bases(id) ON DELETE CASCADE, record_id TEXT REFERENCES records(id) ON DELETE CASCADE,
  level TEXT NOT NULL CHECK (level IN ('mentions', 'following', 'all', 'off')),
  CHECK (level <> 'all' OR (base_id IS NOT NULL AND record_id IS NULL)), CHECK (record_id IS NULL OR base_id IS NOT NULL)
) STRICT;
CREATE UNIQUE INDEX notification_levels_one ON notification_levels(user_id, ifnull(base_id, ''), ifnull(record_id, ''));
CREATE INDEX notification_levels_base ON notification_levels(base_id, level);
CREATE INDEX notification_levels_record ON notification_levels(record_id);

-- IDs only. Names, values and texts are read when somebody looks, with the rights of that moment.
-- seq is the order; it never leaves the server, because it counts the whole installation. actor_id null: an automation, a form or the server.
CREATE TABLE notifications (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id),
  base_id TEXT NOT NULL REFERENCES bases(id) ON DELETE CASCADE, table_id TEXT NOT NULL, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('mention', 'reply', 'assigned', 'comment')), actor_id TEXT REFERENCES users(id),
  comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE, field_id TEXT, at TEXT NOT NULL, read_at TEXT,
  -- The mail that has it or had it. No reference: mails are forgotten earlier, and nothing is mailed twice.
  mail_id TEXT, CHECK ((reason = 'assigned') = (field_id IS NOT NULL)), CHECK ((reason = 'assigned') = (comment_id IS NULL))
) STRICT;
CREATE INDEX notifications_user ON notifications(user_id, seq);
CREATE INDEX notifications_record ON notifications(record_id);
CREATE UNIQUE INDEX notifications_comment ON notifications(comment_id, user_id);
CREATE INDEX notifications_to_mail ON notifications(user_id, at, record_id) WHERE mail_id IS NULL AND read_at IS NULL;
-- For deleting a base for good. Without the person in it: then news for 200 people would change 200 more places in the file.
CREATE INDEX notifications_base ON notifications(base_id);

-- since: only what happened after this is mailed. next_daily_at: the moment of the next daily mail.
CREATE TABLE mail_choices (
  user_id TEXT PRIMARY KEY REFERENCES users(id), choice TEXT NOT NULL CHECK (choice IN ('off', 'atOnce', 'daily')), time_zone TEXT,
  since TEXT, next_daily_at TEXT
) STRICT, WITHOUT ROWID;
CREATE TABLE mail_server (
  id INTEGER PRIMARY KEY CHECK (id = 1), host TEXT NOT NULL, port INTEGER NOT NULL, encryption TEXT NOT NULL CHECK (encryption IN ('tls', 'startTls', 'none')),
  user_name TEXT, password_encrypted TEXT, sender_address TEXT NOT NULL, sender_name TEXT NOT NULL, allow_text INTEGER NOT NULL, app_address TEXT, since TEXT NOT NULL
) STRICT;
-- Waiting mails and the log of the others. What a mail says is worked out when it is sent and never stored.
CREATE TABLE mails (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK (kind IN ('test', 'atOnce', 'daily')),
  state TEXT NOT NULL CHECK (state IN ('waiting', 'sent', 'failed', 'skipped', 'unknown')), tries INTEGER NOT NULL DEFAULT 0, problem TEXT, code INTEGER,
  created_at TEXT NOT NULL, next_try_at TEXT, CHECK ((state = 'waiting') = (next_try_at IS NOT NULL))
) STRICT;
CREATE INDEX mails_waiting ON mails(next_try_at) WHERE state = 'waiting';
CREATE INDEX notifications_mail ON notifications(mail_id) WHERE mail_id IS NOT NULL;
`;
